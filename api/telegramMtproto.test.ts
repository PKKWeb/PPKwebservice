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

test('Telegram GramJS/MTProto shared company workspace: no 2FA, owner-only connect/disconnect, staff access without phone, real-time WS push, safe media, and TELEGRAM_SESSION_STRING', async () => {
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
  const wsUrl = `ws://127.0.0.1:${port}/ws/telegram`;

  try {
    // 1. Unauthenticated REST & WS rejected
    assert.equal((await fetch(`${baseUrl}/api/telegram/status`)).status, 401);
    await assert.rejects(async () => {
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsUrl, { headers: { Origin: baseUrl } });
        ws.once('open', () => resolve());
        ws.once('error', (err) => reject(err));
      });
    });

    const ownerCookie = await loginEmployee(baseUrl, 'emp-1'); // Власник
    const staffCookie = await loginEmployee(baseUrl, 'emp-4'); // Менеджер / не власник

    // Cross-origin WS rejected with valid cookie
    await assert.rejects(async () => {
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsUrl, {
          headers: { Origin: 'https://evil.example.com', Cookie: ownerCookie },
        });
        ws.once('open', () => resolve());
        ws.once('error', (err) => reject(err));
      });
    });

    // Connect valid WebSockets for BOTH owner and non-owner staff
    const ownerEvents: TelegramServerEvent[] = [];
    const staffEvents: TelegramServerEvent[] = [];
    const wsOwner = await new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(wsUrl, { headers: { Origin: baseUrl, Cookie: ownerCookie } });
      ws.on('message', (raw) => {
        ownerEvents.push(JSON.parse(raw.toString('utf8')) as TelegramServerEvent);
      });
      ws.once('open', () => resolve(ws));
      ws.once('error', (err) => reject(err));
    });
    const wsStaff = await new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(wsUrl, { headers: { Origin: baseUrl, Cookie: staffCookie } });
      ws.on('message', (raw) => {
        staffEvents.push(JSON.parse(raw.toString('utf8')) as TelegramServerEvent);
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

      // 2. Status reflects owner RBAC (canManageConnection)
      const ownerStatus = (await (
        await fetch(`${baseUrl}/api/telegram/status`, { headers: { Cookie: ownerCookie } })
      ).json()) as { data: { status: string; configured: boolean; canManageConnection: boolean } };
      assert.equal(ownerStatus.data.configured, true);
      assert.equal(ownerStatus.data.status, 'disconnected');
      assert.equal(ownerStatus.data.canManageConnection, true);

      const staffStatus = (await (
        await fetch(`${baseUrl}/api/telegram/status`, { headers: { Cookie: staffCookie } })
      ).json()) as { data: { status: string; configured: boolean; canManageConnection: boolean } };
      assert.equal(staffStatus.data.status, 'disconnected');
      assert.equal(staffStatus.data.canManageConnection, false);

      // Non-owner cannot initiate login or disconnect (403)
      const staffSendCode = await fetch(`${baseUrl}/api/telegram/auth/send-code`, {
        method: 'POST',
        headers: jsonHeaders(staffCookie),
        body: JSON.stringify({ phoneNumber: '+380971112288' }),
      });
      assert.equal(staffSendCode.status, 403);

      // 3. Owner one-time 2-step login: Phone -> Code (NO 2FA!)
      const codeRes = await fetch(`${baseUrl}/api/telegram/auth/send-code`, {
        method: 'POST',
        headers: jsonHeaders(ownerCookie),
        body: JSON.stringify({ phoneNumber: '+380971112288' }),
      });
      assert.equal(codeRes.status, 200);
      assert.equal(
        ((await codeRes.json()) as { data: { status: string } }).data.status,
        'awaiting_code'
      );

      // Wrong code fails cleanly with 400
      const badCode = await fetch(`${baseUrl}/api/telegram/auth/verify-code`, {
        method: 'POST',
        headers: jsonHeaders(ownerCookie),
        body: JSON.stringify({ code: '99999' }),
      });
      assert.equal(badCode.status, 400);

      // If Telegram returns SESSION_PASSWORD_NEEDED, 2FA is explicitly rejected with clear error
      const twoFaRes = await fetch(`${baseUrl}/api/telegram/auth/verify-code`, {
        method: 'POST',
        headers: jsonHeaders(ownerCookie),
        body: JSON.stringify({ code: '22222' }),
      });
      assert.equal(twoFaRes.status, 400);
      const twoFaJson = (await twoFaRes.json()) as { error?: string };
      assert.equal(twoFaJson.error, 'TELEGRAM_2FA_DISABLED');

      // Correct code authorizes IMMEDIATELY without any 2FA step!
      const goodCode = await fetch(`${baseUrl}/api/telegram/auth/verify-code`, {
        method: 'POST',
        headers: jsonHeaders(ownerCookie),
        body: JSON.stringify({ code: '12345' }),
      });
      assert.equal(goodCode.status, 200);
      const goodCodeJson = (await goodCode.json()) as {
        data: { status: string; account: TelegramAccountInfo; canManageConnection: boolean };
      };
      assert.equal(goodCodeJson.data.status, 'authorized');
      assert.equal(goodCodeJson.data.account.username, '@daniil_pinta');
      assert.equal(goodCodeJson.data.canManageConnection, true);

      // Ensure raw StringSession is NEVER stored in plaintext on disk
      const rawFileContent = await fs.readFile(sessionFile, 'utf8');
      assert.equal(rawFileContent.includes('VALID_MTPROTO_SESSION_STRING_V1'), false);

      // 4. Shared company workspace: staff (emp-4) immediately sees authorized status & all dialogs without phone login!
      const staffAuthStatus = (await (
        await fetch(`${baseUrl}/api/telegram/status`, { headers: { Cookie: staffCookie } })
      ).json()) as { data: { status: string; canManageConnection: boolean } };
      assert.equal(staffAuthStatus.data.status, 'authorized');
      assert.equal(staffAuthStatus.data.canManageConnection, false);

      const staffDialogsRes = await fetch(`${baseUrl}/api/telegram/dialogs`, {
        headers: { Cookie: staffCookie },
      });
      assert.equal(staffDialogsRes.status, 200);
      const staffDialogsJson = (await staffDialogsRes.json()) as { data: TelegramDialogSummary[] };
      assert.equal(staffDialogsJson.data.length, 2);
      assert.equal(staffDialogsJson.data[0].title, 'Постачальник Кегів');

      // Staff WS also received tg:status with canManageConnection: false
      await new Promise((r) => setTimeout(r, 60));
      assert.ok(
        staffEvents.some(
          (e) =>
            e.type === 'tg:status' &&
            e.snapshot.status === 'authorized' &&
            e.snapshot.canManageConnection === false
        )
      );

      // 5. Staff can send, edit, mark read in company dialogs
      const sendRes = await fetch(`${baseUrl}/api/telegram/dialogs/1001/messages`, {
        method: 'POST',
        headers: jsonHeaders(staffCookie),
        body: JSON.stringify({ text: 'Прийняли, дякую!' }),
      });
      assert.equal(sendRes.status, 201);
      const sentMsg = ((await sendRes.json()) as { data: TelegramMessageItem }).data;

      const editRes = await fetch(`${baseUrl}/api/telegram/dialogs/1001/messages/${sentMsg.id}`, {
        method: 'PATCH',
        headers: jsonHeaders(staffCookie),
        body: JSON.stringify({ text: 'Прийняли 20 кег, дякую!' }),
      });
      assert.equal(editRes.status, 200);

      const readRes = await fetch(`${baseUrl}/api/telegram/dialogs/1001/read`, {
        method: 'POST',
        headers: jsonHeaders(staffCookie),
        body: '{}',
      });
      assert.equal(readRes.status, 200);

      // 6. Safe media download forces attachment + octet-stream for HTML files (XSS prevention)
      const mediaRes = await fetch(`${baseUrl}/api/telegram/dialogs/1001/messages/401/media`, {
        headers: { Cookie: staffCookie },
      });
      assert.equal(mediaRes.status, 200);
      assert.equal(mediaRes.headers.get('content-type'), 'application/octet-stream');
      assert.ok(mediaRes.headers.get('content-disposition')?.startsWith('attachment;'));
      assert.equal(mediaRes.headers.get('x-content-type-options'), 'nosniff');

      // 7. Real-time incoming MTProto update pushes over /ws/telegram to BOTH owner and staff
      const activeAdapter = adapters[adapters.length - 1];
      activeAdapter.emitIncomingMessage('1001', 'Підвеземо ще 10 кег завтра');
      await new Promise((r) => setTimeout(r, 80));
      assert.ok(
        ownerEvents.some(
          (e) => e.type === 'tg:message:created' && e.message.text === 'Підвеземо ще 10 кег завтра'
        )
      );
      assert.ok(
        staffEvents.some(
          (e) => e.type === 'tg:message:created' && e.message.text === 'Підвеземо ще 10 кег завтра'
        )
      );

      // 8. One-time login persistence across server restart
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
      const restoredStatus = await restartedService.getStatus(false);
      assert.equal(restoredStatus.status, 'authorized');
      assert.equal(restoredStatus.canManageConnection, false);
      assert.equal(restoredStatus.account?.username, '@daniil_pinta');

      // 9. Zero-login preconfigured TELEGRAM_SESSION_STRING authorizes immediately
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
      const preconfStatus = await preconfService.getStatus(false);
      assert.equal(preconfStatus.status, 'authorized');
      assert.equal(preconfStatus.account?.username, '@daniil_pinta');

      // 10. Non-owner cannot disconnect (403); owner logout wipes shared workspace session
      const staffLogout = await fetch(`${baseUrl}/api/telegram/auth/logout`, {
        method: 'POST',
        headers: jsonHeaders(staffCookie),
        body: '{}',
      });
      assert.equal(staffLogout.status, 403);

      const ownerLogout = await fetch(`${baseUrl}/api/telegram/auth/logout`, {
        method: 'POST',
        headers: jsonHeaders(ownerCookie),
        body: '{}',
      });
      assert.equal(ownerLogout.status, 200);
      const afterLogout = await sessionStore.load('company-workspace');
      assert.equal(afterLogout, null);
    } finally {
      wsOwner.close();
      wsStaff.close();
    }
  } finally {
    await telegramService.shutdownAll();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
