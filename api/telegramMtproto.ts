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
  TelegramScopeId,
  TelegramScopeSummary,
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
  verifySignedSessionToken,
  type AuthenticatedRequest,
  type SessionTokenPayload,
} from '../security/index.ts';

const LEGACY_WORKSPACE_SESSION_KEY = 'company-workspace';
const MAX_MEDIA_BYTES = 25 * 1024 * 1024; // 25 MB cap
const PENDING_AUTH_TTL_MS = 10 * 60 * 1000; // 10 min

export const TELEGRAM_SCOPE_ORDER: TelegramScopeId[] = [
  'office',
  'center',
  'tairova',
  'privoz',
  'warehouse',
];

export const TELEGRAM_SCOPE_META: Record<
  TelegramScopeId,
  { id: TelegramScopeId; label: string; shortLabel: string }
> = {
  office: { id: 'office', label: 'Офіс · Власник', shortLabel: 'Офіс' },
  center: { id: 'center', label: 'Точка «Центр»', shortLabel: 'Центр' },
  tairova: { id: 'tairova', label: 'Точка «Таїрова»', shortLabel: 'Таїрова' },
  privoz: { id: 'privoz', label: 'Точка «Привоз»', shortLabel: 'Привоз' },
  warehouse: { id: 'warehouse', label: 'Головний склад', shortLabel: 'Склад' },
};

const VALID_SCOPE_SET = new Set<string>(TELEGRAM_SCOPE_ORDER);

export function isTelegramScopeId(value: unknown): value is TelegramScopeId {
  return typeof value === 'string' && VALID_SCOPE_SET.has(value);
}

function getSessionStoreKey(scopeId: TelegramScopeId): string {
  return `tg-scope:${scopeId}`;
}

function formatAccountShortName(account: TelegramAccountInfo | null | undefined): string | null {
  if (!account) return null;
  const full = [account.firstName, account.lastName].filter(Boolean).join(' ').trim();
  return full || account.username || null;
}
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

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function resolveTelegramConfig(env: NodeJS.ProcessEnv = process.env): TelegramConfig | null {
  const rawId = stripWrappingQuotes(env.TELEGRAM_API_ID ?? '');
  const rawHash = stripWrappingQuotes(env.TELEGRAM_API_HASH ?? '');
  const apiId = Number.parseInt(rawId, 10);
  if (!Number.isFinite(apiId) || apiId <= 0 || rawHash.length < 16) {
    return null;
  }
  const preconfiguredSessionString =
    stripWrappingQuotes(env.TELEGRAM_SESSION_STRING ?? '') || undefined;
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
  if (msg.includes('Not a valid string')) {
    return new AppSecurityError(
      400,
      'INVALID_TELEGRAM_SESSION',
      'Некоректний формат TELEGRAM_SESSION_STRING. Очистіть змінну або увійдіть за QR-кодом чи номером.'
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
  startQrLogin(callbacks: {
    onToken: (qrLoginUrl: string, expiresAtIso: string) => void;
    signal: AbortSignal;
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

  async startQrLogin(callbacks: {
    onToken: (qrLoginUrl: string, expiresAtIso: string) => void;
    signal: AbortSignal;
  }): Promise<void> {
    await this.connect();
    let wakeWaiter: (() => void) | null = null;
    const onRawUpdate = (update: unknown) => {
      if (update instanceof Api.UpdateLoginToken && wakeWaiter) {
        const fn = wakeWaiter;
        wakeWaiter = null;
        fn();
      }
    };
    this.client.addEventHandler(onRawUpdate);

    const waitForUpdateOrTimeout = (ms: number) =>
      new Promise<void>((resolve) => {
        if (callbacks.signal.aborted) {
          resolve();
          return;
        }
        const timer = setTimeout(() => {
          wakeWaiter = null;
          callbacks.signal.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        const onAbort = () => {
          clearTimeout(timer);
          wakeWaiter = null;
          resolve();
        };
        wakeWaiter = () => {
          clearTimeout(timer);
          callbacks.signal.removeEventListener('abort', onAbort);
          resolve();
        };
        callbacks.signal.addEventListener('abort', onAbort, { once: true });
      });

    while (!callbacks.signal.aborted) {
      const result = await this.client.invoke(
        new Api.auth.ExportLoginToken({
          apiId: Number(this.config.apiId),
          apiHash: this.config.apiHash,
          exceptIds: [],
        })
      );

      if (result instanceof Api.auth.LoginTokenSuccess) {
        return;
      }

      if (result instanceof Api.auth.LoginTokenMigrateTo) {
        await (
          this.client as unknown as { _switchDC: (dcId: number) => Promise<void> }
        )._switchDC(result.dcId);
        const migrated = await this.client.invoke(
          new Api.auth.ImportLoginToken({ token: result.token })
        );
        if (migrated instanceof Api.auth.LoginTokenSuccess) {
          return;
        }
        throw new Error('QR_MIGRATION_FAILED');
      }

      if (result instanceof Api.auth.LoginToken) {
        const tokenBase64Url = Buffer.from(result.token).toString('base64url');
        const qrLoginUrl = `tg://login?token=${tokenBase64Url}`;
        const expiresMs = result.expires * 1000;
        const expiresAtIso = new Date(expiresMs).toISOString();
        callbacks.onToken(qrLoginUrl, expiresAtIso);

        const waitMs = Math.max(5_000, Math.min(28_000, expiresMs - Date.now() - 2_000));
        await waitForUpdateOrTimeout(waitMs);
        continue;
      }

      throw new Error('QR_UNEXPECTED_RESULT');
    }

    throw new Error('QR_LOGIN_CANCELLED');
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

interface PendingQrLoginState {
  client: TelegramClientAdapter;
  controller: AbortController;
  qrLoginUrl: string;
  qrExpiresAtIso: string;
  expiresAt: number;
}

interface AuthorizedConnection {
  client: TelegramClientAdapter;
  account: TelegramAccountInfo;
}

interface ScopeRuntime {
  scopeId: TelegramScopeId;
  activeConnection: AuthorizedConnection | null;
  pendingLogin: PendingLoginState | null;
  pendingQrLogin: PendingQrLoginState | null;
  restorePromise: Promise<AuthorizedConnection | null> | null;
  avatarCache: Map<string, { buffer: Buffer | null; expiresAt: number }>;
}

interface RegisteredSocket {
  ws: WebSocket;
  scopeId: TelegramScopeId;
  canManageConnection: boolean;
  canSwitchScope: boolean;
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
  private readonly scopes = new Map<TelegramScopeId, ScopeRuntime>();
  private invalidPreconfiguredSession: string | null = null;
  private readonly connectedSockets = new Set<RegisteredSocket>();

  constructor(options: TelegramMtprotoServiceOptions = {}) {
    this.configResolver = options.configResolver ?? (() => resolveTelegramConfig());
    this.sessionStore =
      options.sessionStore ?? new TelegramSessionStore(options.sessionStoreOptions);
    this.clientFactory =
      options.clientFactory ??
      ((sessionString, config) => new RealGramJsAdapter(sessionString, config));
  }

  private getScopeRuntime(scopeId: TelegramScopeId): ScopeRuntime {
    let runtime = this.scopes.get(scopeId);
    if (!runtime) {
      runtime = {
        scopeId,
        activeConnection: null,
        pendingLogin: null,
        pendingQrLogin: null,
        restorePromise: null,
        avatarCache: new Map(),
      };
      this.scopes.set(scopeId, runtime);
    }
    return runtime;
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

  registerSocket(
    ws: WebSocket,
    scopeId: TelegramScopeId,
    canManageConnection: boolean,
    canSwitchScope = false
  ): RegisteredSocket {
    const entry: RegisteredSocket = { ws, scopeId, canManageConnection, canSwitchScope };
    this.connectedSockets.add(entry);
    return entry;
  }

  unregisterSocket(entry: RegisteredSocket): void {
    this.connectedSockets.delete(entry);
  }

  private async buildScopeSummaries(): Promise<TelegramScopeSummary[]> {
    const configured = Boolean(this.configResolver());
    const list: TelegramScopeSummary[] = [];
    for (const id of TELEGRAM_SCOPE_ORDER) {
      const meta = TELEGRAM_SCOPE_META[id];
      const runtime = this.scopes.get(id);
      if (!configured) {
        list.push({
          id,
          label: meta.label,
          shortLabel: meta.shortLabel,
          status: 'unconfigured',
          accountName: null,
        });
        continue;
      }
      if (runtime?.activeConnection) {
        list.push({
          id,
          label: meta.label,
          shortLabel: meta.shortLabel,
          status: 'authorized',
          accountName: formatAccountShortName(runtime.activeConnection.account),
        });
        continue;
      }
      if (runtime?.pendingQrLogin && runtime.pendingQrLogin.expiresAt > Date.now()) {
        list.push({
          id,
          label: meta.label,
          shortLabel: meta.shortLabel,
          status: 'awaiting_qr',
          accountName: null,
        });
        continue;
      }
      if (runtime?.pendingLogin && runtime.pendingLogin.expiresAt > Date.now()) {
        list.push({
          id,
          label: meta.label,
          shortLabel: meta.shortLabel,
          status: 'awaiting_code',
          accountName: null,
        });
        continue;
      }

      const persisted =
        (await this.sessionStore.load(getSessionStoreKey(id))) ??
        (id === 'office' ? await this.sessionStore.load(LEGACY_WORKSPACE_SESSION_KEY) : null);

      if (persisted?.sessionString) {
        list.push({
          id,
          label: meta.label,
          shortLabel: meta.shortLabel,
          status: 'authorized',
          accountName: formatAccountShortName(persisted.account),
        });
      } else {
        list.push({
          id,
          label: meta.label,
          shortLabel: meta.shortLabel,
          status: 'disconnected',
          accountName: null,
        });
      }
    }
    return list;
  }

  private broadcastEvent(scopeId: TelegramScopeId, event: TelegramServerEvent): void {
    if (this.connectedSockets.size === 0) return;
    const scopeMeta = TELEGRAM_SCOPE_META[scopeId];
    for (const entry of this.connectedSockets) {
      if (entry.scopeId !== scopeId) continue;
      if (entry.ws.readyState !== WebSocket.OPEN) continue;
      try {
        if (event.type === 'tg:status') {
          const isPendingAuth =
            event.snapshot.status === 'awaiting_code' || event.snapshot.status === 'awaiting_qr';
          const snapshot: TelegramStatusSnapshot =
            !entry.canManageConnection && isPendingAuth
              ? {
                  configured: event.snapshot.configured,
                  status: 'disconnected',
                  account: null,
                  canManageConnection: false,
                  scopeId,
                  scopeLabel: scopeMeta.label,
                  canSwitchScope: entry.canSwitchScope,
                }
              : !entry.canManageConnection
              ? {
                  configured: event.snapshot.configured,
                  status: event.snapshot.status,
                  account: event.snapshot.account,
                  canManageConnection: false,
                  scopeId,
                  scopeLabel: scopeMeta.label,
                  canSwitchScope: entry.canSwitchScope,
                }
              : {
                  ...event.snapshot,
                  canManageConnection: true,
                  scopeId,
                  scopeLabel: scopeMeta.label,
                  canSwitchScope: entry.canSwitchScope,
                  ...(entry.canSwitchScope ? {} : { availableScopes: undefined }),
                };
          entry.ws.send(
            JSON.stringify({
              type: 'tg:status',
              scopeId,
              snapshot,
            } satisfies TelegramServerEvent)
          );
        } else {
          entry.ws.send(JSON.stringify({ ...event, scopeId }));
        }
      } catch {
        // Ignore broken socket
      }
    }
  }

  private wireRealtime(scopeId: TelegramScopeId, client: TelegramClientAdapter): void {
    client.attachRealtimeHandlers({
      onNewMessage: (dialogId, message) => {
        this.broadcastEvent(scopeId, {
          type: 'tg:message:created',
          dialogId,
          message,
        });
      },
      onEditedMessage: (dialogId, message) => {
        this.broadcastEvent(scopeId, {
          type: 'tg:message:updated',
          dialogId,
          message,
        });
      },
      onDeletedMessages: (dialogId, messageIds) => {
        this.broadcastEvent(scopeId, {
          type: 'tg:message:deleted',
          dialogId,
          messageIds,
        });
      },
    });
  }

  private async ensureRestoredConnection(
    scopeId: TelegramScopeId
  ): Promise<AuthorizedConnection | null> {
    const runtime = this.getScopeRuntime(scopeId);
    if (runtime.activeConnection) return runtime.activeConnection;

    const cfg = this.configResolver();
    if (!cfg) return null;

    if (runtime.restorePromise) return runtime.restorePromise;

    const storeKey = getSessionStoreKey(scopeId);
    const task = (async (): Promise<AuthorizedConnection | null> => {
      const persisted = await this.sessionStore.load(storeKey);
      const legacyOffice =
        scopeId === 'office' && !persisted
          ? await this.sessionStore.load(LEGACY_WORKSPACE_SESSION_KEY)
          : null;

      const candidates: Array<{ value: string; source: 'persisted' | 'legacy' | 'env' }> = [];
      if (persisted?.sessionString) {
        candidates.push({ value: persisted.sessionString, source: 'persisted' });
      } else if (legacyOffice?.sessionString) {
        candidates.push({ value: legacyOffice.sessionString, source: 'legacy' });
      }
      if (
        scopeId === 'office' &&
        cfg.preconfiguredSessionString &&
        cfg.preconfiguredSessionString !== this.invalidPreconfiguredSession &&
        cfg.preconfiguredSessionString !== persisted?.sessionString &&
        cfg.preconfiguredSessionString !== legacyOffice?.sessionString
      ) {
        candidates.push({ value: cfg.preconfiguredSessionString, source: 'env' });
      }
      if (candidates.length === 0) return null;

      for (const candidate of candidates) {
        let client: TelegramClientAdapter | null = null;
        try {
          client = this.clientFactory(candidate.value, cfg);
          await client.connect();
          const authorized = await client.checkAuthorization();
          if (!authorized) {
            await client.disconnect();
            if (candidate.source === 'persisted') {
              await this.sessionStore.remove(storeKey);
            } else if (candidate.source === 'legacy') {
              await this.sessionStore.remove(LEGACY_WORKSPACE_SESSION_KEY);
            }
            continue;
          }
          const account = await client.getMe();
          this.wireRealtime(scopeId, client);
          const conn: AuthorizedConnection = { client, account };
          runtime.activeConnection = conn;
          await this.sessionStore.save(
            storeKey,
            client.getSessionString() || candidate.value,
            account
          );
          return conn;
        } catch (err) {
          console.warn(formatRedactedServerLog(`telegram-restore-session:${scopeId}`, err));
          if (client) {
            await client.disconnect();
          }
          if (candidate.source === 'persisted') {
            await this.sessionStore.remove(storeKey);
          } else if (candidate.source === 'legacy') {
            await this.sessionStore.remove(LEGACY_WORKSPACE_SESSION_KEY);
          } else {
            this.invalidPreconfiguredSession = candidate.value;
          }
        }
      }
      return null;
    })();

    runtime.restorePromise = task;
    try {
      return await task;
    } finally {
      runtime.restorePromise = null;
    }
  }

  private async requireAuthorizedConnection(
    scopeId: TelegramScopeId
  ): Promise<AuthorizedConnection> {
    this.getConfigOrThrow();
    const conn = await this.ensureRestoredConnection(scopeId);
    if (!conn) {
      throw new AppSecurityError(
        401,
        'TELEGRAM_NOT_AUTHORIZED',
        `Telegram для локації «${TELEGRAM_SCOPE_META[scopeId].label}» ще не підключено.`
      );
    }
    return conn;
  }

  private async clearPendingLogins(scopeId: TelegramScopeId): Promise<void> {
    const runtime = this.getScopeRuntime(scopeId);
    if (runtime.pendingLogin) {
      const p = runtime.pendingLogin;
      runtime.pendingLogin = null;
      await p.client.disconnect();
    }
    if (runtime.pendingQrLogin) {
      const q = runtime.pendingQrLogin;
      runtime.pendingQrLogin = null;
      q.controller.abort();
      await q.client.disconnect();
    }
  }

  private async finalizeAuthorizedClient(
    scopeId: TelegramScopeId,
    client: TelegramClientAdapter,
    canSwitchScope = false
  ): Promise<TelegramStatusSnapshot> {
    const runtime = this.getScopeRuntime(scopeId);
    const account = await client.getMe();
    const sessionString = client.getSessionString();
    if (!sessionString) {
      throw new AppSecurityError(
        500,
        'SESSION_SAVE_FAILED',
        'Не вдалося зберегти сесію Telegram.'
      );
    }

    await this.sessionStore.save(getSessionStoreKey(scopeId), sessionString, account);
    this.wireRealtime(scopeId, client);
    runtime.activeConnection = { client, account };

    const availableScopes = canSwitchScope ? await this.buildScopeSummaries() : undefined;
    const snapshot: TelegramStatusSnapshot = {
      configured: true,
      status: 'authorized',
      account,
      canManageConnection: true,
      scopeId,
      scopeLabel: TELEGRAM_SCOPE_META[scopeId].label,
      canSwitchScope,
      ...(availableScopes ? { availableScopes } : {}),
    };
    this.broadcastEvent(scopeId, { type: 'tg:status', snapshot });
    return snapshot;
  }

  async getStatus(
    canManageConnection: boolean,
    scopeId: TelegramScopeId = 'office',
    canSwitchScope = false
  ): Promise<TelegramStatusSnapshot> {
    const scopeMeta = TELEGRAM_SCOPE_META[scopeId];
    const cfg = this.configResolver();
    if (!cfg) {
      return {
        configured: false,
        status: 'unconfigured',
        account: null,
        canManageConnection,
        scopeId,
        scopeLabel: scopeMeta.label,
        canSwitchScope,
        ...(canSwitchScope ? { availableScopes: await this.buildScopeSummaries() } : {}),
      };
    }

    const runtime = this.getScopeRuntime(scopeId);
    const conn = await this.ensureRestoredConnection(scopeId);
    const availableScopes = canSwitchScope ? await this.buildScopeSummaries() : undefined;

    if (conn) {
      return {
        configured: true,
        status: 'authorized',
        account: conn.account,
        canManageConnection,
        scopeId,
        scopeLabel: scopeMeta.label,
        canSwitchScope,
        ...(availableScopes ? { availableScopes } : {}),
      };
    }

    if (runtime.pendingQrLogin) {
      if (runtime.pendingQrLogin.expiresAt > Date.now()) {
        if (canManageConnection) {
          return {
            configured: true,
            status: 'awaiting_qr',
            account: null,
            canManageConnection: true,
            scopeId,
            scopeLabel: scopeMeta.label,
            canSwitchScope,
            ...(availableScopes ? { availableScopes } : {}),
            qrLoginUrl: runtime.pendingQrLogin.qrLoginUrl,
            qrExpiresAtIso: runtime.pendingQrLogin.qrExpiresAtIso,
          };
        }
      } else {
        await this.clearPendingLogins(scopeId);
      }
    }

    if (runtime.pendingLogin && runtime.pendingLogin.expiresAt > Date.now() && canManageConnection) {
      return {
        configured: true,
        status: 'awaiting_code',
        account: null,
        canManageConnection,
        scopeId,
        scopeLabel: scopeMeta.label,
        canSwitchScope,
        ...(availableScopes ? { availableScopes } : {}),
        phoneMask: maskPhoneNumber(runtime.pendingLogin.phoneNumber),
        phoneCodeViaApp: runtime.pendingLogin.phoneCodeViaApp,
      };
    }
    if (runtime.pendingLogin && runtime.pendingLogin.expiresAt <= Date.now()) {
      await runtime.pendingLogin.client.disconnect();
      runtime.pendingLogin = null;
    }

    return {
      configured: true,
      status: 'disconnected',
      account: null,
      canManageConnection,
      scopeId,
      scopeLabel: scopeMeta.label,
      canSwitchScope,
      ...(availableScopes ? { availableScopes } : {}),
    };
  }

  async sendLoginCode(
    rawPhone: string,
    scopeId: TelegramScopeId = 'office',
    canSwitchScope = false
  ): Promise<TelegramStatusSnapshot> {
    const cfg = this.getConfigOrThrow();
    const phoneNumber = normalizePhoneNumber(rawPhone);
    const runtime = this.getScopeRuntime(scopeId);

    await this.clearPendingLogins(scopeId);

    const client = this.clientFactory('', cfg);
    try {
      const { phoneCodeHash, isCodeViaApp } = await client.sendCode(phoneNumber);
      runtime.pendingLogin = {
        client,
        phoneNumber,
        phoneCodeHash,
        phoneCodeViaApp: isCodeViaApp,
        expiresAt: Date.now() + PENDING_AUTH_TTL_MS,
      };
      const availableScopes = canSwitchScope ? await this.buildScopeSummaries() : undefined;
      return {
        configured: true,
        status: 'awaiting_code',
        account: null,
        canManageConnection: true,
        scopeId,
        scopeLabel: TELEGRAM_SCOPE_META[scopeId].label,
        canSwitchScope,
        ...(availableScopes ? { availableScopes } : {}),
        phoneMask: maskPhoneNumber(phoneNumber),
        phoneCodeViaApp: isCodeViaApp,
      };
    } catch (err) {
      await client.disconnect();
      throw mapGramJsError(err);
    }
  }

  async verifyLoginCode(
    rawCode: string,
    scopeId: TelegramScopeId = 'office',
    canSwitchScope = false
  ): Promise<TelegramStatusSnapshot> {
    this.getConfigOrThrow();
    const code = rawCode.replace(/\s+/g, '').trim();
    if (!/^\d{4,8}$/.test(code)) {
      throw new AppSecurityError(
        400,
        'INVALID_CODE',
        'Введіть числовий код підтвердження з Telegram.'
      );
    }

    const runtime = this.getScopeRuntime(scopeId);
    const pending = runtime.pendingLogin;
    if (!pending || pending.expiresAt <= Date.now()) {
      if (pending) {
        await pending.client.disconnect();
        runtime.pendingLogin = null;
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

      runtime.pendingLogin = null;
      return await this.finalizeAuthorizedClient(scopeId, pending.client, canSwitchScope);
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async startQrLogin(
    scopeId: TelegramScopeId = 'office',
    canSwitchScope = false
  ): Promise<TelegramStatusSnapshot> {
    const cfg = this.getConfigOrThrow();
    const runtime = this.getScopeRuntime(scopeId);
    await this.clearPendingLogins(scopeId);

    const client = this.clientFactory('', cfg);
    const controller = new AbortController();
    const pendingState: PendingQrLoginState = {
      client,
      controller,
      qrLoginUrl: '',
      qrExpiresAtIso: '',
      expiresAt: Date.now() + 3 * 60 * 1000,
    };
    runtime.pendingQrLogin = pendingState;

    const timeoutHandle = setTimeout(() => {
      if (runtime.pendingQrLogin === pendingState) {
        void this.cancelPendingLogin(scopeId, canSwitchScope);
      }
    }, 3 * 60 * 1000);
    timeoutHandle.unref?.();

    let firstTokenResolved = false;
    let resolveFirstToken!: (snapshot: TelegramStatusSnapshot) => void;
    let rejectFirstToken!: (err: unknown) => void;
    const firstTokenPromise = new Promise<TelegramStatusSnapshot>((resolve, reject) => {
      resolveFirstToken = resolve;
      rejectFirstToken = reject;
    });

    const loginTask = client
      .startQrLogin({
        signal: controller.signal,
        onToken: (qrLoginUrl, qrExpiresAtIso) => {
          if (runtime.pendingQrLogin !== pendingState || controller.signal.aborted) return;
          pendingState.qrLoginUrl = qrLoginUrl;
          pendingState.qrExpiresAtIso = qrExpiresAtIso;
          void (async () => {
            const availableScopes = canSwitchScope ? await this.buildScopeSummaries() : undefined;
            const snapshot: TelegramStatusSnapshot = {
              configured: true,
              status: 'awaiting_qr',
              account: null,
              canManageConnection: true,
              scopeId,
              scopeLabel: TELEGRAM_SCOPE_META[scopeId].label,
              canSwitchScope,
              ...(availableScopes ? { availableScopes } : {}),
              qrLoginUrl,
              qrExpiresAtIso,
            };
            if (!firstTokenResolved) {
              firstTokenResolved = true;
              resolveFirstToken(snapshot);
            } else {
              this.broadcastEvent(scopeId, { type: 'tg:status', snapshot });
            }
          })();
        },
      })
      .then(async () => {
        clearTimeout(timeoutHandle);
        if (runtime.pendingQrLogin !== pendingState || controller.signal.aborted) {
          await client.disconnect();
          return;
        }
        runtime.pendingQrLogin = null;
        const snapshot = await this.finalizeAuthorizedClient(scopeId, client, canSwitchScope);
        if (!firstTokenResolved) {
          firstTokenResolved = true;
          resolveFirstToken(snapshot);
        }
      })
      .catch(async (err) => {
        clearTimeout(timeoutHandle);
        const wasCurrent = runtime.pendingQrLogin === pendingState;
        if (wasCurrent) {
          runtime.pendingQrLogin = null;
        }
        await client.disconnect();
        if (controller.signal.aborted) {
          if (!firstTokenResolved) {
            firstTokenResolved = true;
            rejectFirstToken(
              new AppSecurityError(400, 'QR_LOGIN_CANCELLED', 'Вхід за QR-кодом скасовано.')
            );
          }
          return;
        }
        const mapped = mapGramJsError(err);
        if (!firstTokenResolved) {
          firstTokenResolved = true;
          rejectFirstToken(mapped);
        } else if (wasCurrent) {
          this.broadcastEvent(scopeId, {
            type: 'tg:status',
            snapshot: {
              configured: true,
              status: 'disconnected',
              account: null,
              canManageConnection: true,
              scopeId,
              scopeLabel: TELEGRAM_SCOPE_META[scopeId].label,
              canSwitchScope,
              authError: mapped.message,
            },
          });
        }
      });

    void loginTask;
    return await firstTokenPromise;
  }

  async cancelPendingLogin(
    scopeId: TelegramScopeId = 'office',
    canSwitchScope = false
  ): Promise<TelegramStatusSnapshot> {
    await this.clearPendingLogins(scopeId);
    const snapshot = await this.getStatus(true, scopeId, canSwitchScope);
    this.broadcastEvent(scopeId, { type: 'tg:status', snapshot });
    return snapshot;
  }

  async logout(
    scopeId: TelegramScopeId = 'office',
    canSwitchScope = false
  ): Promise<TelegramStatusSnapshot> {
    const runtime = this.getScopeRuntime(scopeId);
    await this.clearPendingLogins(scopeId);

    if (runtime.activeConnection) {
      await runtime.activeConnection.client.logOut();
      runtime.activeConnection = null;
    }
    await this.sessionStore.remove(getSessionStoreKey(scopeId));
    if (scopeId === 'office') {
      await this.sessionStore.remove(LEGACY_WORKSPACE_SESSION_KEY);
    }
    runtime.avatarCache.clear();

    const configured = Boolean(this.configResolver());
    const availableScopes = canSwitchScope ? await this.buildScopeSummaries() : undefined;
    const snapshot: TelegramStatusSnapshot = {
      configured,
      status: configured ? 'disconnected' : 'unconfigured',
      account: null,
      canManageConnection: true,
      scopeId,
      scopeLabel: TELEGRAM_SCOPE_META[scopeId].label,
      canSwitchScope,
      ...(availableScopes ? { availableScopes } : {}),
    };
    this.broadcastEvent(scopeId, { type: 'tg:status', snapshot });
    return snapshot;
  }

  async getDialogs(
    limit = 100,
    scopeId: TelegramScopeId = 'office'
  ): Promise<TelegramDialogSummary[]> {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit) || 100));
    const conn = await this.requireAuthorizedConnection(scopeId);
    try {
      return await conn.client.getDialogs(safeLimit);
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async getMessages(
    dialogId: string,
    limit = 50,
    offsetId?: number,
    scopeId: TelegramScopeId = 'office'
  ): Promise<TelegramMessageItem[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 50));
    const conn = await this.requireAuthorizedConnection(scopeId);
    try {
      return await conn.client.getMessages(dialogId, safeLimit, offsetId);
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async sendMessage(
    dialogId: string,
    rawText: string,
    replyToMsgId?: number,
    scopeId: TelegramScopeId = 'office'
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
    const conn = await this.requireAuthorizedConnection(scopeId);
    try {
      const sent = await conn.client.sendMessage(dialogId, text, replyToMsgId);
      this.broadcastEvent(scopeId, {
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
    rawText: string,
    scopeId: TelegramScopeId = 'office'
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
    const conn = await this.requireAuthorizedConnection(scopeId);
    try {
      const updated = await conn.client.editMessage(dialogId, messageId, text);
      this.broadcastEvent(scopeId, {
        type: 'tg:message:updated',
        dialogId,
        message: updated,
      });
      return updated;
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async deleteMessage(
    dialogId: string,
    messageId: number,
    scopeId: TelegramScopeId = 'office'
  ): Promise<void> {
    const conn = await this.requireAuthorizedConnection(scopeId);
    try {
      await conn.client.deleteMessages(dialogId, [messageId]);
      this.broadcastEvent(scopeId, {
        type: 'tg:message:deleted',
        dialogId,
        messageIds: [messageId],
      });
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async markAsRead(dialogId: string, scopeId: TelegramScopeId = 'office'): Promise<void> {
    const conn = await this.requireAuthorizedConnection(scopeId);
    try {
      await conn.client.markAsRead(dialogId);
      this.broadcastEvent(scopeId, {
        type: 'tg:dialog:read',
        dialogId,
      });
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async getAvatar(dialogId: string, scopeId: TelegramScopeId = 'office'): Promise<Buffer | null> {
    const runtime = this.getScopeRuntime(scopeId);
    const cached = runtime.avatarCache.get(dialogId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.buffer;
    }
    const conn = await this.requireAuthorizedConnection(scopeId);
    try {
      const buf = await conn.client.downloadProfilePhoto(dialogId);
      runtime.avatarCache.set(dialogId, {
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
    messageId: number,
    scopeId: TelegramScopeId = 'office'
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string } | null> {
    const conn = await this.requireAuthorizedConnection(scopeId);
    try {
      return await conn.client.downloadMessageMedia(dialogId, messageId);
    } catch (err) {
      throw mapGramJsError(err);
    }
  }

  async shutdownAll(): Promise<void> {
    for (const scopeId of TELEGRAM_SCOPE_ORDER) {
      await this.clearPendingLogins(scopeId);
      const runtime = this.scopes.get(scopeId);
      if (runtime?.activeConnection) {
        await runtime.activeConnection.client.disconnect();
        runtime.activeConnection = null;
      }
    }
  }
}

export const sharedTelegramMtprotoService = new TelegramMtprotoService();

export interface AuthorizedTelegramContext {
  employeeId: string;
  scopeId: TelegramScopeId;
  canManageConnection: boolean;
  canSwitchScope: boolean;
}

export function resolveOwnTelegramScopeForEmployee(
  authService: EmployeeAuthService,
  session: Pick<SessionTokenPayload, 'employeeId' | 'classId'>
): TelegramScopeId {
  const employee = authService.getEmployeeById(session.employeeId);
  if (employee?.assignedOutlet === 'Точка «Центр»') return 'center';
  if (employee?.assignedOutlet === 'Точка «Таїрова»') return 'tairova';
  if (employee?.assignedOutlet === 'Точка «Привоз»') return 'privoz';
  if (session.classId === 'warehouse_keeper') return 'warehouse';
  return 'office';
}

export function resolveAuthorizedTelegramContext(
  authService: EmployeeAuthService,
  session: SessionTokenPayload | undefined,
  requestedScopeRaw?: unknown
): AuthorizedTelegramContext {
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

  const ownScope = resolveOwnTelegramScopeForEmployee(authService, session);
  const isOwner = session.classId === 'owner';

  let requestedScope: TelegramScopeId | undefined;
  if (requestedScopeRaw !== undefined && requestedScopeRaw !== null && String(requestedScopeRaw).trim() !== '') {
    const clean = String(requestedScopeRaw).trim();
    if (!isTelegramScopeId(clean)) {
      throw new AppSecurityError(
        400,
        'INVALID_TELEGRAM_SCOPE',
        'Некоректна локація для підключення Telegram.'
      );
    }
    requestedScope = clean;
  }

  if (isOwner) {
    return {
      employeeId: session.employeeId,
      scopeId: requestedScope ?? 'office',
      canManageConnection: true,
      canSwitchScope: true,
    };
  }

  if (requestedScope && requestedScope !== ownScope) {
    throw new AppSecurityError(
      403,
      'FORBIDDEN',
      `Ви можете працювати лише з Telegram своєї локації (${TELEGRAM_SCOPE_META[ownScope].label}).`
    );
  }

  const canSelfReconnect =
    session.classId === 'cashier' || session.classId === 'warehouse_keeper';

  return {
    employeeId: session.employeeId,
    scopeId: ownScope,
    canManageConnection: canSelfReconnect,
    canSwitchScope: false,
  };
}

function readRequestedScopeFromRequest(req: AuthenticatedRequest): unknown {
  if (typeof req.query.scope === 'string' && req.query.scope.trim() !== '') {
    return req.query.scope;
  }
  if (
    req.body &&
    typeof req.body === 'object' &&
    !Array.isArray(req.body) &&
    typeof (req.body as Record<string, unknown>).scope === 'string'
  ) {
    return (req.body as Record<string, unknown>).scope;
  }
  return undefined;
}

function requireTelegramScopeManager(
  authService: EmployeeAuthService,
  req: AuthenticatedRequest
): AuthorizedTelegramContext {
  const ctx = resolveAuthorizedTelegramContext(
    authService,
    req.authSession,
    readRequestedScopeFromRequest(req)
  );
  if (!ctx.canManageConnection) {
    throw new AppSecurityError(
      403,
      'FORBIDDEN',
      'Керувати підключенням Telegram для цієї локації може лише власник або відповідальна точка.'
    );
  }
  return ctx;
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
      const ctx = resolveAuthorizedTelegramContext(
        authService,
        req.authSession,
        req.query.scope
      );
      const data = await telegramService.getStatus(
        ctx.canManageConnection,
        ctx.scopeId,
        ctx.canSwitchScope
      );
      res.status(200).json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/telegram/auth/send-code', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const ctx = requireTelegramScopeManager(authService, req);
      const body = validateStrictObject<{ phoneNumber: string; scope?: string }>(req.body, {
        phoneNumber: { type: 'string', required: true, minLength: 6, maxLength: 32, trim: true },
        scope: { type: 'string', required: false, minLength: 2, maxLength: 20, trim: true },
      });
      const data = await telegramService.sendLoginCode(
        body.phoneNumber,
        ctx.scopeId,
        ctx.canSwitchScope
      );
      res.status(200).json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/telegram/auth/verify-code', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const ctx = requireTelegramScopeManager(authService, req);
      const body = validateStrictObject<{ code: string; scope?: string }>(req.body, {
        code: { type: 'string', required: true, minLength: 4, maxLength: 16, trim: true },
        scope: { type: 'string', required: false, minLength: 2, maxLength: 20, trim: true },
      });
      const data = await telegramService.verifyLoginCode(
        body.code,
        ctx.scopeId,
        ctx.canSwitchScope
      );
      res.status(200).json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/telegram/auth/qr/start', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const ctx = requireTelegramScopeManager(authService, req);
      validateStrictObject<{ scope?: string }>(req.body ?? {}, {
        scope: { type: 'string', required: false, minLength: 2, maxLength: 20, trim: true },
      });
      const data = await telegramService.startQrLogin(ctx.scopeId, ctx.canSwitchScope);
      res.status(200).json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/telegram/auth/cancel', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const ctx = requireTelegramScopeManager(authService, req);
      validateStrictObject<{ scope?: string }>(req.body ?? {}, {
        scope: { type: 'string', required: false, minLength: 2, maxLength: 20, trim: true },
      });
      const data = await telegramService.cancelPendingLogin(ctx.scopeId, ctx.canSwitchScope);
      res.status(200).json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/telegram/auth/logout', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const ctx = requireTelegramScopeManager(authService, req);
      validateStrictObject<{ scope?: string }>(req.body ?? {}, {
        scope: { type: 'string', required: false, minLength: 2, maxLength: 20, trim: true },
      });
      const data = await telegramService.logout(ctx.scopeId, ctx.canSwitchScope);
      res.status(200).json({ ok: true, data });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/telegram/dialogs', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const ctx = resolveAuthorizedTelegramContext(
        authService,
        req.authSession,
        req.query.scope
      );
      const limit = Number.parseInt(String(req.query.limit ?? '100'), 10);
      const data = await telegramService.getDialogs(limit, ctx.scopeId);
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
        const ctx = resolveAuthorizedTelegramContext(
          authService,
          req.authSession,
          req.query.scope
        );
        const dialogId = parseDialogIdParam(req.params.dialogId);
        const limit = Number.parseInt(String(req.query.limit ?? '50'), 10);
        const offsetIdRaw = req.query.offsetId
          ? Number.parseInt(String(req.query.offsetId), 10)
          : undefined;
        const data = await telegramService.getMessages(
          dialogId,
          limit,
          Number.isFinite(offsetIdRaw) ? offsetIdRaw : undefined,
          ctx.scopeId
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
        const ctx = resolveAuthorizedTelegramContext(
          authService,
          req.authSession,
          readRequestedScopeFromRequest(req)
        );
        const dialogId = parseDialogIdParam(req.params.dialogId);
        const body = validateStrictObject<{ text: string; replyToMsgId?: number; scope?: string }>(
          req.body,
          {
            text: { type: 'string', required: true, minLength: 1, maxLength: 4096, trim: true },
            replyToMsgId: { type: 'number', required: false, min: 1, integer: true },
            scope: { type: 'string', required: false, minLength: 2, maxLength: 20, trim: true },
          }
        );
        const data = await telegramService.sendMessage(
          dialogId,
          body.text,
          body.replyToMsgId,
          ctx.scopeId
        );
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
        const ctx = resolveAuthorizedTelegramContext(
          authService,
          req.authSession,
          readRequestedScopeFromRequest(req)
        );
        const dialogId = parseDialogIdParam(req.params.dialogId);
        const messageId = parseMessageIdParam(req.params.messageId);
        const body = validateStrictObject<{ text: string; scope?: string }>(req.body, {
          text: { type: 'string', required: true, minLength: 1, maxLength: 4096, trim: true },
          scope: { type: 'string', required: false, minLength: 2, maxLength: 20, trim: true },
        });
        const data = await telegramService.editMessage(
          dialogId,
          messageId,
          body.text,
          ctx.scopeId
        );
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
        const ctx = resolveAuthorizedTelegramContext(
          authService,
          req.authSession,
          readRequestedScopeFromRequest(req)
        );
        const dialogId = parseDialogIdParam(req.params.dialogId);
        const messageId = parseMessageIdParam(req.params.messageId);
        await telegramService.deleteMessage(dialogId, messageId, ctx.scopeId);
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
        const ctx = resolveAuthorizedTelegramContext(
          authService,
          req.authSession,
          readRequestedScopeFromRequest(req)
        );
        const dialogId = parseDialogIdParam(req.params.dialogId);
        validateStrictObject<{ scope?: string }>(req.body ?? {}, {
          scope: { type: 'string', required: false, minLength: 2, maxLength: 20, trim: true },
        });
        await telegramService.markAsRead(dialogId, ctx.scopeId);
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
        const ctx = resolveAuthorizedTelegramContext(
          authService,
          req.authSession,
          req.query.scope
        );
        const dialogId = parseDialogIdParam(req.params.dialogId);
        const buffer = await telegramService.getAvatar(dialogId, ctx.scopeId);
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
        const ctx = resolveAuthorizedTelegramContext(
          authService,
          req.authSession,
          req.query.scope
        );
        const dialogId = parseDialogIdParam(req.params.dialogId);
        const messageId = parseMessageIdParam(req.params.messageId);
        const media = await telegramService.downloadMedia(dialogId, messageId, ctx.scopeId);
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
  telegramService: TelegramMtprotoService = sharedTelegramMtprotoService,
  authService: EmployeeAuthService = new EmployeeAuthService()
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 });

  httpServer.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    let pathname = '';
    let requestedScope: string | null = null;
    let queryAuthToken: string | null = null;
    try {
      const parsed = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      pathname = parsed.pathname;
      requestedScope = parsed.searchParams.get('scope');
      queryAuthToken = parsed.searchParams.get('authToken');
    } catch {
      return;
    }

    if (pathname !== '/ws/telegram') return;

    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.toLowerCase() : '';
    const allowedOrigins = getAllowedOrigins(req as unknown as express.Request);
    if (!origin || !allowedOrigins.has(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const session =
      readSessionFromRequest(req as unknown as express.Request) ??
      (queryAuthToken ? verifySignedSessionToken(queryAuthToken) : null);
    if (!session) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    let ctx: AuthorizedTelegramContext;
    try {
      ctx = resolveAuthorizedTelegramContext(authService, session, requestedScope ?? undefined);
    } catch {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const entry = telegramService.registerSocket(
        ws,
        ctx.scopeId,
        ctx.canManageConnection,
        ctx.canSwitchScope
      );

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
