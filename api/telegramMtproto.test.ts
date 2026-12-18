import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { createApiApp } from './index.ts';
import {
  attachTelegramWebSocket,
  resolveTelegramConfig,
  TelegramMtprotoService,
  type TelegramClientAdapter,
  type TelegramConfig,
} from './telegramMtproto.ts';
import {
  decryptSessionString,
  deriveSessionEncryptionKey,
  encryptSessionString,
  TelegramSessionStore,
} from './telegramSessionStore.ts';
import {
  clearRevokedSessionsForTest,
  EmployeeAuthService,
  LoginRateLimiter,
} from '../security/index.ts';
import type {
  TelegramAccountInfo,
  TelegramDialogSummary,
  TelegramMessageItem,
  TelegramServerEvent,
} from '../src/types/telegram.ts';

class FakeGramJsAdapter implements TelegramClientAdapter {
  private sessionString: string;
  private authorized: boolean;
  private nextMsgId = 500;
  private callbacks: {
    onNewMessage: (dialogId: string, message: TelegramMessageItem) => void;
    onEditedMessage: (dialogId: string, message: TelegramMessageItem) => void;
    onDeletedMessages: (dialogId: string | null, messageIds: number[]) => void;
  } | null = null;

  readonly dialogs: TelegramDialogSummary[] = [
    {
      id: '1001',
      title: 'Постачальник Кегів',
      kind: 'user',
      username: '@keg_supply',
      phone: '+380971234567',
      unreadCount: 2,
      pinned: true,
      archived: false,
      muted: false,
      lastMessage: 'Відвантажили 20 кег',
      lastMessageId: 401,
      lastMessageDateIso: '2026-06-01T09:15:00.000Z',
      lastMessageOut: false,
      participantsCount: null,
      online: true,
      verified: false,
      avatarColor: '#004B9B',
      hasPhoto: false,
    },
    {
      id: '-100555666',
      title: 'Команда Пивна Кают Компанія',
      kind: 'group',
      username: '',
      phone: '',
      unreadCount: 0,
      pinned: false,
      archived: false,
      muted: false,
      lastMessage: 'Зміна відкрита',
      lastMessageId: 402,
      lastMessageDateIso: '2026-06-01T08:30:00.000Z',
      lastMessageOut: true,
      participantsCount: 8,
      online: false,
      verified: false,
      avatarColor: '#3F9B5B',
      hasPhoto: false,
    },
  ];

  readonly messagesByDialog = new Map<string, TelegramMessageItem[]>([
    [
      '1001',
      [
        {
          id: 401,
          dialogId: '1001',
          text: 'Відвантажили 20 кег',
          dateIso: '2026-06-01T09:15:00.000Z',
          out: false,
          senderId: '1001',
          senderName: 'Постачальник Кегів',
          edited: false,
          replyToMsgId: null,
          mediaKind: 'document',
          mediaFileName: 'nakladna.html',
          mediaMimeType: 'text/html',
          mediaSizeBytes: 120,
          read: false,
        },
      ],
    ],
  ]);

  constructor(sessionString: string) {
    this.sessionString = sessionString;
    this.authorized = sessionString === 'VALID_MTPROTO_SESSION_STRING_V1';
  }

  async connect(): Promise<void> {}
  async disconnect(): Promise<void> {}
  async checkAuthorization(): Promise<boolean> {
    return this.authorized;
  }
  getSessionString(): string {
    return this.sessionString;
  }

  async sendCode(): Promise<{ phoneCodeHash: string; isCodeViaApp: boolean }> {
    return { phoneCodeHash: 'hash-12345', isCodeViaApp: true };
  }

  async signInWithCode(input: {
    phoneNumber: string;
    phoneCodeHash: string;
    phoneCode: string;
  }): Promise<void> {
    if (input.phoneCode === '22222') {
      throw Object.assign(new Error('SESSION_PASSWORD_NEEDED'), {
        errorMessage: 'SESSION_PASSWORD_NEEDED',
      });
    }
    if (input.phoneCode !== '12345') {
      throw Object.assign(new Error('PHONE_CODE_INVALID'), { errorMessage: 'PHONE_CODE_INVALID' });
    }
    this.authorized = true;
    this.sessionString = 'VALID_MTPROTO_SESSION_STRING_V1';
  }

  private qrResolver: (() => void) | null = null;

  async startQrLogin(callbacks: {
    onToken: (qrLoginUrl: string, expiresAtIso: string) => void;
    signal: AbortSignal;
  }): Promise<void> {
    const expiresIso = new Date(Date.now() + 30_000).toISOString();
    callbacks.onToken('tg://login?token=FAKE_QR_TOKEN_BASE64URL', expiresIso);
    await new Promise<void>((resolve, reject) => {
      if (callbacks.signal.aborted) {
        reject(new Error('QR_LOGIN_CANCELLED'));
        return;
      }
      const onAbort = () => {
        this.qrResolver = null;
        reject(new Error('QR_LOGIN_CANCELLED'));
      };
      callbacks.signal.addEventListener('abort', onAbort, { once: true });
      this.qrResolver = () => {
        callbacks.signal.removeEventListener('abort', onAbort);
        this.authorized = true;
        this.sessionString = 'VALID_MTPROTO_SESSION_STRING_V1';
        resolve();
      };
    });
  }

  completeQrScan(): void {
    const fn = this.qrResolver;
    this.qrResolver = null;
    fn?.();
  }

  async logOut(): Promise<void> {
    this.authorized = false;
    this.sessionString = '';
  }

  async getMe(): Promise<TelegramAccountInfo> {
    return {
      id: '777001',
      firstName: 'Даніїл',
      lastName: 'Коваленко',
      username: '@daniil_pinta',
      phone: '+380••••••88',
    };
  }

  async getDialogs(): Promise<TelegramDialogSummary[]> {
    return this.dialogs;
  }

  async getMessages(dialogId: string): Promise<TelegramMessageItem[]> {
    return this.messagesByDialog.get(dialogId) ?? [];
  }

  async sendMessage(
    dialogId: string,
    text: string,
    replyToMsgId?: number
  ): Promise<TelegramMessageItem> {
    const msg: TelegramMessageItem = {
      id: ++this.nextMsgId,
      dialogId,
      text,
      dateIso: new Date().toISOString(),
      out: true,
      senderId: '777001',
      senderName: 'Ви',
      edited: false,
      replyToMsgId: replyToMsgId ?? null,
      mediaKind: null,
      mediaFileName: null,
      mediaMimeType: null,
      mediaSizeBytes: null,
      read: true,
    };
    const arr = this.messagesByDialog.get(dialogId) ?? [];
    arr.push(msg);
    this.messagesByDialog.set(dialogId, arr);
    return msg;
  }

  async editMessage(dialogId: string, messageId: number, text: string): Promise<TelegramMessageItem> {
    const arr = this.messagesByDialog.get(dialogId) ?? [];
    const target = arr.find((m) => m.id === messageId);
    assert.ok(target, 'Message to edit should exist');
    target.text = text;
    target.edited = true;
    return { ...target };
  }

  async deleteMessages(dialogId: string, messageIds: number[]): Promise<void> {
    const set = new Set(messageIds);
    const arr = this.messagesByDialog.get(dialogId) ?? [];
    this.messagesByDialog.set(
      dialogId,
      arr.filter((m) => !set.has(m.id))
    );
  }

  async markAsRead(dialogId: string): Promise<void> {
    const d = this.dialogs.find((item) => item.id === dialogId);
    if (d) d.unreadCount = 0;
  }

  async downloadProfilePhoto(): Promise<Buffer | null> {
    return null;
  }

  async downloadMessageMedia(
    _dialogId: string,
    messageId: number
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string } | null> {
    if (messageId === 401) {
      return {
        buffer: Buffer.from('<html><script>alert(1)</script></html>', 'utf8'),
        mimeType: 'text/html',
        fileName: 'nakladna.html',
      };
    }
    return null;
  }

  attachRealtimeHandlers(callbacks: {
    onNewMessage: (dialogId: string, message: TelegramMessageItem) => void;
    onEditedMessage: (dialogId: string, message: TelegramMessageItem) => void;
    onDeletedMessages: (dialogId: string | null, messageIds: number[]) => void;
  }): void {
    this.callbacks = callbacks;
  }

  emitIncomingMessage(dialogId: string, text: string): void {
    this.callbacks?.onNewMessage(dialogId, {
      id: ++this.nextMsgId,
      dialogId,
      text,
      dateIso: new Date().toISOString(),
      out: false,
      senderId: dialogId,
      senderName: 'Постачальник Кегів',
      edited: false,
      replyToMsgId: null,
      mediaKind: null,
      mediaFileName: null,
      mediaMimeType: null,
      mediaSizeBytes: null,
      read: false,
    });
  }
}

async function loginEmployee(baseUrl: string, employeeId: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: baseUrl,
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({ selectedEmployeeId: employeeId, password: '', rememberSession: true }),
  });
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie');
  assert.ok(cookie);
  return cookie.split(';')[0];
}

test('AES-256-GCM session encryption round-trips cleanly and rejects tampering or wrong keys', () => {
  const key = deriveSessionEncryptionKey('super-secret-key-1');
  const otherKey = deriveSessionEncryptionKey('super-secret-key-2');
  const plain = '1BVtsOHwBu2x-EXAMPLE-GRAMJS-STRING-SESSION';
  const enc = encryptSessionString(plain, key);

  assert.notEqual(enc, plain);
  assert.ok(enc.startsWith('v1:'));
  assert.equal(decryptSessionString(enc, key), plain);
  assert.equal(decryptSessionString(enc, otherKey), null);
  assert.equal(decryptSessionString(`${enc.slice(0, -2)}ff`, key), null);
});

test('Telegram GramJS/MTProto per-outlet sessions: owner manages all 5 scopes, store self-relogin, cross-scope 403 & WS isolation, no 2FA, safe media, and persistence', async () => {
  clearRevokedSessionsForTest();
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pinta-tg-test-'));
  const sessionFile = path.join(tempDir, 'telegram-sessions.json');
  const sessionStore = new TelegramSessionStore({
    enablePostgres: false,
    filePath: sessionFile,
    encryptionSecret: 'unit-test-tg-secret-32-chars-minimum!',
  });

  const adapters: FakeGramJsAdapter[] = [];
  const fakeConfig: TelegramConfig = { apiId: 123456, apiHash: '0123456789abcdef0123456789abcdef' };

  const telegramService = new TelegramMtprotoService({
    configResolver: () => fakeConfig,
    sessionStore,
    clientFactory: (sessionString) => {
      const adapter = new FakeGramJsAdapter(sessionString);
      adapters.push(adapter);
      return adapter;
    },
  });

  const authService = new EmployeeAuthService({
    rateLimiter: new LoginRateLimiter({ maxAttempts: 20, windowMs: 60_000, lockoutMs: 60_000 }),
  });
  const app = createApiApp({ authService, telegramService });
  const server = http.createServer(app);
  attachTelegramWebSocket(server, telegramService);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBaseUrl = `ws://127.0.0.1:${port}/ws/telegram`;

  try {
    // 1. Unauthenticated REST & WS rejected
    assert.equal((await fetch(`${baseUrl}/api/telegram/status`)).status, 401);
    await assert.rejects(async () => {
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsBaseUrl, { headers: { Origin: baseUrl } });
        ws.once('open', () => resolve());
        ws.once('error', (err) => reject(err));
      });
    });

    const ownerCookie = await loginEmployee(baseUrl, 'emp-1'); // Власник (all 5 scopes)
    const centerCashierCookie = await loginEmployee(baseUrl, 'emp-4'); // Касир Центр
    const tairovaCashierCookie = await loginEmployee(baseUrl, 'emp-6'); // Касир Таїрова
    const accountantCookie = await loginEmployee(baseUrl, 'emp-5'); // Бухгалтер (read-only office)

    // Cross-origin WS rejected with valid cookie
    await assert.rejects(async () => {
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsBaseUrl, {
          headers: { Origin: 'https://evil.example.com', Cookie: ownerCookie },
        });
        ws.once('open', () => resolve());
        ws.once('error', (err) => reject(err));
      });
    });

    // Cross-scope WS rejected for cashier (Tairova cashier requesting ?scope=center)
    await assert.rejects(async () => {
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(`${wsBaseUrl}?scope=center`, {
          headers: { Origin: baseUrl, Cookie: tairovaCashierCookie },
        });
        ws.once('open', () => resolve());
        ws.once('error', (err) => reject(err));
      });
    });

    // Connect isolated WebSockets: Owner watching 'center', Center cashier ('center'), Tairova cashier ('tairova')
    const ownerCenterEvents: TelegramServerEvent[] = [];
    const centerEvents: TelegramServerEvent[] = [];
    const tairovaEvents: TelegramServerEvent[] = [];

    const wsOwnerCenter = await new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(`${wsBaseUrl}?scope=center`, {
        headers: { Origin: baseUrl, Cookie: ownerCookie },
      });
      ws.on('message', (raw) => {
        ownerCenterEvents.push(JSON.parse(raw.toString('utf8')) as TelegramServerEvent);
      });
      ws.once('open', () => resolve(ws));
      ws.once('error', (err) => reject(err));
    });
    const wsCenter = await new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(wsBaseUrl, {
        headers: { Origin: baseUrl, Cookie: centerCashierCookie },
      });
      ws.on('message', (raw) => {
        centerEvents.push(JSON.parse(raw.toString('utf8')) as TelegramServerEvent);
      });
      ws.once('open', () => resolve(ws));
      ws.once('error', (err) => reject(err));
    });
    const wsTairova = await new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(wsBaseUrl, {
        headers: { Origin: baseUrl, Cookie: tairovaCashierCookie },
      });
      ws.on('message', (raw) => {
        tairovaEvents.push(JSON.parse(raw.toString('utf8')) as TelegramServerEvent);
      });
      ws.once('open', () => resolve(ws));
      ws.once('error', (err) => reject(err));
    });

    try {
      const jsonHeaders = (cookie: string) => ({
        'Content-Type': 'application/json',
        Origin: baseUrl,
        'X-Requested-With': 'XMLHttpRequest',
        Cookie: cookie,
      });

      // 2. Scope & RBAC checks
      const ownerStatus = (await (
        await fetch(`${baseUrl}/api/telegram/status?scope=center`, {
          headers: { Cookie: ownerCookie },
        })
      ).json()) as {
        data: {
          scopeId: string;
          canSwitchScope: boolean;
          canManageConnection: boolean;
          availableScopes?: Array<{ scopeId: string }>;
        };
      };
      assert.equal(ownerStatus.data.scopeId, 'center');
      assert.equal(ownerStatus.data.canSwitchScope, true);
      assert.equal(ownerStatus.data.canManageConnection, true);
      assert.equal(ownerStatus.data.availableScopes?.length, 5);

      const centerStatus = (await (
        await fetch(`${baseUrl}/api/telegram/status`, { headers: { Cookie: centerCashierCookie } })
      ).json()) as {
        data: { scopeId: string; canSwitchScope: boolean; canManageConnection: boolean };
      };
      assert.equal(centerStatus.data.scopeId, 'center');
      assert.equal(centerStatus.data.canSwitchScope, false);
      assert.equal(centerStatus.data.canManageConnection, true); // Store can self-login!

      const accountantStatus = (await (
        await fetch(`${baseUrl}/api/telegram/status`, { headers: { Cookie: accountantCookie } })
      ).json()) as {
        data: { scopeId: string; canSwitchScope: boolean; canManageConnection: boolean };
      };
      assert.equal(accountantStatus.data.scopeId, 'office');
      assert.equal(accountantStatus.data.canSwitchScope, false);
      assert.equal(accountantStatus.data.canManageConnection, false);

      // Cashier requesting another store's scope gets 403
      const crossScopeStatus = await fetch(`${baseUrl}/api/telegram/status?scope=tairova`, {
        headers: { Cookie: centerCashierCookie },
      });
      assert.equal(crossScopeStatus.status, 403);

      // Accountant cannot initiate login or disconnect (403)
      const accSendCode = await fetch(`${baseUrl}/api/telegram/auth/send-code`, {
        method: 'POST',
        headers: jsonHeaders(accountantCookie),
        body: JSON.stringify({ phoneNumber: '+380971112288' }),
      });
      assert.equal(accSendCode.status, 403);

      // 3. Owner logs into 'center' on its behalf (Phone -> Code, NO 2FA!)
      const codeRes = await fetch(`${baseUrl}/api/telegram/auth/send-code`, {
        method: 'POST',
        headers: jsonHeaders(ownerCookie),
        body: JSON.stringify({ phoneNumber: '+380971112288', scope: 'center' }),
      });
      assert.equal(codeRes.status, 200);
      assert.equal(
        ((await codeRes.json()) as { data: { status: string; scopeId: string } }).data.status,
        'awaiting_code'
      );

      // Wrong code fails cleanly with 400
      const badCode = await fetch(`${baseUrl}/api/telegram/auth/verify-code`, {
        method: 'POST',
        headers: jsonHeaders(ownerCookie),
        body: JSON.stringify({ code: '99999', scope: 'center' }),
      });
      assert.equal(badCode.status, 400);

      // 2FA explicitly rejected with TELEGRAM_2FA_DISABLED
      const twoFaRes = await fetch(`${baseUrl}/api/telegram/auth/verify-code`, {
        method: 'POST',
        headers: jsonHeaders(ownerCookie),
        body: JSON.stringify({ code: '22222', scope: 'center' }),
      });
      assert.equal(twoFaRes.status, 400);
      assert.equal(((await twoFaRes.json()) as { error?: string }).error, 'TELEGRAM_2FA_DISABLED');

      // Correct code authorizes 'center' ONLY (Tairova stays disconnected!)
      const goodCode = await fetch(`${baseUrl}/api/telegram/auth/verify-code`, {
        method: 'POST',
        headers: jsonHeaders(ownerCookie),
        body: JSON.stringify({ code: '12345', scope: 'center' }),
      });
      assert.equal(goodCode.status, 200);
      const goodCodeJson = (await goodCode.json()) as {
        data: { status: string; scopeId: string; account: TelegramAccountInfo };
      };
      assert.equal(goodCodeJson.data.status, 'authorized');
      assert.equal(goodCodeJson.data.scopeId, 'center');

      // Ensure raw StringSession is NEVER stored in plaintext on disk
      const rawFileContent = await fs.readFile(sessionFile, 'utf8');
      assert.equal(rawFileContent.includes('VALID_MTPROTO_SESSION_STRING_V1'), false);

      // 4. Center cashier sees authorized dialogs; Tairova cashier remains isolated & disconnected!
      const centerDialogsRes = await fetch(`${baseUrl}/api/telegram/dialogs`, {
        headers: { Cookie: centerCashierCookie },
      });
      assert.equal(centerDialogsRes.status, 200);
      const centerDialogsJson = (await centerDialogsRes.json()) as { data: TelegramDialogSummary[] };
      assert.equal(centerDialogsJson.data.length, 2);

      const tairovaStatusAfter = (await (
        await fetch(`${baseUrl}/api/telegram/status`, { headers: { Cookie: tairovaCashierCookie } })
      ).json()) as { data: { status: string; scopeId: string } };
      assert.equal(tairovaStatusAfter.data.scopeId, 'tairova');
      assert.equal(tairovaStatusAfter.data.status, 'disconnected');

      // 5. Center cashier can send, edit, mark read & download safe media
      const sendRes = await fetch(`${baseUrl}/api/telegram/dialogs/1001/messages`, {
        method: 'POST',
        headers: jsonHeaders(centerCashierCookie),
        body: JSON.stringify({ text: 'Прийняли на Центрі!' }),
      });
      assert.equal(sendRes.status, 201);
      const sentMsg = ((await sendRes.json()) as { data: TelegramMessageItem }).data;

      const editRes = await fetch(`${baseUrl}/api/telegram/dialogs/1001/messages/${sentMsg.id}`, {
        method: 'PATCH',
        headers: jsonHeaders(centerCashierCookie),
        body: JSON.stringify({ text: 'Прийняли 20 кег на Центрі!' }),
      });
      assert.equal(editRes.status, 200);

      const mediaRes = await fetch(`${baseUrl}/api/telegram/dialogs/1001/messages/401/media`, {
        headers: { Cookie: centerCashierCookie },
      });
      assert.equal(mediaRes.status, 200);
      assert.equal(mediaRes.headers.get('content-type'), 'application/octet-stream');
      assert.ok(mediaRes.headers.get('content-disposition')?.startsWith('attachment;'));
      assert.equal(mediaRes.headers.get('x-content-type-options'), 'nosniff');

      // 6. Real-time MTProto event for 'center' reaches Center + Owner(center), NEVER Tairova!
      const activeAdapter = adapters[adapters.length - 1];
      activeAdapter.emitIncomingMessage('1001', 'Кеги вже на Дерибасівській');
      await new Promise((r) => setTimeout(r, 80));
      assert.ok(
        ownerCenterEvents.some(
          (e) => e.type === 'tg:message:created' && e.message.text === 'Кеги вже на Дерибасівській'
        )
      );
      assert.ok(
        centerEvents.some(
          (e) => e.type === 'tg:message:created' && e.message.text === 'Кеги вже на Дерибасівській'
        )
      );
      assert.equal(
        tairovaEvents.some(
          (e) => e.type === 'tg:message:created' && e.message.text === 'Кеги вже на Дерибасівській'
        ),
        false
      );

      // 7. Store self-service re-login: Center disconnects, then Center cashier logs back in on their own!
      const centerLogout = await fetch(`${baseUrl}/api/telegram/auth/logout`, {
        method: 'POST',
        headers: jsonHeaders(centerCashierCookie),
        body: '{}',
      });
      assert.equal(centerLogout.status, 200);
      assert.equal(await sessionStore.load('tg-scope:center'), null);

      const selfSendCode = await fetch(`${baseUrl}/api/telegram/auth/send-code`, {
        method: 'POST',
        headers: jsonHeaders(centerCashierCookie),
        body: JSON.stringify({ phoneNumber: '+380972223344' }),
      });
      assert.equal(selfSendCode.status, 200);

      const selfVerify = await fetch(`${baseUrl}/api/telegram/auth/verify-code`, {
        method: 'POST',
        headers: jsonHeaders(centerCashierCookie),
        body: JSON.stringify({ code: '12345' }),
      });
      assert.equal(selfVerify.status, 200);
      assert.equal(
        ((await selfVerify.json()) as { data: { status: string } }).data.status,
        'authorized'
      );

      // 8. Persistence across server restart preserves 'center' scope independently
      const restartedStore = new TelegramSessionStore({
        enablePostgres: false,
        filePath: sessionFile,
        encryptionSecret: 'unit-test-tg-secret-32-chars-minimum!',
      });
      const restartedService = new TelegramMtprotoService({
        configResolver: () => fakeConfig,
        sessionStore: restartedStore,
        clientFactory: (s) => new FakeGramJsAdapter(s),
      });
      const restoredCenter = await restartedService.getStatus(true, 'center', false);
      assert.equal(restoredCenter.status, 'authorized');
      const restoredTairova = await restartedService.getStatus(true, 'tairova', false);
      assert.equal(restoredTairova.status, 'disconnected');

      // 9. Preconfigured TELEGRAM_SESSION_STRING applies to 'office' scope only
      const preconfStore = new TelegramSessionStore({
        enablePostgres: false,
        filePath: path.join(tempDir, 'preconf-sessions.json'),
        encryptionSecret: 'unit-test-tg-secret-32-chars-minimum!',
      });
      const preconfService = new TelegramMtprotoService({
        configResolver: () => ({
          ...fakeConfig,
          preconfiguredSessionString: 'VALID_MTPROTO_SESSION_STRING_V1',
        }),
        sessionStore: preconfStore,
        clientFactory: (s) => new FakeGramJsAdapter(s),
      });
      const preconfOffice = await preconfService.getStatus(false, 'office', false);
      assert.equal(preconfOffice.status, 'authorized');
      const preconfCenter = await preconfService.getStatus(true, 'center', false);
      assert.equal(preconfCenter.status, 'disconnected');
    } finally {
      wsOwnerCenter.close();
      wsCenter.close();
      wsTairova.close();
    }
  } finally {
    await telegramService.shutdownAll();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test('Telegram QR-code login: outlet self-QR login works, accountant blocked (403) & QR token never leaked to read-only staff', async () => {
  clearRevokedSessionsForTest();
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pinta-tg-qr-test-'));
  const sessionFile = path.join(tempDir, 'telegram-qr-sessions.json');
  const sessionStore = new TelegramSessionStore({
    enablePostgres: false,
    filePath: sessionFile,
    encryptionSecret: 'unit-test-tg-qr-secret-32-chars-min!',
  });

  const adapters: FakeGramJsAdapter[] = [];
  const fakeConfig: TelegramConfig = { apiId: 123456, apiHash: '0123456789abcdef0123456789abcdef' };

  const telegramService = new TelegramMtprotoService({
    configResolver: () => fakeConfig,
    sessionStore,
    clientFactory: (sessionString) => {
      const adapter = new FakeGramJsAdapter(sessionString);
      adapters.push(adapter);
      return adapter;
    },
  });

  const authService = new EmployeeAuthService({
    rateLimiter: new LoginRateLimiter({ maxAttempts: 20, windowMs: 60_000, lockoutMs: 60_000 }),
  });
  const app = createApiApp({ authService, telegramService });
  const server = http.createServer(app);
  attachTelegramWebSocket(server, telegramService);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}/ws/telegram`;

  try {
    const ownerCookie = await loginEmployee(baseUrl, 'emp-1'); // office
    const accountantCookie = await loginEmployee(baseUrl, 'emp-5'); // office read-only
    const tairovaCashierCookie = await loginEmployee(baseUrl, 'emp-6'); // tairova self-manage
    const jsonHeaders = (cookie: string) => ({
      'Content-Type': 'application/json',
      Origin: baseUrl,
      'X-Requested-With': 'XMLHttpRequest',
      Cookie: cookie,
    });

    const accountantEvents: TelegramServerEvent[] = [];
    const wsAccountant = await new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(wsUrl, { headers: { Origin: baseUrl, Cookie: accountantCookie } });
      ws.on('message', (raw) => {
        accountantEvents.push(JSON.parse(raw.toString('utf8')) as TelegramServerEvent);
      });
      ws.once('open', () => resolve(ws));
      ws.once('error', (err) => reject(err));
    });

    try {
      // Accountant cannot start QR login (403)
      const accQr = await fetch(`${baseUrl}/api/telegram/auth/qr/start`, {
        method: 'POST',
        headers: jsonHeaders(accountantCookie),
        body: '{}',
      });
      assert.equal(accQr.status, 403);

      // Owner starts QR login for 'office' -> receives awaiting_qr + tg://login?token=...
      const ownerQrRes = await fetch(`${baseUrl}/api/telegram/auth/qr/start`, {
        method: 'POST',
        headers: jsonHeaders(ownerCookie),
        body: JSON.stringify({ scope: 'office' }),
      });
      assert.equal(ownerQrRes.status, 200);
      const ownerQrJson = (await ownerQrRes.json()) as {
        data: { status: string; qrLoginUrl?: string; canManageConnection: boolean };
      };
      assert.equal(ownerQrJson.data.status, 'awaiting_qr');
      assert.equal(ownerQrJson.data.qrLoginUrl, 'tg://login?token=FAKE_QR_TOKEN_BASE64URL');

      // Accountant status MUST NOT leak qrLoginUrl or awaiting_qr state
      const accStatusRes = await fetch(`${baseUrl}/api/telegram/status`, {
        headers: { Cookie: accountantCookie },
      });
      const accStatusJson = (await accStatusRes.json()) as {
        data: { status: string; qrLoginUrl?: string };
      };
      assert.equal(accStatusJson.data.status, 'disconnected');
      assert.equal(accStatusJson.data.qrLoginUrl, undefined);

      // Complete office QR scan -> authorizes office (owner + accountant), NOT tairova
      adapters[adapters.length - 1].completeQrScan();
      await new Promise((r) => setTimeout(r, 80));

      const afterScanAcc = (await (
        await fetch(`${baseUrl}/api/telegram/status`, { headers: { Cookie: accountantCookie } })
      ).json()) as { data: { status: string; account?: TelegramAccountInfo } };
      assert.equal(afterScanAcc.data.status, 'authorized');
      assert.equal(afterScanAcc.data.account?.username, '@daniil_pinta');

      assert.ok(
        accountantEvents.some(
          (e) =>
            e.type === 'tg:status' &&
            e.snapshot.status === 'authorized' &&
            e.snapshot.qrLoginUrl === undefined
        )
      );

      // Tairova cashier can independently start and finish QR login for 'tairova'
      const tairovaQrRes = await fetch(`${baseUrl}/api/telegram/auth/qr/start`, {
        method: 'POST',
        headers: jsonHeaders(tairovaCashierCookie),
        body: '{}',
      });
      assert.equal(tairovaQrRes.status, 200);
      const tairovaQrJson = (await tairovaQrRes.json()) as {
        data: { status: string; scopeId: string; qrLoginUrl?: string };
      };
      assert.equal(tairovaQrJson.data.scopeId, 'tairova');
      assert.equal(tairovaQrJson.data.status, 'awaiting_qr');
      assert.equal(tairovaQrJson.data.qrLoginUrl, 'tg://login?token=FAKE_QR_TOKEN_BASE64URL');

      adapters[adapters.length - 1].completeQrScan();
      await new Promise((r) => setTimeout(r, 80));

      const tairovaAfter = (await (
        await fetch(`${baseUrl}/api/telegram/status`, { headers: { Cookie: tairovaCashierCookie } })
      ).json()) as { data: { status: string; scopeId: string } };
      assert.equal(tairovaAfter.data.scopeId, 'tairova');
      assert.equal(tairovaAfter.data.status, 'authorized');
    } finally {
      wsAccountant.close();
    }
  } finally {
    await telegramService.shutdownAll();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test('Invalid GramJS StringSession never crashes /api/telegram/status and strips wrapping quotes', async () => {
  const cfg = resolveTelegramConfig({
    TELEGRAM_API_ID: '"20401234"',
    TELEGRAM_API_HASH: "'0123456789abcdef0123456789abcdef'",
    TELEGRAM_SESSION_STRING: '"not-a-valid-gramjs-session"',
  } as NodeJS.ProcessEnv);
  assert.ok(cfg);
  assert.equal(cfg.apiId, 20401234);
  assert.equal(cfg.apiHash, '0123456789abcdef0123456789abcdef');
  assert.equal(cfg.preconfiguredSessionString, 'not-a-valid-gramjs-session');

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pinta-tg-bad-session-'));
  const sessionStore = new TelegramSessionStore({
    enablePostgres: false,
    filePath: path.join(tempDir, 'tg-sessions.json'),
    encryptionSecret: 'unit-test-tg-secret-32-chars-minimum!',
  });

  // Seed a corrupted persisted session as well
  await sessionStore.save('company-workspace', 'corrupted-persisted-session', {
    id: '1',
    firstName: 'Test',
    lastName: '',
    username: '',
    phone: '',
  });

  // Uses the REAL default clientFactory (RealGramJsAdapter -> new StringSession(...))
  // which throws Error("Not a valid string") on invalid sessions.
  const service = new TelegramMtprotoService({
    configResolver: () => cfg,
    sessionStore,
  });

  try {
    const status = await service.getStatus(true, 'office', true);
    assert.equal(status.configured, true);
    assert.equal(status.status, 'disconnected');
    assert.equal(status.account, null);

    // Corrupted persisted session must have been wiped automatically
    const persistedAfter = await sessionStore.load('company-workspace');
    assert.equal(persistedAfter, null);

    // Subsequent status calls stay clean without throwing
    const secondStatus = await service.getStatus(true, 'office', true);
    assert.equal(secondStatus.status, 'disconnected');
  } finally {
    await service.shutdownAll();
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

