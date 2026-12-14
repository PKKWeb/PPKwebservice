import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../api/index.ts';
import {
  AppSecurityError,
  buildSessionCookieHeader,
  clearRevokedSessionsForTest,
  createSignedSessionToken,
  EmployeeAuthService,
  escapeHtml,
  hashPassword,
  LoginRateLimiter,
  sanitizeAssistantReply,
  sanitizePublicError,
  sanitizeSafeUrl,
  stripControlAndDangerousChars,
  stripPrototypePollution,
  verifyPassword,
  verifySignedSessionToken,
} from './index.ts';

async function withTestServer(
  run: (baseUrl: string, capturedPrompts: Array<{ systemInstruction?: string; contents?: string }>) => Promise<void>,
  options?: { maxLoginAttempts?: number }
): Promise<void> {
  clearRevokedSessionsForTest();
  const capturedPrompts: Array<{ systemInstruction?: string; contents?: string }> = [];

  const limiter = new LoginRateLimiter({
    maxAttempts: options?.maxLoginAttempts ?? 5,
    windowMs: 60_000,
    lockoutMs: 60_000,
  });
  const authService = new EmployeeAuthService({ rateLimiter: limiter });

  const mockAiClient = {
    models: {
      generateContent: async (args: {
        contents?: string;
        config?: { systemInstruction?: string };
      }) => {
        capturedPrompts.push({
          systemInstruction: args.config?.systemInstruction,
          contents: args.contents,
        });
        return {
          text: JSON.stringify({
            text: 'Аналіз готовий\u0000\u202E',
            table: {
              headers: ['Показник', 'Значення'],
              rows: [['Виторг', '125 000 грн']],
            },
            note: 'Перевірте залишки',
          }),
        };
      },
    },
  };

  const app = createApiApp({
    authService,
    aiClientProvider: () => mockAiClient as never,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await run(baseUrl, capturedPrompts);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

function extractCookiePair(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  return setCookieHeader.split(';')[0];
}

test('scrypt password hashing generates unique random salts and verifies timing-safely', async () => {
  const hash1 = await hashPassword('PintaSecure#2026');
  const hash2 = await hashPassword('PintaSecure#2026');

  assert.notEqual(hash1, hash2);
  assert.ok(hash1.startsWith('scrypt$N=16384,r=8,p=1$'));
  assert.equal(await verifyPassword('PintaSecure#2026', hash1), true);
  assert.equal(await verifyPassword('PintaSecure#2026', hash2), true);
  assert.equal(await verifyPassword('WrongPassword', hash1), false);
  assert.equal(await verifyPassword('', hash1), false);
  assert.equal(await verifyPassword('PintaSecure#2026', 'malformed$hash'), false);

  await assert.rejects(() => hashPassword('123'), /містити щонайменше/);
});

test('Session tokens enforce signature integrity, expiration, and HttpOnly/Secure/SameSite cookie flags', () => {
  const { token, payload } = createSignedSessionToken({
    employeeId: 'emp-1',
    classId: 'owner',
    actorEmployeeId: 'emp-1',
    actorClassId: 'owner',
    displayName: 'Даніїл',
  });

  const verified = verifySignedSessionToken(token);
  assert.ok(verified);
  assert.equal(verified.employeeId, 'emp-1');
  assert.equal(verified.classId, 'owner');

  const tampered = `${token.slice(0, -4)}AAAA`;
  assert.equal(verifySignedSessionToken(tampered), null);

  const expired = verifySignedSessionToken(token, payload.exp + 1000);
  assert.equal(expired, null);

  const httpCookie = buildSessionCookieHeader(token, { isHttps: false, maxAgeSeconds: 3600 });
  assert.ok(httpCookie.includes('HttpOnly'));
  assert.ok(httpCookie.includes('SameSite=Lax'));
  assert.ok(!httpCookie.includes('Secure'));

  const httpsCookie = buildSessionCookieHeader(token, { isHttps: true, maxAgeSeconds: 3600 });
  assert.ok(httpsCookie.includes('HttpOnly'));
  assert.ok(httpsCookie.includes('Secure'));
  assert.ok(httpsCookie.includes('SameSite=None'));
  assert.ok(httpsCookie.includes('Partitioned'));
});

test('Prototype pollution, XSS helpers, and public error sanitization work safely', () => {
  const polluted = JSON.parse('{"__proto__":{"isAdmin":true},"name":"test"}');
  const cleaned = stripPrototypePollution(polluted) as Record<string, unknown>;
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, '__proto__'), false);
  assert.equal(({} as Record<string, unknown>).isAdmin, undefined);
  assert.equal(cleaned.name, 'test');

  assert.equal(sanitizeSafeUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeSafeUrl('jav\tascript:alert(1)'), null);
  assert.equal(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeSafeUrl('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeSafeUrl('https://pinta.ua/orders'), 'https://pinta.ua/orders');
  assert.equal(sanitizeSafeUrl('/warehouse'), '/warehouse');

  assert.equal(escapeHtml('<script>"test"</script>'), '&lt;script&gt;&quot;test&quot;&lt;&#x2F;script&gt;');
  assert.equal(stripControlAndDangerousChars('Привіт\u0000\u202Eсвіт'), 'Привітсвіт');

  const sanitizedReply = sanitizeAssistantReply({
    text: 'Готово\u0000\u202E',
    note: 'Порада\u0007',
  });
  assert.equal(sanitizedReply.text, 'Готово');
  assert.equal(sanitizedReply.note, 'Порада');

  const internalErr = new Error('ENOENT: no such file /app/secret/keys.json at Object.<anonymous> (/server.ts:42:10)');
  const publicErr = sanitizePublicError(internalErr);
  assert.equal(publicErr.statusCode, 500);
  assert.equal(publicErr.body.message.includes('/app/secret'), false);
  assert.equal(publicErr.body.message.includes('ENOENT'), false);

  const customErr = new AppSecurityError(403, 'FORBIDDEN', 'Доступ заборонено', 'Internal path /etc/passwd');
  const publicCustom = sanitizePublicError(customErr);
  assert.equal(publicCustom.statusCode, 403);
  assert.equal(publicCustom.body.message, 'Доступ заборонено');
});

test('Live Express security pipeline: auth setup, scrypt login, brute-force lockout, role spoofing, Origin/CSRF, and strict JSON', async () => {
  await withTestServer(
    async (baseUrl, capturedPrompts) => {
      const originHeaders = {
        Origin: baseUrl,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };

      // 1. Security headers check on API status
      const statusRes = await fetch(`${baseUrl}/api/ai/status`);
      assert.equal(statusRes.status, 200);
      assert.equal(statusRes.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(statusRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.ok(statusRes.headers.get('content-security-policy')?.includes("default-src 'none'"));
      assert.ok(statusRes.headers.get('cache-control')?.includes('no-store'));

      // 2. Unauthenticated request to protected assistant route fails with 401
      const unauthChat = await fetch(`${baseUrl}/api/assistant/chat`, {
        method: 'POST',
        headers: originHeaders,
        body: JSON.stringify({ prompt: 'Зведення за день' }),
      });
      assert.equal(unauthChat.status, 401);

      // 3. Origin check & CSRF check block foreign origins or missing X-Requested-With
      const badOriginRes = await fetch(`${baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: {
          Origin: 'https://attacker.example',
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ login: 'daniil.kovalenko@pinta.ua', password: 'OwnerPassword123' }),
      });
      assert.equal(badOriginRes.status, 403);

      const missingCsrfRes = await fetch(`${baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: {
          Origin: baseUrl,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ login: 'daniil.kovalenko@pinta.ua', password: 'OwnerPassword123' }),
      });
      assert.equal(missingCsrfRes.status, 403);

      // 4. Prototype pollution & unexpected fields & wrong types & non-JSON & oversized JSON blocked
      const protoRes = await fetch(`${baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: originHeaders,
        body: '{"__proto__":{"polluted":true},"login":"daniil.kovalenko@pinta.ua","password":"OwnerPassword123"}',
      });
      assert.equal(protoRes.status, 400);

      const spoofSetupRes = await fetch(`${baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: originHeaders,
        body: JSON.stringify({
          login: 'iryna.savchenko@pinta.ua',
          password: 'CashierPassword123',
          classId: 'owner',
        }),
      });
      assert.equal(spoofSetupRes.status, 403);

      const extraFieldRes = await fetch(`${baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: originHeaders,
        body: JSON.stringify({
          login: 'iryna.savchenko@pinta.ua',
          password: 'CashierPassword123',
          unknownProp: 'bad',
        }),
      });
      assert.equal(extraFieldRes.status, 400);

      const nonJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          Origin: baseUrl,
          'Content-Type': 'text/plain',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: 'login=test',
      });
      assert.equal(nonJsonRes.status, 415);

      const oversizedRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: originHeaders,
        body: JSON.stringify({ login: 'a'.repeat(70_000), password: 'x' }),
      });
      assert.equal(oversizedRes.status, 413);

      // 5. Activate cashier account (emp-4) -> receives HttpOnly session cookie
      const cashierSetup = await fetch(`${baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: originHeaders,
        body: JSON.stringify({
          login: 'iryna.savchenko@pinta.ua',
          password: 'CashierPassword123',
          rememberSession: false,
        }),
      });
      assert.equal(cashierSetup.status, 201);
      const cashierCookieHeader = cashierSetup.headers.get('set-cookie');
      assert.ok(cashierCookieHeader?.includes('HttpOnly'));
      const cashierCookie = extractCookiePair(cashierCookieHeader);
      const cashierBody = (await cashierSetup.json()) as {
        user: { employeeId: string; classId: string };
        canSwitchEmployees: boolean;
      };
      assert.equal(cashierBody.user.classId, 'cashier');
      assert.equal(cashierBody.canSwitchEmployees, false);

      // Re-setup on activated account must fail with 409
      const duplicateSetup = await fetch(`${baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: originHeaders,
        body: JSON.stringify({
          login: 'iryna.savchenko@pinta.ua',
          password: 'HijackPassword123',
        }),
      });
      assert.equal(duplicateSetup.status, 409);

      // 6. Cashier cannot spoof role or switch to owner
      const switchForbidden = await fetch(`${baseUrl}/api/auth/switch-employee`, {
        method: 'POST',
        headers: { ...originHeaders, Cookie: cashierCookie },
        body: JSON.stringify({ employeeId: 'emp-1' }),
      });
      assert.equal(switchForbidden.status, 403);

      // Cashier cannot send spoofed userContext to /api/assistant/chat
      const spoofChat = await fetch(`${baseUrl}/api/assistant/chat`, {
        method: 'POST',
        headers: { ...originHeaders, Cookie: cashierCookie },
        body: JSON.stringify({
          prompt: 'Скільки виручки?',
          userContext: { role: 'Власник', classId: 'owner', name: 'Даніїл' },
        }),
      });
      assert.equal(spoofChat.status, 403);

      // Legitimate chat request uses server-derived identity (Ірина, Каса POS)
      const validChat = await fetch(`${baseUrl}/api/assistant/chat`, {
        method: 'POST',
        headers: { ...originHeaders, Cookie: cashierCookie },
        body: JSON.stringify({
          prompt: 'Підсумок зміни POS',
          mode: 'fast',
        }),
      });
      assert.equal(validChat.status, 200);
      const chatJson = (await validChat.json()) as { ok: boolean; data: { text: string } };
      assert.equal(chatJson.ok, true);
      assert.equal(chatJson.data.text, 'Аналіз готовий');
      assert.ok(capturedPrompts[0].systemInstruction?.includes('Ірина (Каса POS)'));

      // 7. Logout revokes session token immediately
      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { ...originHeaders, Cookie: cashierCookie },
        body: JSON.stringify({}),
      });
      assert.equal(logoutRes.status, 200);

      const postLogoutChat = await fetch(`${baseUrl}/api/assistant/chat`, {
        method: 'POST',
        headers: { ...originHeaders, Cookie: cashierCookie },
        body: JSON.stringify({ prompt: 'Після виходу' }),
      });
      assert.equal(postLogoutChat.status, 401);

      // 8. Brute-force protection locks out after configured failures (3 in this server)
      for (let i = 0; i < 2; i += 1) {
        const failLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: originHeaders,
          body: JSON.stringify({
            login: 'iryna.savchenko@pinta.ua',
            password: `WrongPass${i}`,
          }),
        });
        assert.equal(failLogin.status, 401);
      }

      const lockedLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: originHeaders,
        body: JSON.stringify({
          login: 'iryna.savchenko@pinta.ua',
          password: 'WrongPassFinal',
        }),
      });
      assert.equal(lockedLogin.status, 429);
      assert.ok(Number(lockedLogin.headers.get('retry-after')) >= 1);

      // 9. Owner activation & authorized employee switching preserves actorClassId === 'owner'
      const ownerSetup = await fetch(`${baseUrl}/api/auth/setup`, {
        method: 'POST',
        headers: originHeaders,
        body: JSON.stringify({
          login: 'daniil.kovalenko@pinta.ua',
          password: 'OwnerStrongPassword!',
          rememberSession: true,
        }),
      });
      assert.equal(ownerSetup.status, 201);
      const ownerCookie = extractCookiePair(ownerSetup.headers.get('set-cookie'));

      const ownerSwitch = await fetch(`${baseUrl}/api/auth/switch-employee`, {
        method: 'POST',
        headers: { ...originHeaders, Cookie: ownerCookie },
        body: JSON.stringify({ employeeId: 'emp-3' }),
      });
      assert.equal(ownerSwitch.status, 200);
      const switchedBody = (await ownerSwitch.json()) as {
        user: { employeeId: string; classId: string };
        canSwitchEmployees: boolean;
        actorClassId: string;
      };
      assert.equal(switchedBody.user.employeeId, 'emp-3');
      assert.equal(switchedBody.user.classId, 'warehouse_keeper');
      assert.equal(switchedBody.actorClassId, 'owner');
      assert.equal(switchedBody.canSwitchEmployees, true);
    },
    { maxLoginAttempts: 3 }
  );
});

test('Demo mode allows empty-password login with HttpOnly cookie while strict mode requires passwords', async () => {
  await withTestServer(async (baseUrl) => {
    const originHeaders = {
      Origin: baseUrl,
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };

    const sessionRes = await fetch(`${baseUrl}/api/auth/session`);
    assert.equal(sessionRes.status, 200);
    const sessionData = (await sessionRes.json()) as { passwordRequired: boolean };
    assert.equal(sessionData.passwordRequired, false);

    // Demo login without password succeeds and issues HttpOnly cookie with server-derived role
    const demoLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: originHeaders,
      body: JSON.stringify({
        selectedEmployeeId: 'emp-4',
        password: '',
        rememberSession: true,
      }),
    });
    assert.equal(demoLogin.status, 200);
    assert.ok(demoLogin.headers.get('set-cookie')?.includes('HttpOnly'));
    const demoBody = (await demoLogin.json()) as {
      user: { employeeId: string; classId: string };
      canSwitchEmployees: boolean;
      passwordRequired: boolean;
    };
    assert.equal(demoBody.user.employeeId, 'emp-4');
    assert.equal(demoBody.user.classId, 'cashier');
    assert.equal(demoBody.canSwitchEmployees, false);
    assert.equal(demoBody.passwordRequired, false);

    // Role spoofing is still blocked even in demo mode
    const spoofDemo = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: originHeaders,
      body: JSON.stringify({
        selectedEmployeeId: 'emp-4',
        password: '',
        classId: 'owner',
      }),
    });
    assert.equal(spoofDemo.status, 403);
  });

  // Strict mode (requirePasswords: true) rejects empty/unactivated passwords
  const strictAuth = new EmployeeAuthService({ requirePasswords: true });
  assert.equal(strictAuth.getPublicSessionInfo(null).passwordRequired, true);
  await assert.rejects(
    () =>
      strictAuth.loginEmployee({
        login: 'iryna.savchenko@pinta.ua',
        password: '',
        ip: '127.0.0.1',
      }),
    /не активовано/i
  );
});

