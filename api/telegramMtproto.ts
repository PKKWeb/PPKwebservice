import type http from 'node:http';
import type { Duplex } from 'node:stream';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { TelegramClient, Api } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { NewMessage } from 'telegram/events/index.js';
import { EditedMessage } from 'telegram/events/EditedMessage.js';
import { DeletedMessage } from 'telegram/events/DeletedMessage.js';
import type {
  TelegramAccountInfo,
  TelegramDialogKind,
  TelegramDialogSummary,
  TelegramMediaKind,
  TelegramMessageItem,
  TelegramServerEvent,
  TelegramStatusSnapshot,
} from '../src/types/telegram.ts';
import { getTelegramAvatarColor } from '../src/utils/telegramChatState.ts';
import {
  TelegramSessionStore,
  type TelegramSessionStoreOptions,
} from './telegramSessionStore.ts';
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

const WORKSPACE_SESSION_KEY = 'company-workspace';
const MAX_MEDIA_BYTES = 25 * 1024 * 1024; // 25 MB cap
const PENDING_AUTH_TTL_MS = 10 * 60 * 1000; // 10 min
const SAFE_INLINE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'audio/ogg',
  'audio/mpeg',
]);

export interface TelegramConfig {
  apiId: number;
  apiHash: string;
  preconfiguredSessionString?: string;
}

export function resolveTelegramConfig(env: NodeJS.ProcessEnv = process.env): TelegramConfig | null {
  const rawId = (env.TELEGRAM_API_ID ?? '').trim();
  const rawHash = (env.TELEGRAM_API_HASH ?? '').trim();
  const apiId = Number.parseInt(rawId, 10);
  if (!Number.isFinite(apiId) || apiId <= 0 || rawHash.length < 16) {
    return null;
  }
  const preconfiguredSessionString = (env.TELEGRAM_SESSION_STRING ?? '').trim() || undefined;
  return { apiId, apiHash: rawHash, preconfiguredSessionString };
}

export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.length <= 6) return '••••••';
  return `${digits.slice(0, 4)}••••••${digits.slice(-2)}`;
}

export function normalizePhoneNumber(raw: string): string {
  const cleaned = raw.replace(/[\s()-]/g, '').trim();
  const withPlus = cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  if (!/^\+[1-9]\d{7,15}$/.test(withPlus)) {
    throw new AppSecurityError(
      400,
      'INVALID_PHONE',
      'Введіть номер телефону у міжнародному форматі (наприклад, +380XXXXXXXXX).'
    );
  }
  return withPlus;
}

function mapGramJsError(err: unknown): AppSecurityError {
  if (err instanceof AppSecurityError) return err;
  const msg =
    typeof err === 'object' && err !== null && 'errorMessage' in err
      ? String((err as { errorMessage?: unknown }).errorMessage)
      : err instanceof Error
      ? err.message
      : String(err);

  if (msg.includes('SESSION_PASSWORD_NEEDED')) {
    return new AppSecurityError(
      400,
      'TELEGRAM_2FA_DISABLED',
      'На цьому робочому Telegram увімкнено 2FA. Вимкніть двоетапну перевірку в налаштуваннях Telegram або передайте готову сесію через TELEGRAM_SESSION_STRING на сервері.'
    );
  }
  if (msg.includes('PHONE_NUMBER_INVALID')) {
    return new AppSecurityError(400, 'PHONE_NUMBER_INVALID', 'Некоректний номер телефону Telegram.');
  }
  if (msg.includes('PHONE_CODE_INVALID')) {
    return new AppSecurityError(
      400,
      'PHONE_CODE_INVALID',
      'Невірний код підтвердження. Перевірте цифри та спробуйте ще раз.'
    );
  }
  if (msg.includes('PHONE_CODE_EXPIRED')) {
    return new AppSecurityError(
      400,
      'PHONE_CODE_EXPIRED',
      'Термін дії коду минув. Запросіть новий код.'
    );
  }
  if (msg.includes('FLOOD_WAIT')) {
    const match = msg.match(/FLOOD_WAIT_(\d+)/);
    const secs = match ? Number(match[1]) : 60;
    return new AppSecurityError(
      429,
      'TELEGRAM_FLOOD_WAIT',
      `Telegram тимчасово обмежив запити. Повторіть спробу через ${secs} сек.`
    );
  }
  if (msg.includes('AUTH_KEY_UNREGISTERED') || msg.includes('SESSION_REVOKED')) {
    return new AppSecurityError(
      401,
      'TELEGRAM_SESSION_EXPIRED',
      'Сесія робочого Telegram завершилася. Власнику потрібно виконати повторний вхід.'
    );
  }
  if (msg.includes('MESSAGE_NOT_MODIFIED')) {
    return new AppSecurityError(400, 'MESSAGE_NOT_MODIFIED', 'Текст повідомлення не змінився.');
  }
  if (msg.includes('CHAT_WRITE_FORBIDDEN') || msg.includes('CHANNEL_PRIVATE')) {
    return new AppSecurityError(
      403,
      'TELEGRAM_FORBIDDEN',
      'Немає прав на надсилання повідомлень у цей чат.'
    );
  }
  return new AppSecurityError(
    502,
    'TELEGRAM_RPC_ERROR',
    'Не вдалося виконати запит до Telegram MTProto.'
  );
}

/**
 * Minimal adapter interface around GramJS TelegramClient so live MTProto and
 * deterministic unit tests share the exact same service logic.
 */
export interface TelegramClientAdapter {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  checkAuthorization(): Promise<boolean>;
  getSessionString(): string;
  sendCode(phoneNumber: string): Promise<{ phoneCodeHash: string; isCodeViaApp: boolean }>;
  signInWithCode(input: {
    phoneNumber: string;
    phoneCodeHash: string;
    phoneCode: string;
  }): Promise<void>;
  logOut(): Promise<void>;
  getMe(): Promise<TelegramAccountInfo>;
  getDialogs(limit: number): Promise<TelegramDialogSummary[]>;
  getMessages(dialogId: string, limit: number, offsetId?: number): Promise<TelegramMessageItem[]>;
  sendMessage(dialogId: string, text: string, replyToMsgId?: number): Promise<TelegramMessageItem>;
  editMessage(dialogId: string, messageId: number, text: string): Promise<TelegramMessageItem>;
  deleteMessages(dialogId: string, messageIds: number[]): Promise<void>;
  markAsRead(dialogId: string): Promise<void>;
  downloadProfilePhoto(dialogId: string): Promise<Buffer | null>;
  downloadMessageMedia(
    dialogId: string,
    messageId: number
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string } | null>;
  attachRealtimeHandlers(callbacks: {
    onNewMessage: (dialogId: string, message: TelegramMessageItem) => void;
    onEditedMessage: (dialogId: string, message: TelegramMessageItem) => void;
    onDeletedMessages: (dialogId: string | null, messageIds: number[]) => void;
  }): void;
}

class RealGramJsAdapter implements TelegramClientAdapter {
  private readonly client: TelegramClient;
  private readonly config: TelegramConfig;
  private readonly entityCache = new Map<string, unknown>();
  private meId = '';
  private handlersAttached = false;

  constructor(sessionString: string, config: TelegramConfig) {
    this.config = config;
    const session = new StringSession(sessionString);
    this.client = new TelegramClient(session, config.apiId, config.apiHash, {
      connectionRetries: 5,
      useWSS: true,
    });
    try {
      this.client.setLogLevel('error' as never);
    } catch {
      // Optional log level setter
    }
  }

  async connect(): Promise<void> {
    if (!this.client.connected) {
      await this.client.connect();
    }
  }

  async disconnect(): Promise<void> {
    try {
      await this.client.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }

  async checkAuthorization(): Promise<boolean> {
    try {
      return await this.client.checkAuthorization();
    } catch {
      return false;
    }
  }

  getSessionString(): string {
    const saved = this.client.session.save();
    return typeof saved === 'string' ? saved : '';
  }

  async sendCode(phoneNumber: string): Promise<{ phoneCodeHash: string; isCodeViaApp: boolean }> {
    await this.connect();
    const res = await this.client.sendCode(
      { apiId: this.config.apiId, apiHash: this.config.apiHash },
      phoneNumber
    );
    return {
      phoneCodeHash: res.phoneCodeHash,
      isCodeViaApp: Boolean(res.isCodeViaApp),
    };
  }

  async signInWithCode(input: {
    phoneNumber: string;
    phoneCodeHash: string;
    phoneCode: string;
  }): Promise<void> {
    await this.connect();
    await this.client.invoke(
      new Api.auth.SignIn({
        phoneNumber: input.phoneNumber,
        phoneCodeHash: input.phoneCodeHash,
        phoneCode: input.phoneCode,
      })
    );
  }

  async logOut(): Promise<void> {
    try {
      await this.connect();
      await this.client.invoke(new Api.auth.LogOut());
    } catch {
      // Ignore logout RPC error if already disconnected
    }
    await this.disconnect();
  }

  async getMe(): Promise<TelegramAccountInfo> {
    await this.connect();
    const me = (await this.client.getMe()) as Api.User;
    this.meId = me.id?.toString?.() ?? '';
    return {
      id: this.meId,
      firstName: me.firstName ?? '',
      lastName: me.lastName ?? '',
      username: me.username ? `@${me.username}` : '',
      phone: me.phone ? maskPhoneNumber(`+${me.phone}`) : '',
    };
  }

  private resolvePeerIdFromMessage(msg: Api.Message): string {
    const rawChatId = (msg as unknown as { chatId?: { toString(): string } }).chatId;
    if (rawChatId) return rawChatId.toString();
    const peer = msg.peerId;
    if (peer instanceof Api.PeerUser) return peer.userId.toString();
    if (peer instanceof Api.PeerChat) return `-${peer.chatId.toString()}`;
    if (peer instanceof Api.PeerChannel) return `-100${peer.channelId.toString()}`;
    return '0';
  }

  private extractMediaMeta(msg: Api.Message): {
    mediaKind: TelegramMediaKind;
    mediaFileName: string | null;
    mediaMimeType: string | null;
    mediaSizeBytes: number | null;
  } {
    const media = msg.media;
    if (!media) {
      return { mediaKind: null, mediaFileName: null, mediaMimeType: null, mediaSizeBytes: null };
    }
    if (media instanceof Api.MessageMediaPhoto) {
      return {
        mediaKind: 'photo',
        mediaFileName: `photo_${msg.id}.jpg`,
        mediaMimeType: 'image/jpeg',
        mediaSizeBytes: null,
      };
    }
    if (media instanceof Api.MessageMediaDocument && media.document instanceof Api.Document) {
      const doc = media.document;
      const mimeType = doc.mimeType || 'application/octet-stream';
      const sizeBytes = doc.size ? Number(doc.size.toString()) : null;
      let fileName: string | null = null;
      let kind: TelegramMediaKind = 'document';

      for (const attr of doc.attributes ?? []) {
        if (attr instanceof Api.DocumentAttributeFilename) {
          fileName = attr.fileName;
        } else if (attr instanceof Api.DocumentAttributeSticker) {
          kind = 'sticker';
        } else if (attr instanceof Api.DocumentAttributeVideo) {
          kind = 'video';
        } else if (attr instanceof Api.DocumentAttributeAudio) {
          kind = attr.voice ? 'voice' : 'audio';
        }
      }
      return {
        mediaKind: kind,
        mediaFileName: fileName,
        mediaMimeType: mimeType,
        mediaSizeBytes: sizeBytes,
      };
    }
    return { mediaKind: null, mediaFileName: null, mediaMimeType: null, mediaSizeBytes: null };
  }

  private mapMessage(msg: Api.Message, dialogId: string, senderNameFallback = ''): TelegramMessageItem {
    const media = this.extractMediaMeta(msg);
    const sender = (msg as unknown as { sender?: Api.User | Api.Chat | Api.Channel }).sender;
    let senderName = senderNameFallback;
    let senderId = '';

    if (sender instanceof Api.User) {
      senderId = sender.id.toString();
      senderName =
        [sender.firstName, sender.lastName].filter(Boolean).join(' ').trim() ||
        (sender.username ? `@${sender.username}` : 'Користувач');
    } else if (sender instanceof Api.Chat || sender instanceof Api.Channel) {
      senderId = sender.id.toString();
      senderName = sender.title ?? senderNameFallback;
    } else if (msg.fromId instanceof Api.PeerUser) {
      senderId = msg.fromId.userId.toString();
    } else if (msg.out) {
      senderId = this.meId;
      senderName = 'Ви';
    }

    const replyTo =
      msg.replyTo && 'replyToMsgId' in msg.replyTo && typeof msg.replyTo.replyToMsgId === 'number'
        ? msg.replyTo.replyToMsgId
        : null;

    const dateMs = typeof msg.date === 'number' ? msg.date * 1000 : Date.now();
    return {
      id: msg.id,
      dialogId,
      text: msg.message ?? '',
      dateIso: new Date(dateMs).toISOString(),
      out: Boolean(msg.out),
      senderId,
      senderName,
      edited: Boolean(msg.editDate),
      replyToMsgId: replyTo,
      mediaKind: media.mediaKind,
      mediaFileName: media.mediaFileName,
      mediaMimeType: media.mediaMimeType,
      mediaSizeBytes: media.mediaSizeBytes,
      read: true,
    };
  }

  private async resolveEntity(dialogId: string): Promise<unknown> {
    const cached = this.entityCache.get(dialogId);
    if (cached) return cached;
    await this.connect();
    try {
      const entity = await this.client.getInputEntity(dialogId);
      this.entityCache.set(dialogId, entity);
      return entity;
    } catch {
      await this.getDialogs(100);
      const afterRefresh = this.entityCache.get(dialogId);
      if (afterRefresh) return afterRefresh;
      throw new AppSecurityError(404, 'DIALOG_NOT_FOUND', 'Чат не знайдено у робочому Telegram.');
    }
  }

  async getDialogs(limit: number): Promise<TelegramDialogSummary[]> {
    await this.connect();
    const dialogs = await this.client.getDialogs({ limit });
    const result: TelegramDialogSummary[] = [];

    for (const d of dialogs) {
      const dialogId = d.id?.toString?.();
      if (!dialogId) continue;
      if (d.entity) {
        this.entityCache.set(dialogId, d.entity);
      }

      const entity = d.entity;
      let kind: TelegramDialogKind = 'user';
      let title = d.title || d.name || 'Чат';
      let username = '';
      let phone = '';
      let online = false;
      let verified = false;
      let participantsCount: number | null = null;
      let hasPhoto = false;

      if (entity instanceof Api.User) {
        if (entity.self) {
          kind = 'saved';
          title = 'Збережені повідомлення';
        } else if (entity.bot) {
          kind = 'bot';
        } else {
          kind = 'user';
        }
        if (entity.username) username = `@${entity.username}`;
        if (entity.phone) phone = `+${entity.phone}`;
        online = entity.status instanceof Api.UserStatusOnline;
        verified = Boolean(entity.verified);
        hasPhoto = Boolean(entity.photo && !(entity.photo instanceof Api.UserProfilePhotoEmpty));
      } else if (entity instanceof Api.Channel) {
        kind = entity.megagroup ? 'group' : 'channel';
        if (entity.username) username = `@${entity.username}`;
        verified = Boolean(entity.verified);
        participantsCount =
          typeof entity.participantsCount === 'number' ? entity.participantsCount : null;
        hasPhoto = Boolean(entity.photo && !(entity.photo instanceof Api.ChatPhotoEmpty));
      } else if (entity instanceof Api.Chat) {
        kind = 'group';
        participantsCount =
          typeof entity.participantsCount === 'number' ? entity.participantsCount : null;
        hasPhoto = Boolean(entity.photo && !(entity.photo instanceof Api.ChatPhotoEmpty));
      }

      const lastMsg = d.message instanceof Api.Message ? d.message : null;
      const mappedLast = lastMsg ? this.mapMessage(lastMsg, dialogId, title) : null;
      const rawDialogObj = d.dialog as unknown as {
        notifySettings?: { muteUntil?: number };
      };
      const muteUntil = rawDialogObj?.notifySettings?.muteUntil ?? 0;
      const muted = muteUntil > Math.floor(Date.now() / 1000);

      let lastPreview = '';
      if (mappedLast) {
        if (mappedLast.text.trim()) {
          lastPreview = mappedLast.text.trim();
        } else if (mappedLast.mediaKind === 'photo') {
          lastPreview = 'Фото';
        } else if (mappedLast.mediaKind === 'video') {
          lastPreview = 'Відео';
        } else if (mappedLast.mediaKind === 'voice') {
          lastPreview = 'Голосове повідомлення';
        } else if (mappedLast.mediaKind === 'sticker') {
          lastPreview = 'Стікер';
        } else if (mappedLast.mediaKind === 'document') {
          lastPreview = mappedLast.mediaFileName ? `Файл: ${mappedLast.mediaFileName}` : 'Документ';
        }
      }

      result.push({
        id: dialogId,
        title,
        kind,
        username,
        phone,
        unreadCount: Number(d.unreadCount ?? 0),
        pinned: Boolean(d.pinned),
        archived: Boolean(d.archived),
        muted,
        lastMessage: lastPreview,
        lastMessageId: mappedLast?.id ?? null,
        lastMessageDateIso: mappedLast?.dateIso ?? null,
        lastMessageOut: mappedLast?.out ?? false,
        participantsCount,
        online,
        verified,
        avatarColor: getTelegramAvatarColor(dialogId),
        hasPhoto,
      });
    }

    return result;
  }

  async getMessages(
    dialogId: string,
    limit: number,
    offsetId?: number
  ): Promise<TelegramMessageItem[]> {
    await this.connect();
    const entity = await this.resolveEntity(dialogId);
    const rawMessages = await this.client.getMessages(entity as never, {
      limit,
      ...(offsetId && offsetId > 0 ? { offsetId } : {}),
    });
    const items: TelegramMessageItem[] = [];
    for (const m of rawMessages) {
      if (m instanceof Api.Message) {
        items.push(this.mapMessage(m, dialogId));
      }
    }
    return items.sort((a, b) => a.id - b.id);
  }

  async sendMessage(
    dialogId: string,
    text: string,
    replyToMsgId?: number
  ): Promise<TelegramMessageItem> {
    await this.connect();
    const entity = await this.resolveEntity(dialogId);
    const sent = await this.client.sendMessage(entity as never, {
      message: text,
      ...(replyToMsgId && replyToMsgId > 0 ? { replyTo: replyToMsgId } : {}),
    });
    return this.mapMessage(sent as Api.Message, dialogId, 'Ви');
  }

  async editMessage(
    dialogId: string,
    messageId: number,
    text: string
  ): Promise<TelegramMessageItem> {
    await this.connect();
    const entity = await this.resolveEntity(dialogId);
    const updated = await this.client.editMessage(entity as never, {
      message: messageId,
      text,
    });
    const mapped = this.mapMessage(updated as Api.Message, dialogId, 'Ви');
    return { ...mapped, edited: true };
  }

  async deleteMessages(dialogId: string, messageIds: number[]): Promise<void> {
    await this.connect();
    const entity = await this.resolveEntity(dialogId);
    await this.client.deleteMessages(entity as never, messageIds, { revoke: true });
  }

  async markAsRead(dialogId: string): Promise<void> {
    await this.connect();
    const entity = await this.resolveEntity(dialogId);
    await this.client.markAsRead(entity as never);
  }

  async downloadProfilePhoto(dialogId: string): Promise<Buffer | null> {
    await this.connect();
    const entity = await this.resolveEntity(dialogId);
    const downloaded = await this.client.downloadProfilePhoto(entity as never, { isBig: false });
    if (Buffer.isBuffer(downloaded) && downloaded.length > 0) {
      return downloaded;
    }
    return null;
  }

  async downloadMessageMedia(
    dialogId: string,
    messageId: number
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string } | null> {
    await this.connect();
    const entity = await this.resolveEntity(dialogId);
    const msgs = await this.client.getMessages(entity as never, { ids: [messageId] });
    const target = msgs[0];
    if (!(target instanceof Api.Message) || !target.media) {
      return null;
    }
    const meta = this.extractMediaMeta(target);
    if (meta.mediaSizeBytes && meta.mediaSizeBytes > MAX_MEDIA_BYTES) {
      throw new AppSecurityError(413, 'MEDIA_TOO_LARGE', 'Файл занадто великий для завантаження.');
    }
    const downloaded = await this.client.downloadMedia(target);
    if (!Buffer.isBuffer(downloaded) || downloaded.length === 0) {
      return null;
    }
    if (downloaded.length > MAX_MEDIA_BYTES) {
      throw new AppSecurityError(413, 'MEDIA_TOO_LARGE', 'Файл занадто великий для завантаження.');
    }
    return {
      buffer: downloaded,
      mimeType: meta.mediaMimeType || 'application/octet-stream',
      fileName: meta.mediaFileName || `telegram_${messageId}`,
    };
  }

  attachRealtimeHandlers(callbacks: {
    onNewMessage: (dialogId: string, message: TelegramMessageItem) => void;
    onEditedMessage: (dialogId: string, message: TelegramMessageItem) => void;
    onDeletedMessages: (dialogId: string | null, messageIds: number[]) => void;
  }): void {
    if (this.handlersAttached) return;
    this.handlersAttached = true;

    this.client.addEventHandler((event) => {
      const msg = (event as { message?: Api.Message }).message;
      if (!(msg instanceof Api.Message)) return;
      const dialogId = this.resolvePeerIdFromMessage(msg);
      callbacks.onNewMessage(dialogId, this.mapMessage(msg, dialogId));
    }, new NewMessage({}));

    this.client.addEventHandler((event) => {
      const msg = (event as { message?: Api.Message }).message;
      if (!(msg instanceof Api.Message)) return;
      const dialogId = this.resolvePeerIdFromMessage(msg);
      callbacks.onEditedMessage(dialogId, this.mapMessage(msg, dialogId));
    }, new EditedMessage({}));

    this.client.addEventHandler((event) => {
      const del = event as { deletedIds?: number[]; chatId?: { toString(): string } };
      const ids = Array.isArray(del.deletedIds) ? del.deletedIds : [];
      if (ids.length === 0) return;
      const dialogId = del.chatId ? del.chatId.toString() : null;
      callbacks.onDeletedMessages(dialogId, ids);
    }, new DeletedMessage({}));
  }
}

interface PendingLoginState {
  client: TelegramClientAdapter;
  phoneNumber: string;
  phoneCodeHash: string;
  phoneCodeViaApp: boolean;
  expiresAt: number;
}

interface AuthorizedConnection {
  client: TelegramClientAdapter;
  account: TelegramAccountInfo;
}

interface RegisteredSocket {
  ws: WebSocket;
  canManageConnection: boolean;
}

export interface TelegramMtprotoServiceOptions {
  configResolver?: () => TelegramConfig | null;
  sessionStore?: TelegramSessionStore;
  sessionStoreOptions?: TelegramSessionStoreOptions;
  clientFactory?: (sessionString: string, config: TelegramConfig) => TelegramClientAdapter;
}

export class TelegramMtprotoService {
  private readonly configResolver: () => TelegramConfig | null;
  private readonly sessionStore: TelegramSessionStore;
  private readonly clientFactory: (
    sessionString: string,
    config: TelegramConfig
  ) => TelegramClientAdapter;
  private activeConnection: AuthorizedConnection | null = null;
  private pendingLogin: PendingLoginState | null = null;
  private restorePromise: Promise<AuthorizedConnection | null> | null = null;
  private readonly connectedSockets = new Set<RegisteredSocket>();
  private readonly avatarCache = new Map<string, { buffer: Buffer | null; expiresAt: number }>();

  constructor(options: TelegramMtprotoServiceOptions = {}) {
    this.configResolver = options.configResolver ?? (() => resolveTelegramConfig());
    this.sessionStore =
      options.sessionStore ?? new TelegramSessionStore(options.sessionStoreOptions);
    this.clientFactory =
      options.clientFactory ??
      ((sessionString, config) => new RealGramJsAdapter(sessionString, config));
  }

  private getConfigOrThrow(): TelegramConfig {
    const cfg = this.configResolver();
    if (!cfg) {
      throw new AppSecurityError(
        503,
        'TELEGRAM_NOT_CONFIGURED',
        'На сервері ще не налаштовано TELEGRAM_API_ID та TELEGRAM_API_HASH.'
      );
    }
    return cfg;
  }

  registerSocket(ws: WebSocket, canManageConnection: boolean): RegisteredSocket {
    const entry: RegisteredSocket = { ws, canManageConnection };
    this.connectedSockets.add(entry);
    return entry;
  }

  unregisterSocket(entry: RegisteredSocket): void {
    this.connectedSockets.delete(entry);
  }

  private broadcastEvent(event: TelegramServerEvent): void {
    if (this.connectedSockets.size === 0) return;
    for (const entry of this.connectedSockets) {
      if (entry.ws.readyState !== WebSocket.OPEN) continue;
      try {
        if (event.type === 'tg:status') {
          const personalized: TelegramServerEvent = {
            type: 'tg:status',
            snapshot: {
              ...event.snapshot,
              canManageConnection: entry.canManageConnection,
            },
          };
          entry.ws.send(JSON.stringify(personalized));
        } else {
          entry.ws.send(JSON.stringify(event));
        }
      } catch {
        // Ignore broken socket
      }
    }
  }

  private wireRealtime(client: TelegramClientAdapter): void {
    client.attachRealtimeHandlers({
      onNewMessage: (dialogId, message) => {
        this.broadcastEvent({
          type: 'tg:message:created',
          dialogId,
          message,
        });
      },
      onEditedMessage: (dialogId, message) => {
        this.broadcastEvent({
          type: 'tg:message:updated',
          dialogId,
          message,
        });
      },
      onDeletedMessages: (dialogId, messageIds) => {
        this.broadcastEvent({
          type: 'tg:message:deleted',
          dialogId,
          messageIds,
        });
      },
    });
  }

  private async ensureRestoredConnection(): Promise<AuthorizedConnection | null> {
    if (this.activeConnection) return this.activeConnection;

    const cfg = this.configResolver();
    if (!cfg) return null;

    if (this.restorePromise) return this.restorePromise;

    const task = (async (): Promise<AuthorizedConnection | null> => {
      const persisted = await this.sessionStore.load(WORKSPACE_SESSION_KEY);
      const candidateSession = persisted?.sessionString || cfg.preconfiguredSessionString || '';
      if (!candidateSession) return null;

      const client = this.clientFactory(candidateSession, cfg);
      try {
        await client.connect();
        const authorized = await client.checkAuthorization();
        if (!authorized) {
          await client.disconnect();
          if (persisted) {
            await this.sessionStore.remove(WORKSPACE_SESSION_KEY);
          }
          return null;
        }
        const account = await client.getMe();
        this.wireRealtime(client);
        const conn: AuthorizedConnection = { client, account };
        this.activeConnection = conn;
        await this.sessionStore.save(
          WORKSPACE_SESSION_KEY,
          client.getSessionString() || candidateSession,
          account
        );
        return conn;
      } catch (err) {
        console.warn(formatRedactedServerLog('telegram-restore-session', err));
        await client.disconnect();
        return null;
      }
    })();

    this.restorePromise = task;
    try {
      return await task;
    } finally {
      this.restorePromise = null;
    }
  }

  private async requireAuthorizedConnection(): Promise<AuthorizedConnection> {
    this.getConfigOrThrow();
    const conn = await this.ensureRestoredConnection();
    if (!conn) {
      throw new AppSecurityError(
        401,
        'TELEGRAM_NOT_AUTHORIZED',
        'Робочий Telegram компанії ще не підключено.'
      );
    }
    return conn;
  }

  async getStatus(canManageConnection: boolean): Promise<TelegramStatusSnapshot> {
    const cfg = this.configResolver();
    if (!cfg) {
      return {
        configured: false,
        status: 'unconfigured',
        account: null,
        canManageConnection,
      };
    }

    const conn = await this.ensureRestoredConnection();
    if (conn) {
      return {
        configured: true,
        status: 'authorized',
        account: conn.account,
        canManageConnection,
      };
    }

    if (this.pendingLogin && this.pendingLogin.expiresAt > Date.now() && canManageConnection) {
      return {
        configured: true,
        status: 'awaiting_code',
        account: null,
        canManageConnection,
        phoneMask: maskPhoneNumber(this.pendingLogin.phoneNumber),
        phoneCodeViaApp: this.pendingLogin.phoneCodeViaApp,
      };
    }
    if (this.pendingLogin && this.pendingLogin.expiresAt <= Date.now()) {
      await this.pendingLogin.client.disconnect();
      this.pendingLogin = null;
    }

    return {
      configured: true,
      status: 'disconnected',
      account: null,
      canManageConnection,
    };
  }

  async sendLoginCode(rawPhone: string): Promise<TelegramStatusSnapshot> {
    const cfg = this.getConfigOrThrow();
    const phoneNumber = normalizePhoneNumber(rawPhone);

    if (this.pendingLogin) {
      await this.pendingLogin.client.disconnect();
      this.pendingLogin = null;
    }

    const client = this.clientFactory('', cfg);
    try {
      const { phoneCodeHash, isCodeViaApp } = await client.sendCode(phoneNumber);
      this.pendingLogin = {
        client,
        phoneNumber,
        phoneCodeHash,
        phoneCodeViaApp: isCodeViaApp,
        expiresAt: Date.now() + PENDING_AUTH_TTL_MS,
      };
      return {
        configured: true,
        status: 'awaiting_code',
        account: null,
        canManageConnection: true,
        phoneMask: maskPhoneNumber(phoneNumber),
        phoneCodeViaApp: isCodeViaApp,
      };
    } catch (err) {
      await client.disconnect();
      throw mapGramJsError(err);
    }
  }

  async verifyLoginCode(rawCode: string): Promise<TelegramStatusSnapshot> {
    this.getConfigOrThrow();
    const code = rawCode.replace(/\s+/g, '').trim();
    if (!/^\d{4,8}$/.test(code)) {
      throw new AppSecurityError(
        400,
        'INVALID_CODE',
        'Введіть числовий код підтвердження з Telegram.'
      );
    }

    const pending = this.pendingLogin;
    if (!pending || pending.expiresAt <= Date.now()) {
      if (pending) {
        await pending.client.disconnect();
        this.pendingLogin = null;
      }
      throw new AppSecurityError(
        400,
        'AUTH_EXPIRED',
        'Сесія входу застаріла. Запросіть код повторно.'
      );
    }

    try {
      await pending.client.signInWithCode({
        phoneNumber: pending.phoneNumber,
        phoneCodeHash: pending.phoneCodeHash,
        phoneCode: code,
      });

      this.pendingLogin = null;
      const account = await pending.client.getMe();
      const sessionString = pending.client.getSessionString();
      if (!sessionString) {
        throw new AppSecurityError(
          500,
          'SESSION_SAVE_FAILED',
          'Не вдалося зберегти сесію робочого Telegram.'
        );
      }

      await this.sessionStore.save(WORKSPACE_SESSION_KEY, sessionString, account);
      this.wireRealtime(pending.client);
      this.activeConnection = { client: pending.client, account };

      const snapshot: TelegramStatusSnapshot = {
        configured: true,
        status: 'authorized',
        account,
        canManageConnection: true,
      };
      this.broadcastEvent({ type: 'tg:status', snapshot });
      return snapshot;
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async cancelPendingLogin(): Promise<TelegramStatusSnapshot> {
    if (this.pendingLogin) {
      await this.pendingLogin.client.disconnect();
      this.pendingLogin = null;
    }
    return this.getStatus(true);
  }

  async logout(): Promise<TelegramStatusSnapshot> {
    if (this.pendingLogin) {
      await this.pendingLogin.client.disconnect();
      this.pendingLogin = null;
    }

    if (this.activeConnection) {
      await this.activeConnection.client.logOut();
      this.activeConnection = null;
    }
    await this.sessionStore.remove(WORKSPACE_SESSION_KEY);
    this.avatarCache.clear();

    const configured = Boolean(this.configResolver());
    const snapshot: TelegramStatusSnapshot = {
      configured,
      status: configured ? 'disconnected' : 'unconfigured',
      account: null,
      canManageConnection: true,
    };
    this.broadcastEvent({ type: 'tg:status', snapshot });
    return snapshot;
  }

  async getDialogs(limit = 100): Promise<TelegramDialogSummary[]> {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit) || 100));
    const conn = await this.requireAuthorizedConnection();
    try {
      return await conn.client.getDialogs(safeLimit);
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async getMessages(
    dialogId: string,
    limit = 50,
    offsetId?: number
  ): Promise<TelegramMessageItem[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 50));
    const conn = await this.requireAuthorizedConnection();
    try {
      return await conn.client.getMessages(dialogId, safeLimit, offsetId);
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async sendMessage(
    dialogId: string,
    rawText: string,
    replyToMsgId?: number
  ): Promise<TelegramMessageItem> {
    const text = stripControlAndDangerousChars(rawText).trim();
    if (!text) {
      throw new AppSecurityError(400, 'EMPTY_MESSAGE', 'Введіть текст повідомлення.');
    }
    if (text.length > 4096) {
      throw new AppSecurityError(
        400,
        'MESSAGE_TOO_LONG',
        'Повідомлення перевищує ліміт Telegram (4096 символів).'
      );
    }
    const conn = await this.requireAuthorizedConnection();
    try {
      const sent = await conn.client.sendMessage(dialogId, text, replyToMsgId);
      this.broadcastEvent({
        type: 'tg:message:created',
        dialogId,
        message: sent,
      });
      return sent;
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async editMessage(
    dialogId: string,
    messageId: number,
    rawText: string
  ): Promise<TelegramMessageItem> {
    const text = stripControlAndDangerousChars(rawText).trim();
    if (!text) {
      throw new AppSecurityError(400, 'EMPTY_MESSAGE', 'Текст повідомлення не може бути порожнім.');
    }
    if (text.length > 4096) {
      throw new AppSecurityError(
        400,
        'MESSAGE_TOO_LONG',
        'Повідомлення перевищує ліміт Telegram (4096 символів).'
      );
    }
    const conn = await this.requireAuthorizedConnection();
    try {
      const updated = await conn.client.editMessage(dialogId, messageId, text);
      this.broadcastEvent({
        type: 'tg:message:updated',
        dialogId,
        message: updated,
      });
      return updated;
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async deleteMessage(dialogId: string, messageId: number): Promise<void> {
    const conn = await this.requireAuthorizedConnection();
    try {
      await conn.client.deleteMessages(dialogId, [messageId]);
      this.broadcastEvent({
        type: 'tg:message:deleted',
        dialogId,
        messageIds: [messageId],
      });
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async markAsRead(dialogId: string): Promise<void> {
    const conn = await this.requireAuthorizedConnection();
    try {
      await conn.client.markAsRead(dialogId);
      this.broadcastEvent({
        type: 'tg:dialog:read',
        dialogId,
      });
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async getAvatar(dialogId: string): Promise<Buffer | null> {
    const cached = this.avatarCache.get(dialogId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.buffer;
    }
    const conn = await this.requireAuthorizedConnection();
    try {
      const buf = await conn.client.downloadProfilePhoto(dialogId);
      this.avatarCache.set(dialogId, {
        buffer: buf,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
      return buf;
    } catch {
      return null;
    }
  }

  async downloadMedia(
    dialogId: string,
    messageId: number
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string } | null> {
    const conn = await this.requireAuthorizedConnection();
    try {
      return await conn.client.downloadMessageMedia(dialogId, messageId);
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async shutdownAll(): Promise<void> {
    if (this.pendingLogin) {
      await this.pendingLogin.client.disconnect();
      this.pendingLogin = null;
    }
    if (this.activeConnection) {
      await this.activeConnection.client.disconnect();
      this.activeConnection = null;
    }
  }
}

export const sharedTelegramMtprotoService = new TelegramMtprotoService();

function requireChatsScreenAccess(
  authService: EmployeeAuthService,
  req: AuthenticatedRequest
): { employeeId: string; canManageConnection: boolean } {
  const session = req.authSession;
  if (!session) {
    throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
  }
  const classDef = authService.getClassDefinition(session.classId);
  if (!classDef.allowedScreens.includes('chats')) {
    throw new AppSecurityError(
      403,
      'FORBIDDEN',
      'Доступ до розділу «Чати» заборонено для вашого класу.'
    );
  }
  return {
    employeeId: session.employeeId,
    canManageConnection: session.classId === 'owner' || session.actorClassId === 'owner',
  };
}

function requireTelegramAdmin(authService: EmployeeAuthService, req: AuthenticatedRequest): void {
  const { canManageConnection } = requireChatsScreenAccess(authService, req);
  if (!canManageConnection) {
    throw new AppSecurityError(
      403,
      'FORBIDDEN',
      'Керувати підключенням робочого Telegram компанії може лише власник.'
    );
  }
}

function parseDialogIdParam(raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (!/^-?\d{1,24}$/.test(value)) {
    throw new AppSecurityError(
      400,
      'INVALID_DIALOG_ID',
      'Некоректний ідентифікатор чату Telegram.'
    );
  }
  return value;
}

function parseMessageIdParam(raw: unknown): number {
  const num = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(num) || num <= 0) {
    throw new AppSecurityError(
      400,
      'INVALID_MESSAGE_ID',
      'Некоректний ідентифікатор повідомлення.'
    );
  }
  return num;
}

export function createTelegramRouter(
  authService: EmployeeAuthService,
  telegramService: TelegramMtprotoService = sharedTelegramMtprotoService
): express.Router {
  const router = express.Router();

  router.get('/api/telegram/status', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { canManageConnection } = requireChatsScreenAccess(authService, req);
      const data = await telegramService.getStatus(canManageConnection);
      res.status(200).json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/telegram/auth/send-code', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      requireTelegramAdmin(authService, req);
      const body = validateStrictObject<{ phoneNumber: string }>(req.body, {
        phoneNumber: { type: 'string', required: true, minLength: 6, maxLength: 32, trim: true },
      });
      const data = await telegramService.sendLoginCode(body.phoneNumber);
      res.status(200).json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/telegram/auth/verify-code', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      requireTelegramAdmin(authService, req);
      const body = validateStrictObject<{ code: string }>(req.body, {
        code: { type: 'string', required: true, minLength: 4, maxLength: 16, trim: true },
      });
      const data = await telegramService.verifyLoginCode(body.code);
      res.status(200).json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/telegram/auth/cancel', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      requireTelegramAdmin(authService, req);
      validateStrictObject(req.body ?? {}, {});
      const data = await telegramService.cancelPendingLogin();
      res.status(200).json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/telegram/auth/logout', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      requireTelegramAdmin(authService, req);
      validateStrictObject(req.body ?? {}, {});
      const data = await telegramService.logout();
      res.status(200).json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/telegram/dialogs', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      requireChatsScreenAccess(authService, req);
      const limit = Number.parseInt(String(req.query.limit ?? '100'), 10);
      const data = await telegramService.getDialogs(limit);
      res.status(200).json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/api/telegram/dialogs/:dialogId/messages',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        requireChatsScreenAccess(authService, req);
        const dialogId = parseDialogIdParam(req.params.dialogId);
        const limit = Number.parseInt(String(req.query.limit ?? '50'), 10);
        const offsetIdRaw = req.query.offsetId
          ? Number.parseInt(String(req.query.offsetId), 10)
          : undefined;
        const data = await telegramService.getMessages(
          dialogId,
          limit,
          Number.isFinite(offsetIdRaw) ? offsetIdRaw : undefined
        );
        res.status(200).json({ ok: true, data });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/api/telegram/dialogs/:dialogId/messages',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        requireChatsScreenAccess(authService, req);
        const dialogId = parseDialogIdParam(req.params.dialogId);
        const body = validateStrictObject<{ text: string; replyToMsgId?: number }>(req.body, {
          text: { type: 'string', required: true, minLength: 1, maxLength: 4096, trim: true },
          replyToMsgId: { type: 'number', required: false, min: 1, integer: true },
        });
        const data = await telegramService.sendMessage(dialogId, body.text, body.replyToMsgId);
        res.status(201).json({ ok: true, data });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/api/telegram/dialogs/:dialogId/messages/:messageId',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        requireChatsScreenAccess(authService, req);
        const dialogId = parseDialogIdParam(req.params.dialogId);
        const messageId = parseMessageIdParam(req.params.messageId);
        const body = validateStrictObject<{ text: string }>(req.body, {
          text: { type: 'string', required: true, minLength: 1, maxLength: 4096, trim: true },
        });
        const data = await telegramService.editMessage(dialogId, messageId, body.text);
        res.status(200).json({ ok: true, data });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/api/telegram/dialogs/:dialogId/messages/:messageId',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        requireChatsScreenAccess(authService, req);
        const dialogId = parseDialogIdParam(req.params.dialogId);
        const messageId = parseMessageIdParam(req.params.messageId);
        await telegramService.deleteMessage(dialogId, messageId);
        res.status(200).json({ ok: true });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/api/telegram/dialogs/:dialogId/read',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        requireChatsScreenAccess(authService, req);
        const dialogId = parseDialogIdParam(req.params.dialogId);
        validateStrictObject(req.body ?? {}, {});
        await telegramService.markAsRead(dialogId);
        res.status(200).json({ ok: true });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/api/telegram/dialogs/:dialogId/avatar',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        requireChatsScreenAccess(authService, req);
        const dialogId = parseDialogIdParam(req.params.dialogId);
        const buffer = await telegramService.getAvatar(dialogId);
        if (!buffer) {
          res.status(204).end();
          return;
        }
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, max-age=600');
        res.status(200).send(buffer);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/api/telegram/dialogs/:dialogId/messages/:messageId/media',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        requireChatsScreenAccess(authService, req);
        const dialogId = parseDialogIdParam(req.params.dialogId);
        const messageId = parseMessageIdParam(req.params.messageId);
        const media = await telegramService.downloadMedia(dialogId, messageId);
        if (!media) {
          throw new AppSecurityError(404, 'MEDIA_NOT_FOUND', 'Медіафайл не знайдено.');
        }
        const safeName = media.fileName.replace(/[^\w.\-() ]+/g, '_').slice(0, 120) || 'file';
        const inline = SAFE_INLINE_MIMES.has(media.mimeType);
        res.setHeader('Content-Type', inline ? media.mimeType : 'application/octet-stream');
        res.setHeader(
          'Content-Disposition',
          `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.status(200).send(media.buffer);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

export function attachTelegramWebSocket(
  httpServer: http.Server,
  telegramService: TelegramMtprotoService = sharedTelegramMtprotoService
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 });

  httpServer.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    let pathname = '';
    try {
      const parsed = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      pathname = parsed.pathname;
    } catch {
      return;
    }

    if (pathname !== '/ws/telegram') return;

    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const allowedOrigins = getAllowedOrigins(req as unknown as express.Request);
    if (!origin || !allowedOrigins.has(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const session = readSessionFromRequest(req as unknown as express.Request);
    if (!session) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const canManageConnection =
        session.classId === 'owner' || session.actorClassId === 'owner';
      const entry = telegramService.registerSocket(ws, canManageConnection);

      ws.on('message', (raw) => {
        try {
          const parsed = JSON.parse(raw.toString('utf8')) as { type?: string };
          if (parsed?.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          }
        } catch {
          // Ignore invalid client frames
        }
      });

      ws.on('close', () => {
        telegramService.unregisterSocket(entry);
      });

      ws.on('error', () => {
        telegramService.unregisterSocket(entry);
      });
    });
  });

  return wss;
}
