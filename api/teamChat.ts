import crypto from 'node:crypto';
import type http from 'node:http';
import type { Duplex } from 'node:stream';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type pg from 'pg';
import { EMPLOYEE_CLASSES, SEED_EMPLOYEES } from '../src/data/employeesData.ts';
import type {
  TeamChatAttachment,
  TeamChatChannel,
  TeamChatMessage,
  TeamChatServerEvent,
} from '../src/types/teamChat.ts';
import { ensureErpSchema } from '../db/erpDb.ts';
import {
  AppSecurityError,
  EmployeeAuthService,
  formatRedactedServerLog,
  getAllowedOrigins,
  readSessionFromRequest,
  requireAuthSession,
  stripControlAndDangerousChars,
  validateStrictObject,
  type AuthenticatedRequest,
} from '../security/index.ts';

const TEAM_CHAT_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS public.erp_team_channels (
  channel_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('group', 'direct')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  avatar_color TEXT NOT NULL DEFAULT '#004B9B',
  member_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT NOT NULL DEFAULT 'erp-system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_team_messages (
  message_id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES public.erp_team_channels(channel_id) ON DELETE CASCADE,
  sender_employee_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_initial TEXT NOT NULL,
  sender_role TEXT NOT NULL,
  body_text TEXT NOT NULL,
  attachment_json JSONB,
  edited BOOLEAN NOT NULL DEFAULT FALSE,
  edited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.erp_team_channel_reads (
  channel_id TEXT NOT NULL REFERENCES public.erp_team_channels(channel_id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (channel_id, employee_id)
);

CREATE INDEX IF NOT EXISTS idx_erp_team_messages_channel_created
  ON public.erp_team_messages (channel_id, created_at ASC);
`;

interface StoredChannel {
  id: string;
  kind: 'group' | 'direct';
  title: string;
  description: string;
  avatarColor: string;
  memberIds: string[];
  createdBy: string;
  createdAtIso: string;
}

interface StoredMessage {
  id: string;
  channelId: string;
  senderEmployeeId: string;
  senderName: string;
  senderInitial: string;
  senderRole: string;
  text: string;
  createdAtIso: string;
  edited: boolean;
  editedAtIso: string | null;
  attachment: TeamChatAttachment | null;
}

const DEFAULT_GROUP_CHANNELS: Omit<StoredChannel, 'createdAtIso'>[] = [
  {
    id: 'team-general',
    kind: 'group',
    title: 'Загальний чат',
    description: 'Координація змін, оголошення та новини мережі «Пивна Кают Компанія»',
    avatarColor: '#004B9B',
    memberIds: [],
    createdBy: 'erp-system',
  },
  {
    id: 'team-warehouse',
    kind: 'group',
    title: 'Склад і поставки',
    description: 'Запити на підвезення кег, снеків, комплектація й маршрути доставки',
    avatarColor: '#E5A924',
    memberIds: [],
    createdBy: 'erp-system',
  },
  {
    id: 'team-pos',
    kind: 'group',
    title: 'Каси та зміни',
    description: 'Точки «Центр», «Таїрова», «Привоз» — відкриття змін, термінали, залишки',
    avatarColor: '#3F9B5B',
    memberIds: [],
    createdBy: 'erp-system',
  },
  {
    id: 'team-finance',
    kind: 'group',
    title: 'Фінанси та 1С',
    description: 'Звірки накладних, інкасація, касові звіти та вивантаження в 1С',
    avatarColor: '#5B6CE2',
    memberIds: [],
    createdBy: 'erp-system',
  },
];

const CHANNEL_COLORS = ['#004B9B', '#3F9B5B', '#E5A924', '#5B6CE2', '#1FA4DC', '#D93829'];

export function buildDirectChannelId(empA: string, empB: string): string {
  const [first, second] = [empA.trim(), empB.trim()].sort();
  return `dm:${first}:${second}`;
}

function sanitizeMessageText(raw: string): string {
  return stripControlAndDangerousChars(raw).trim().slice(0, 2000);
}

function validateAttachment(val: unknown): TeamChatAttachment | null {
  if (val === undefined || val === null) return null;
  if (typeof val !== 'object' || Array.isArray(val)) {
    throw new AppSecurityError(400, 'INVALID_ATTACHMENT', 'Некоректний формат вкладення.');
  }
  const obj = val as Record<string, unknown>;
  const type = obj.type === 'file' || obj.type === 'media' ? obj.type : null;
  const name =
    typeof obj.name === 'string' ? stripControlAndDangerousChars(obj.name).trim().slice(0, 140) : '';
  const meta =
    typeof obj.meta === 'string' ? stripControlAndDangerousChars(obj.meta).trim().slice(0, 120) : '';
  if (!type || !name || !meta) {
    throw new AppSecurityError(400, 'INVALID_ATTACHMENT', 'Вкладення має містити тип, назву та опис.');
  }
  const caption =
    typeof obj.caption === 'string'
      ? stripControlAndDangerousChars(obj.caption).trim().slice(0, 240)
      : undefined;
  const mediaKind =
    obj.mediaKind === 'photo' || obj.mediaKind === 'video' ? obj.mediaKind : undefined;

  return {
    type,
    name,
    meta,
    ...(caption ? { caption } : {}),
    ...(mediaKind ? { mediaKind } : {}),
  };
}

export class TeamChatService {
  private readonly channels = new Map<string, StoredChannel>();
  private readonly messagesByChannel = new Map<string, StoredMessage[]>();
  private readonly readWatermarks = new Map<string, Map<string, string>>();
  private readonly socketsByEmployee = new Map<string, Set<WebSocket>>();
  private readonly allEmployeeIds: string[];
  private readonly enablePostgres: boolean;
  private pgBootstrapped = false;

  constructor(options: { enablePostgres?: boolean } = {}) {
    this.enablePostgres = options.enablePostgres ?? true;
    this.allEmployeeIds = SEED_EMPLOYEES.map((e) => e.employeeId);
    const createdAtIso = new Date().toISOString();
    for (const seed of DEFAULT_GROUP_CHANNELS) {
      this.channels.set(seed.id, {
        ...seed,
        memberIds: [...this.allEmployeeIds],
        createdAtIso,
      });
      this.messagesByChannel.set(seed.id, []);
    }
    this.ensureAllDirectChannels();
  }

  private ensureAllDirectChannels(): void {
    const nowIso = new Date().toISOString();
    for (let i = 0; i < SEED_EMPLOYEES.length; i += 1) {
      for (let j = i + 1; j < SEED_EMPLOYEES.length; j += 1) {
        const empA = SEED_EMPLOYEES[i];
        const empB = SEED_EMPLOYEES[j];
        const dmId = buildDirectChannelId(empA.employeeId, empB.employeeId);
        if (!this.channels.has(dmId)) {
          this.channels.set(dmId, {
            id: dmId,
            kind: 'direct',
            title: `${empA.displayName} ↔ ${empB.displayName}`,
            description: 'Особистий внутрішній чат',
            avatarColor: '#004B9B',
            memberIds: [empA.employeeId, empB.employeeId].sort(),
            createdBy: 'erp-system',
            createdAtIso: nowIso,
          });
          this.messagesByChannel.set(dmId, []);
        }
      }
    }
  }

  private async ensurePostgresReady(): Promise<pg.Pool | null> {
    if (!this.enablePostgres) return null;
    const pool = await ensureErpSchema();
    if (!pool) return null;
    if (this.pgBootstrapped) return pool;

    try {
      await pool.query(TEAM_CHAT_SCHEMA_SQL);

      for (const ch of this.channels.values()) {
        await pool.query(
          `INSERT INTO public.erp_team_channels (
             channel_id, kind, title, description, avatar_color, member_ids_json, created_by
           ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
           ON CONFLICT (channel_id) DO NOTHING`,
          [
            ch.id,
            ch.kind,
            ch.title,
            ch.description,
            ch.avatarColor,
            JSON.stringify(ch.memberIds),
            ch.createdBy,
          ]
        );
      }

      const [channelsRes, messagesRes, readsRes] = await Promise.all([
        pool.query<{
          channel_id: string;
          kind: 'group' | 'direct';
          title: string;
          description: string;
          avatar_color: string;
          member_ids_json: string[] | null;
          created_by: string;
          created_at: Date;
        }>(
          `SELECT channel_id, kind, title, description, avatar_color, member_ids_json, created_by, created_at
           FROM public.erp_team_channels
           ORDER BY created_at ASC`
        ),
        pool.query<{
          message_id: string;
          channel_id: string;
          sender_employee_id: string;
          sender_name: string;
          sender_initial: string;
          sender_role: string;
          body_text: string;
          attachment_json: TeamChatAttachment | null;
          edited: boolean;
          edited_at: Date | null;
          created_at: Date;
        }>(
          `SELECT message_id, channel_id, sender_employee_id, sender_name, sender_initial,
                  sender_role, body_text, attachment_json, edited, edited_at, created_at
           FROM public.erp_team_messages
           ORDER BY created_at ASC`
        ),
        pool.query<{
          channel_id: string;
          employee_id: string;
          last_read_at: Date;
        }>(
          `SELECT channel_id, employee_id, last_read_at
           FROM public.erp_team_channel_reads`
        ),
      ]);

      for (const row of channelsRes.rows) {
        this.channels.set(row.channel_id, {
          id: row.channel_id,
          kind: row.kind,
          title: row.title,
          description: row.description,
          avatarColor: row.avatar_color,
          memberIds: Array.isArray(row.member_ids_json) && row.member_ids_json.length > 0
            ? row.member_ids_json
            : [...this.allEmployeeIds],
          createdBy: row.created_by,
          createdAtIso: row.created_at.toISOString(),
        });
        if (!this.messagesByChannel.has(row.channel_id)) {
          this.messagesByChannel.set(row.channel_id, []);
        }
      }

      for (const row of messagesRes.rows) {
        const list = this.messagesByChannel.get(row.channel_id) ?? [];
        if (!list.some((m) => m.id === row.message_id)) {
          list.push({
            id: row.message_id,
            channelId: row.channel_id,
            senderEmployeeId: row.sender_employee_id,
            senderName: row.sender_name,
            senderInitial: row.sender_initial,
            senderRole: row.sender_role,
            text: row.body_text,
            createdAtIso: row.created_at.toISOString(),
            edited: Boolean(row.edited),
            editedAtIso: row.edited_at ? row.edited_at.toISOString() : null,
            attachment: row.attachment_json ?? null,
          });
          this.messagesByChannel.set(row.channel_id, list);
        }
      }

      for (const row of readsRes.rows) {
        const map = this.readWatermarks.get(row.channel_id) ?? new Map<string, string>();
        map.set(row.employee_id, row.last_read_at.toISOString());
        this.readWatermarks.set(row.channel_id, map);
      }

      this.pgBootstrapped = true;
      return pool;
    } catch (err) {
      console.warn(formatRedactedServerLog('team-chat-pg-init', err));
      return null;
    }
  }

  public canEmployeeAccessChannel(employeeId: string, channel: StoredChannel): boolean {
    if (channel.kind === 'group') {
      return channel.memberIds.length === 0 || channel.memberIds.includes(employeeId);
    }
    return channel.memberIds.includes(employeeId);
  }

  public getOnlineEmployeeIds(): string[] {
    const result: string[] = [];
    for (const [empId, set] of this.socketsByEmployee.entries()) {
      if (set.size > 0) result.push(empId);
    }
    return result.sort();
  }

  public registerSocket(employeeId: string, socket: WebSocket): void {
    const set = this.socketsByEmployee.get(employeeId) ?? new Set<WebSocket>();
    set.add(socket);
    this.socketsByEmployee.set(employeeId, set);
    this.sendToSocket(socket, {
      type: 'team:init',
      onlineEmployeeIds: this.getOnlineEmployeeIds(),
    });
    this.broadcastPresence();
  }

  public unregisterSocket(employeeId: string, socket: WebSocket): void {
    const set = this.socketsByEmployee.get(employeeId);
    if (!set) return;
    set.delete(socket);
    if (set.size === 0) {
      this.socketsByEmployee.delete(employeeId);
    }
    this.broadcastPresence();
  }

  private sendToSocket(socket: WebSocket, event: TeamChatServerEvent): void {
    if (socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(JSON.stringify(event));
      } catch {
        // Ignore broken pipe; close handler will clean up
      }
    }
  }

  private broadcastPresence(): void {
    const event: TeamChatServerEvent = {
      type: 'presence:update',
      onlineEmployeeIds: this.getOnlineEmployeeIds(),
    };
    for (const set of this.socketsByEmployee.values()) {
      for (const socket of set) {
        this.sendToSocket(socket, event);
      }
    }
  }

  public broadcastToChannel(
    channel: StoredChannel,
    event: TeamChatServerEvent,
    options: { excludeEmployeeId?: string } = {}
  ): void {
    for (const [empId, sockets] of this.socketsByEmployee.entries()) {
      if (options.excludeEmployeeId && empId === options.excludeEmployeeId) continue;
      if (!this.canEmployeeAccessChannel(empId, channel)) continue;
      for (const socket of sockets) {
        this.sendToSocket(socket, event);
      }
    }
  }

  private buildReadByForMessage(channelId: string, msg: StoredMessage): string[] {
    const watermarks = this.readWatermarks.get(channelId);
    const readers = new Set<string>([msg.senderEmployeeId]);
    if (watermarks) {
      const msgMs = Date.parse(msg.createdAtIso);
      for (const [empId, readAtIso] of watermarks.entries()) {
        if (Date.parse(readAtIso) >= msgMs) {
          readers.add(empId);
        }
      }
    }
    return Array.from(readers);
  }

  private serializeMessage(msg: StoredMessage): TeamChatMessage {
    return {
      ...msg,
      readBy: this.buildReadByForMessage(msg.channelId, msg),
    };
  }

  private serializeChannelForViewer(
    channel: StoredChannel,
    viewerEmployeeId: string
  ): TeamChatChannel {
    const rawMessages = this.messagesByChannel.get(channel.id) ?? [];
    const messages = rawMessages.map((m) => this.serializeMessage(m));
    const watermarks = this.readWatermarks.get(channel.id);
    const lastReadAtIso = watermarks?.get(viewerEmployeeId) ?? null;
    const lastReadMs = lastReadAtIso ? Date.parse(lastReadAtIso) : 0;

    const unreadCount = messages.filter(
      (m) => m.senderEmployeeId !== viewerEmployeeId && Date.parse(m.createdAtIso) > lastReadMs
    ).length;

    if (channel.kind === 'direct') {
      const peerId = channel.memberIds.find((id) => id !== viewerEmployeeId) ?? viewerEmployeeId;
      const peer = SEED_EMPLOYEES.find((e) => e.employeeId === peerId);
      const peerClass = peer ? EMPLOYEE_CLASSES[peer.classId] : null;
      return {
        id: channel.id,
        kind: 'direct',
        title: peer ? peer.fullName : channel.title,
        description: peer
          ? `${peer.position}${peerClass ? ` · ${peerClass.shortName}` : ''}`
          : channel.description,
        avatarColor: peerClass?.badgeColor === '#12141A' ? '#004B9B' : peerClass?.badgeColor ?? '#004B9B',
        memberIds: [...channel.memberIds],
        peerEmployeeId: peerId,
        createdBy: channel.createdBy,
        createdAtIso: channel.createdAtIso,
        unreadCount,
        lastReadAtIso,
        messages,
      };
    }

    return {
      id: channel.id,
      kind: 'group',
      title: channel.title,
      description: channel.description,
      avatarColor: channel.avatarColor,
      memberIds: [...channel.memberIds],
      createdBy: channel.createdBy,
      createdAtIso: channel.createdAtIso,
      unreadCount,
      lastReadAtIso,
      messages,
    };
  }

  public async getBootstrapForEmployee(viewerEmployeeId: string): Promise<{
    channels: TeamChatChannel[];
    onlineEmployeeIds: string[];
  }> {
    await this.ensurePostgresReady();
    const visible: TeamChatChannel[] = [];
    for (const channel of this.channels.values()) {
      if (!this.canEmployeeAccessChannel(viewerEmployeeId, channel)) continue;
      visible.push(this.serializeChannelForViewer(channel, viewerEmployeeId));
    }

    // Group channels first (default order), then DMs sorted by latest activity
    visible.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'group' ? -1 : 1;
      if (a.kind === 'group') {
        const aDefault = DEFAULT_GROUP_CHANNELS.findIndex((c) => c.id === a.id);
        const bDefault = DEFAULT_GROUP_CHANNELS.findIndex((c) => c.id === b.id);
        if (aDefault !== -1 && bDefault !== -1) return aDefault - bDefault;
        if (aDefault !== -1) return -1;
        if (bDefault !== -1) return 1;
      }
      const aLast = a.messages[a.messages.length - 1]?.createdAtIso ?? a.createdAtIso;
      const bLast = b.messages[b.messages.length - 1]?.createdAtIso ?? b.createdAtIso;
      return bLast.localeCompare(aLast);
    });

    return {
      channels: visible,
      onlineEmployeeIds: this.getOnlineEmployeeIds(),
    };
  }

  public async createGroupChannel(input: {
    creatorEmployeeId: string;
    title: string;
    description?: string;
    avatarColor?: string;
  }): Promise<TeamChatChannel> {
    const pool = await this.ensurePostgresReady();
    const title = stripControlAndDangerousChars(input.title).trim().slice(0, 60);
    if (title.length < 2) {
      throw new AppSecurityError(
        400,
        'INVALID_CHANNEL_TITLE',
        'Назва каналу має містити щонайменше 2 символи.'
      );
    }
    const description = stripControlAndDangerousChars(input.description ?? '')
      .trim()
      .slice(0, 180);
    const color =
      input.avatarColor && CHANNEL_COLORS.includes(input.avatarColor)
        ? input.avatarColor
        : CHANNEL_COLORS[this.channels.size % CHANNEL_COLORS.length];

    const id = `team-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const createdAtIso = new Date().toISOString();
    const stored: StoredChannel = {
      id,
      kind: 'group',
      title,
      description: description || 'Внутрішній канал команди',
      avatarColor: color,
      memberIds: [...this.allEmployeeIds],
      createdBy: input.creatorEmployeeId,
      createdAtIso,
    };

    this.channels.set(id, stored);
    this.messagesByChannel.set(id, []);

    if (pool) {
      try {
        await pool.query(
          `INSERT INTO public.erp_team_channels (
             channel_id, kind, title, description, avatar_color, member_ids_json, created_by
           ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
          [
            stored.id,
            stored.kind,
            stored.title,
            stored.description,
            stored.avatarColor,
            JSON.stringify(stored.memberIds),
            stored.createdBy,
          ]
        );
      } catch (err) {
        console.warn(formatRedactedServerLog('team-chat-pg-channel', err));
      }
    }

    const serialized = this.serializeChannelForViewer(stored, input.creatorEmployeeId);
    this.broadcastToChannel(stored, {
      type: 'channel:created',
      channel: serialized,
    });
    return serialized;
  }

  public async sendMessage(input: {
    channelId: string;
    senderEmployeeId: string;
    senderName: string;
    senderInitial: string;
    senderRole: string;
    text: string;
    attachment?: TeamChatAttachment | null;
  }): Promise<TeamChatMessage> {
    const pool = await this.ensurePostgresReady();
    const channel = this.channels.get(input.channelId);
    if (!channel) {
      throw new AppSecurityError(404, 'CHANNEL_NOT_FOUND', 'Канал або діалог не знайдено.');
    }
    if (!this.canEmployeeAccessChannel(input.senderEmployeeId, channel)) {
      throw new AppSecurityError(403, 'FORBIDDEN_CHANNEL', 'Немає доступу до цього діалогу.');
    }

    const cleanText = sanitizeMessageText(input.text);
    const attachment = input.attachment ?? null;
    if (!cleanText && !attachment) {
      throw new AppSecurityError(400, 'EMPTY_MESSAGE', 'Повідомлення не може бути порожнім.');
    }

    const createdAtIso = new Date().toISOString();
    const msg: StoredMessage = {
      id: `tm-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
      channelId: channel.id,
      senderEmployeeId: input.senderEmployeeId,
      senderName: input.senderName,
      senderInitial: input.senderInitial,
      senderRole: input.senderRole,
      text: cleanText || (attachment ? attachment.name : ''),
      createdAtIso,
      edited: false,
      editedAtIso: null,
      attachment,
    };

    const list = this.messagesByChannel.get(channel.id) ?? [];
    list.push(msg);
    if (list.length > 500) {
      list.splice(0, list.length - 500);
    }
    this.messagesByChannel.set(channel.id, list);

    // Sender has implicitly read up to their own message
    const watermarks = this.readWatermarks.get(channel.id) ?? new Map<string, string>();
    watermarks.set(input.senderEmployeeId, createdAtIso);
    this.readWatermarks.set(channel.id, watermarks);

    if (pool) {
      try {
        await pool.query(
          `INSERT INTO public.erp_team_messages (
             message_id, channel_id, sender_employee_id, sender_name, sender_initial,
             sender_role, body_text, attachment_json, edited, created_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, FALSE, $9::timestamptz)`,
          [
            msg.id,
            msg.channelId,
            msg.senderEmployeeId,
            msg.senderName,
            msg.senderInitial,
            msg.senderRole,
            msg.text,
            msg.attachment ? JSON.stringify(msg.attachment) : null,
            msg.createdAtIso,
          ]
        );
        await pool.query(
          `INSERT INTO public.erp_team_channel_reads (channel_id, employee_id, last_read_at)
           VALUES ($1, $2, $3::timestamptz)
           ON CONFLICT (channel_id, employee_id)
           DO UPDATE SET last_read_at = GREATEST(public.erp_team_channel_reads.last_read_at, EXCLUDED.last_read_at)`,
          [channel.id, input.senderEmployeeId, createdAtIso]
        );
      } catch (err) {
        console.warn(formatRedactedServerLog('team-chat-pg-send', err));
      }
    }

    const serialized = this.serializeMessage(msg);
    this.broadcastToChannel(channel, {
      type: 'message:created',
      message: serialized,
    });
    return serialized;
  }

  public async editMessage(input: {
    channelId: string;
    messageId: string;
    actorEmployeeId: string;
    text: string;
  }): Promise<TeamChatMessage> {
    const pool = await this.ensurePostgresReady();
    const channel = this.channels.get(input.channelId);
    if (!channel) {
      throw new AppSecurityError(404, 'CHANNEL_NOT_FOUND', 'Канал не знайдено.');
    }
    if (!this.canEmployeeAccessChannel(input.actorEmployeeId, channel)) {
      throw new AppSecurityError(403, 'FORBIDDEN_CHANNEL', 'Немає доступу до цього діалогу.');
    }

    const list = this.messagesByChannel.get(channel.id) ?? [];
    const target = list.find((m) => m.id === input.messageId);
    if (!target) {
      throw new AppSecurityError(404, 'MESSAGE_NOT_FOUND', 'Повідомлення не знайдено.');
    }
    if (target.senderEmployeeId !== input.actorEmployeeId) {
      throw new AppSecurityError(
        403,
        'FORBIDDEN_EDIT',
        'Редагувати можна лише власні повідомлення.'
      );
    }

    const cleanText = sanitizeMessageText(input.text);
    if (!cleanText) {
      throw new AppSecurityError(400, 'EMPTY_MESSAGE', 'Текст повідомлення не може бути порожнім.');
    }

    target.text = cleanText;
    target.edited = true;
    target.editedAtIso = new Date().toISOString();

    if (pool) {
      try {
        await pool.query(
          `UPDATE public.erp_team_messages
           SET body_text = $1, edited = TRUE, edited_at = $2::timestamptz
           WHERE message_id = $3 AND channel_id = $4`,
          [target.text, target.editedAtIso, target.id, channel.id]
        );
      } catch (err) {
        console.warn(formatRedactedServerLog('team-chat-pg-edit', err));
      }
    }

    const serialized = this.serializeMessage(target);
    this.broadcastToChannel(channel, {
      type: 'message:updated',
      channelId: channel.id,
      message: serialized,
    });
    return serialized;
  }

  public async deleteMessage(input: {
    channelId: string;
    messageId: string;
    actorEmployeeId: string;
    actorIsOwner: boolean;
  }): Promise<void> {
    const pool = await this.ensurePostgresReady();
    const channel = this.channels.get(input.channelId);
    if (!channel) {
      throw new AppSecurityError(404, 'CHANNEL_NOT_FOUND', 'Канал не знайдено.');
    }
    if (!this.canEmployeeAccessChannel(input.actorEmployeeId, channel)) {
      throw new AppSecurityError(403, 'FORBIDDEN_CHANNEL', 'Немає доступу до цього діалогу.');
    }

    const list = this.messagesByChannel.get(channel.id) ?? [];
    const idx = list.findIndex((m) => m.id === input.messageId);
    if (idx === -1) {
      return;
    }
    const target = list[idx];
    if (target.senderEmployeeId !== input.actorEmployeeId && !input.actorIsOwner) {
      throw new AppSecurityError(
        403,
        'FORBIDDEN_DELETE',
        'Видалити повідомлення може лише автор або керівник.'
      );
    }

    list.splice(idx, 1);

    if (pool) {
      try {
        await pool.query(
          `DELETE FROM public.erp_team_messages WHERE message_id = $1 AND channel_id = $2`,
          [input.messageId, channel.id]
        );
      } catch (err) {
        console.warn(formatRedactedServerLog('team-chat-pg-delete', err));
      }
    }

    this.broadcastToChannel(channel, {
      type: 'message:deleted',
      channelId: channel.id,
      messageId: input.messageId,
    });
  }

  public async markChannelRead(input: {
    channelId: string;
    employeeId: string;
  }): Promise<{ readAtIso: string }> {
    const pool = await this.ensurePostgresReady();
    const channel = this.channels.get(input.channelId);
    if (!channel) {
      throw new AppSecurityError(404, 'CHANNEL_NOT_FOUND', 'Канал не знайдено.');
    }
    if (!this.canEmployeeAccessChannel(input.employeeId, channel)) {
      throw new AppSecurityError(403, 'FORBIDDEN_CHANNEL', 'Немає доступу до цього діалогу.');
    }

    const readAtIso = new Date().toISOString();
    const watermarks = this.readWatermarks.get(channel.id) ?? new Map<string, string>();
    watermarks.set(input.employeeId, readAtIso);
    this.readWatermarks.set(channel.id, watermarks);

    if (pool) {
      try {
        await pool.query(
          `INSERT INTO public.erp_team_channel_reads (channel_id, employee_id, last_read_at)
           VALUES ($1, $2, $3::timestamptz)
           ON CONFLICT (channel_id, employee_id)
           DO UPDATE SET last_read_at = GREATEST(public.erp_team_channel_reads.last_read_at, EXCLUDED.last_read_at)`,
          [channel.id, input.employeeId, readAtIso]
        );
      } catch (err) {
        console.warn(formatRedactedServerLog('team-chat-pg-read', err));
      }
    }

    this.broadcastToChannel(channel, {
      type: 'channel:read',
      channelId: channel.id,
      employeeId: input.employeeId,
      readAtIso,
    });

    return { readAtIso };
  }

  public handleTypingSignal(input: {
    channelId: string;
    employeeId: string;
    displayName: string;
    isTyping: boolean;
  }): void {
    const channel = this.channels.get(input.channelId);
    if (!channel || !this.canEmployeeAccessChannel(input.employeeId, channel)) {
      return;
    }
    this.broadcastToChannel(
      channel,
      {
        type: 'typing:update',
        channelId: channel.id,
        employeeId: input.employeeId,
        displayName: input.displayName,
        isTyping: Boolean(input.isTyping),
      },
      { excludeEmployeeId: input.employeeId }
    );
  }
}

export const sharedTeamChatService = new TeamChatService();

export function createTeamChatRouter(
  authService: EmployeeAuthService,
  teamChatService: TeamChatService = sharedTeamChatService
): express.Router {
  const router = express.Router();

  const assertChatsAccess = (req: AuthenticatedRequest) => {
    const session = req.authSession;
    if (!session) {
      throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
    }
    const employee = authService.getEmployeeById(session.employeeId);
    const classDef = authService.getClassDefinition(session.classId);
    if (!employee || !classDef.allowedScreens.includes('chats')) {
      throw new AppSecurityError(
        403,
        'FORBIDDEN_MODULE',
        'Внутрішній чат недоступний для вашого класу доступу.'
      );
    }
    return { session, employee, classDef };
  };

  router.get('/api/team-chat/bootstrap', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { employee } = assertChatsAccess(req);
      const data = await teamChatService.getBootstrapForEmployee(employee.employeeId);
      return res.json({ ok: true, data });
    } catch (error) {
      next(error);
    }
  });

  router.post('/api/team-chat/channels', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { employee } = assertChatsAccess(req);
      const body = validateStrictObject<{
        title: string;
        description?: string;
        avatarColor?: string;
      }>(req.body, {
        title: { type: 'string', required: true, minLength: 2, maxLength: 60 },
        description: { type: 'string', required: false, minLength: 0, maxLength: 180 },
        avatarColor: { type: 'string', required: false, minLength: 4, maxLength: 16 },
      });

      const channel = await teamChatService.createGroupChannel({
        creatorEmployeeId: employee.employeeId,
        title: body.title,
        description: body.description,
        avatarColor: body.avatarColor,
      });
      return res.status(201).json({ ok: true, data: channel });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/api/team-chat/channels/:channelId/messages',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { employee, classDef } = assertChatsAccess(req);
        const channelId = decodeURIComponent(String(req.params.channelId ?? '')).slice(0, 80);
        const body = validateStrictObject<{
          text?: string;
          attachment?: TeamChatAttachment | null;
        }>(req.body, {
          text: { type: 'string', required: false, minLength: 0, maxLength: 2000 },
          attachment: {
            type: 'custom',
            required: false,
            validate: validateAttachment,
          },
        });

        const message = await teamChatService.sendMessage({
          channelId,
          senderEmployeeId: employee.employeeId,
          senderName: employee.displayName,
          senderInitial: employee.initial,
          senderRole: classDef.shortName,
          text: body.text ?? '',
          attachment: body.attachment ?? null,
        });
        return res.status(201).json({ ok: true, data: message });
      } catch (error) {
        next(error);
      }
    }
  );

  router.patch(
    '/api/team-chat/channels/:channelId/messages/:messageId',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { employee } = assertChatsAccess(req);
        const channelId = decodeURIComponent(String(req.params.channelId ?? '')).slice(0, 80);
        const messageId = decodeURIComponent(String(req.params.messageId ?? '')).slice(0, 80);
        const body = validateStrictObject<{ text: string }>(req.body, {
          text: { type: 'string', required: true, minLength: 1, maxLength: 2000 },
        });

        const message = await teamChatService.editMessage({
          channelId,
          messageId,
          actorEmployeeId: employee.employeeId,
          text: body.text,
        });
        return res.json({ ok: true, data: message });
      } catch (error) {
        next(error);
      }
    }
  );

  router.delete(
    '/api/team-chat/channels/:channelId/messages/:messageId',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { session, employee } = assertChatsAccess(req);
        const channelId = decodeURIComponent(String(req.params.channelId ?? '')).slice(0, 80);
        const messageId = decodeURIComponent(String(req.params.messageId ?? '')).slice(0, 80);

        await teamChatService.deleteMessage({
          channelId,
          messageId,
          actorEmployeeId: employee.employeeId,
          actorIsOwner: session.classId === 'owner',
        });
        return res.json({ ok: true });
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    '/api/team-chat/channels/:channelId/read',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { employee } = assertChatsAccess(req);
        const channelId = decodeURIComponent(String(req.params.channelId ?? '')).slice(0, 80);
        validateStrictObject<Record<string, never>>(req.body ?? {}, {});
        const data = await teamChatService.markChannelRead({
          channelId,
          employeeId: employee.employeeId,
        });
        return res.json({ ok: true, data });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}

function rejectUpgrade(socket: Duplex, statusCode: number, message: string): void {
  try {
    socket.write(
      `HTTP/1.1 ${statusCode} ${message}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${message}`
    );
  } catch {
    // Ignore write failure
  }
  socket.destroy();
}

export function attachTeamChatWebSocket(
  httpServer: http.Server,
  teamChatService: TeamChatService = sharedTeamChatService
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  httpServer.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname !== '/ws/team-chat') {
      return;
    }

    // Validate Origin against allowed server origins to prevent cross-site WS hijacking
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (originHeader) {
      const allowed = getAllowedOrigins(req as unknown as express.Request);
      try {
        const parsedOrigin = new URL(originHeader).origin.toLowerCase();
        if (!allowed.has(parsedOrigin)) {
          rejectUpgrade(socket, 403, 'Forbidden Origin');
          return;
        }
      } catch {
        rejectUpgrade(socket, 403, 'Invalid Origin');
        return;
      }
    }

    const session = readSessionFromRequest(req as unknown as express.Request);
    if (!session) {
      rejectUpgrade(socket, 401, 'Unauthorized');
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      teamChatService.registerSocket(session.employeeId, ws);

      ws.on('message', (rawData) => {
        try {
          const parsed = JSON.parse(String(rawData)) as {
            type?: string;
            channelId?: unknown;
            isTyping?: unknown;
          };
          if (parsed.type === 'ping') {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'pong' }));
            }
            return;
          }
          if (
            parsed.type === 'typing' &&
            typeof parsed.channelId === 'string' &&
            typeof parsed.isTyping === 'boolean'
          ) {
            teamChatService.handleTypingSignal({
              channelId: parsed.channelId.slice(0, 80),
              employeeId: session.employeeId,
              displayName: session.displayName,
              isTyping: parsed.isTyping,
            });
          }
        } catch {
          // Ignore malformed WS frames
        }
      });

      ws.on('close', () => {
        teamChatService.unregisterSocket(session.employeeId, ws);
      });
      ws.on('error', () => {
        teamChatService.unregisterSocket(session.employeeId, ws);
      });
    });
  });

  return wss;
}
