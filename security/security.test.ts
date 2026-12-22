import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../api/index.ts';
import { resolveR2Config } from '../api/documentVault.ts';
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
      accessToken?: string;
    };
    assert.equal(demoBody.user.employeeId, 'emp-4');
    assert.equal(demoBody.user.classId, 'cashier');
    assert.equal(demoBody.canSwitchEmployees, false);
    assert.equal(demoBody.passwordRequired, false);
    assert.ok(demoBody.accessToken && demoBody.accessToken.includes('.'));

    // In-memory Bearer token authenticates protected session even when 3P iframe cookies are blocked
    const bearerSessionRes = await fetch(`${baseUrl}/api/auth/session`, {
      headers: {
        Authorization: `Bearer ${demoBody.accessToken}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    assert.equal(bearerSessionRes.status, 200);
    const bearerSessionData = (await bearerSessionRes.json()) as {
      authenticated: boolean;
      user?: { employeeId: string; classId: string };
    };
    assert.equal(bearerSessionData.authenticated, true);
    assert.equal(bearerSessionData.user?.employeeId, 'emp-4');

    // Paired ais-pre preview origin is accepted when APP_URL is ais-dev, while unknown origins stay blocked
    const prevAppUrl = process.env.APP_URL;
    process.env.APP_URL = 'https://ais-dev-sample123.europe-west2.run.app';
    try {
      const pairedOriginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          Origin: 'https://ais-pre-sample123.europe-west2.run.app',
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ selectedEmployeeId: 'emp-1', password: '' }),
      });
      assert.equal(pairedOriginRes.status, 200);

      const evilOriginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          Origin: 'https://evil-attacker.example',
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ selectedEmployeeId: 'emp-1', password: '' }),
      });
      assert.equal(evilOriginRes.status, 403);
    } finally {
      if (prevAppUrl === undefined) {
        delete process.env.APP_URL;
      } else {
        process.env.APP_URL = prevAppUrl;
      }
    }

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

test('FOP-3 RBAC separation of duties and WORM Z-report immutability enforced server-side', async () => {
  await withTestServer(async (baseUrl) => {
    const baseHeaders = {
      Origin: baseUrl,
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };

    const loginAs = async (employeeId: string): Promise<string> => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ selectedEmployeeId: employeeId, password: '' }),
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as { accessToken: string };
      return body.accessToken;
    };

    const ownerToken = await loginAs('emp-1'); // Власник
    const managerToken = await loginAs('emp-2'); // Керівник
    const accountantToken = await loginAs('emp-5'); // Бухгалтер

    const stateRes = await fetch(`${baseUrl}/api/erp/fop3/state`, {
      headers: { ...baseHeaders, Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(stateRes.status, 200);
    const stateJson = (await stateRes.json()) as {
      data: {
        zReports: Array<{ id: string; reconciliationStatus: string; cardTerminalGross: number }>;
        techLossActs: Array<{ id: string; lossPct: number }>;
      };
    };
    const pendingZ = stateJson.data.zReports.find((z) => z.reconciliationStatus === 'pending')!;
    assert.ok(pendingZ, 'Expected a pending seed Z-report');
    const overNormLoss = stateJson.data.techLossActs.find((a) => a.lossPct > 3.0)!;
    assert.ok(overNormLoss, 'Expected a >3% seed tech-loss act');

    // 1. WORM Z-report deletion is strictly blocked (403) even for Owner
    const deleteZRes = await fetch(`${baseUrl}/api/erp/z-reports/${pendingZ.id}`, {
      method: 'DELETE',
      headers: { ...baseHeaders, Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(deleteZRes.status, 403);
    const deleteZBody = (await deleteZRes.json()) as { code?: string; error?: string; message?: string };
    assert.match(String(deleteZBody.message ?? deleteZBody.error ?? ''), /WORM/i);

    // 2. Legal FOP tax system mutation is restricted strictly to Owner (403 for Manager & Accountant)
    const managerCfgRes = await fetch(`${baseUrl}/api/erp/fop3/config`, {
      method: 'PUT',
      headers: { ...baseHeaders, Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ taxSystem: 'SINGLE_TAX_3_3_WITH_VAT' }),
    });
    assert.equal(managerCfgRes.status, 403);

    const accCfgRes = await fetch(`${baseUrl}/api/erp/fop3/config`, {
      method: 'PUT',
      headers: { ...baseHeaders, Authorization: `Bearer ${accountantToken}` },
      body: JSON.stringify({ taxSystem: 'SINGLE_TAX_3_3_WITH_VAT' }),
    });
    assert.equal(accCfgRes.status, 403);

    const ownerCfgRes = await fetch(`${baseUrl}/api/erp/fop3/config`, {
      method: 'PUT',
      headers: { ...baseHeaders, Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ taxSystem: 'SINGLE_TAX_3_3_WITH_VAT' }),
    });
    assert.equal(ownerCfgRes.status, 200);

    // 3. Z-report IBAN reconciliation is allowed for Accountant, blocked for Manager
    const mgrReconRes = await fetch(`${baseUrl}/api/erp/z-reports/${pendingZ.id}/reconcile`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        bankNetCreditedAmount: 9850,
        acquiringFeeAmount: 150,
        bankStatementDateIso: '2026-03-10',
      }),
    });
    assert.equal(mgrReconRes.status, 403);

    const expectedFee = Math.round(pendingZ.cardTerminalGross * 1.5) / 100;
    const expectedNet = Math.round((pendingZ.cardTerminalGross - expectedFee) * 100) / 100;
    const accReconRes = await fetch(`${baseUrl}/api/erp/z-reports/${pendingZ.id}/reconcile`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${accountantToken}` },
      body: JSON.stringify({
        bankNetCreditedAmount: expectedNet,
        acquiringFeeAmount: expectedFee,
        bankStatementDateIso: '2026-03-10',
      }),
    });
    assert.equal(accReconRes.status, 200);

    // 4. Tech loss > 3.0% is blocked for Manager (403) and allowed for Owner (200)
    const mgrLossRes = await fetch(`${baseUrl}/api/erp/tech-loss/${overNormLoss.id}/approve`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(mgrLossRes.status, 403);

    const ownerLossRes = await fetch(`${baseUrl}/api/erp/tech-loss/${overNormLoss.id}/approve`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(ownerLossRes.status, 200);
  });
});

test('Staff & Payroll RBAC enforces Owner/Manager access and isolates personal salary data', async () => {
  await withTestServer(async (baseUrl) => {
    const baseHeaders = {
      Origin: baseUrl,
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };

    const loginAs = async (employeeId: string): Promise<string> => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ selectedEmployeeId: employeeId, password: '' }),
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as { accessToken: string };
      return body.accessToken;
    };

    const ownerToken = await loginAs('emp-1'); // Власник
    const managerToken = await loginAs('emp-2'); // Керівник
    const cashierToken = await loginAs('emp-4'); // Касир

    // 1. Cashier cannot access /api/erp/staff/state, create employees, or edit monthly plans (403)
    const cashierStaffRes = await fetch(`${baseUrl}/api/erp/staff/state`, {
      headers: { ...baseHeaders, Authorization: `Bearer ${cashierToken}` },
    });
    assert.equal(cashierStaffRes.status, 403);

    const cashierPlanRes = await fetch(`${baseUrl}/api/erp/staff/plans/2026-12`, {
      method: 'PUT',
      headers: { ...baseHeaders, Authorization: `Bearer ${cashierToken}` },
      body: JSON.stringify({
        outletTargetsUah: {
          'Точка «Центр»': 100000,
          'Точка «Таїрова»': 100000,
          'Точка «Привоз»': 100000,
        },
      }),
    });
    assert.equal(cashierPlanRes.status, 403);

    // 2. Cashier CAN read strictly own payroll data via /api/erp/payroll/my (no coworker shifts leaked)
    const myPayrollRes = await fetch(`${baseUrl}/api/erp/payroll/my`, {
      headers: { ...baseHeaders, Authorization: `Bearer ${cashierToken}` },
    });
    assert.equal(myPayrollRes.status, 200);
    const myPayrollJson = (await myPayrollRes.json()) as {
      data: {
        employee: { employeeId: string; salaryConfig: { baseRateUah: number } };
        shiftRecords: Array<{ employeeId: string }>;
      };
    };
    assert.equal(myPayrollJson.data.employee.employeeId, 'emp-4');
    assert.ok(myPayrollJson.data.shiftRecords.length > 0);
    assert.ok(myPayrollJson.data.shiftRecords.every((s) => s.employeeId === 'emp-4'));

    // 3. Manager cannot create an Owner profile (403) or edit Owner (403)
    const mgrCreateOwner = await fetch(`${baseUrl}/api/erp/staff/employees`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        fullName: 'Фейк Власник',
        classId: 'owner',
        position: 'Власник',
        email: 'fake.owner@pinta.ua',
        phone: '+380 67 000 00 00',
        primaryOutlet: 'Офіс · Усі точки',
      }),
    });
    assert.equal(mgrCreateOwner.status, 403);

    const mgrEditOwner = await fetch(`${baseUrl}/api/erp/staff/employees/emp-1`, {
      method: 'PUT',
      headers: { ...baseHeaders, Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        salaryConfig: {
          baseRateUah: 1000,
          planBonusRateUah: 2000,
          shiftCommissionPct: 5,
          planScope: 'network',
        },
      }),
    });
    assert.equal(mgrEditOwner.status, 403);

    // 4. Manager CAN create a cashier with individual salary config (201) and update monthly plan (200)
    const mgrCreateCashier = await fetch(`${baseUrl}/api/erp/staff/employees`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        fullName: 'Світлана Кравчук',
        displayName: 'Світлана',
        classId: 'cashier',
        position: 'Касир-бармен (Привоз)',
        email: 'svitlana.kravchuk@pinta.ua',
        phone: '+380 67 555 44 33',
        primaryOutlet: 'Точка «Привоз»',
        assignedOutlet: 'Точка «Привоз»',
        salaryConfig: {
          baseRateUah: 14500,
          planBonusRateUah: 18500,
          shiftCommissionPct: 5,
          planScope: 'outlet',
        },
      }),
    });
    assert.equal(mgrCreateCashier.status, 201);
    const createdJson = (await mgrCreateCashier.json()) as {
      data: { employeeId: string; salaryConfig: { baseRateUah: number; planBonusRateUah: number } };
    };
    assert.equal(createdJson.data.salaryConfig.baseRateUah, 14500);
    assert.equal(createdJson.data.salaryConfig.planBonusRateUah, 18500);

    // 5. Validation blocks planBonusRateUah < baseRateUah (400)
    const invalidRateRes = await fetch(
      `${baseUrl}/api/erp/staff/employees/${createdJson.data.employeeId}`,
      {
        method: 'PUT',
        headers: { ...baseHeaders, Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({
          salaryConfig: {
            baseRateUah: 20000,
            planBonusRateUah: 15000,
            shiftCommissionPct: 5,
            planScope: 'outlet',
          },
        }),
      }
    );
    assert.equal(invalidRateRes.status, 400);

    // 6. Manager updates monthly plan for 2026-12 (200) and Owner sees updated state (200)
    const planUpdateRes = await fetch(`${baseUrl}/api/erp/staff/plans/2026-12`, {
      method: 'PUT',
      headers: { ...baseHeaders, Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        outletTargetsUah: {
          'Точка «Центр»': 190000,
          'Точка «Таїрова»': 150000,
          'Точка «Привоз»': 130000,
        },
        note: 'Оновлений план грудня',
      }),
    });
    assert.equal(planUpdateRes.status, 200);

    const ownerStaffRes = await fetch(`${baseUrl}/api/erp/staff/state`, {
      headers: { ...baseHeaders, Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(ownerStaffRes.status, 200);
    const ownerStaffJson = (await ownerStaffRes.json()) as {
      data: {
        employees: Array<{ employeeId: string }>;
        monthlyPlans: Array<{ monthIso: string; networkTargetCashUah: number }>;
      };
    };
    assert.ok(ownerStaffJson.data.employees.some((e) => e.employeeId === createdJson.data.employeeId));
    const decPlan = ownerStaffJson.data.monthlyPlans.find((p) => p.monthIso === '2026-12');
    assert.equal(decPlan?.networkTargetCashUah, 470000);
  });
});

test('Document Vault R2/WORM API enforces RBAC, magic-bytes validation, WORM delete protection, and Stage-2 ZIP/OCR prep', async () => {
  await withTestServer(async (baseUrl) => {
    const baseHeaders = {
      Origin: baseUrl,
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };

    const loginAs = async (employeeId: string): Promise<string> => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ selectedEmployeeId: employeeId, password: '' }),
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as { accessToken: string };
      return body.accessToken;
    };

    const ownerToken = await loginAs('emp-1'); // Власник
    const managerToken = await loginAs('emp-2'); // Керівник
    const warehouseToken = await loginAs('emp-3'); // Комірник
    const cashierCenterToken = await loginAs('emp-4'); // Касир Центр
    const accountantToken = await loginAs('emp-5'); // Бухгалтер

    // 1. Status endpoint reports Stage 1 & Stage 2 readiness
    const statusRes = await fetch(`${baseUrl}/api/vault/status`, {
      headers: { ...baseHeaders, Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      ok: boolean;
      data: { stage1Ready: boolean; stage2PrepReady: boolean; totalDocuments: number };
    };
    assert.equal(statusJson.data.stage1Ready, true);
    assert.equal(statusJson.data.stage2PrepReady, true);
    assert.ok(statusJson.data.totalDocuments >= 4);

    // 2. Cashier list is strictly scoped (no tax_report or bank, no other outlet Z-reports)
    const cashierDocsRes = await fetch(`${baseUrl}/api/vault/documents`, {
      headers: { ...baseHeaders, Authorization: `Bearer ${cashierCenterToken}` },
    });
    assert.equal(cashierDocsRes.status, 200);
    const cashierDocsJson = (await cashierDocsRes.json()) as {
      data: Array<{ id: string; docCategory: string; locationId: string }>;
    };
    assert.ok(
      cashierDocsJson.data.every(
        (d) =>
          d.docCategory !== 'tax_report' &&
          d.docCategory !== 'bank' &&
          (d.docCategory !== 'z_report' || d.locationId === 'center')
      )
    );

    // 3. Upload rejects spoofed PDF magic bytes (e.g., HTML masquerading as application/pdf)
    const spoofRes = await fetch(`${baseUrl}/api/vault/upload`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${accountantToken}` },
      body: JSON.stringify({
        docCategory: 'primary_496',
        docSubtype: 'supplier_invoice',
        title: 'Підроблений PDF',
        documentDateIso: '2026-03-11',
        locationId: 'warehouse',
        fileName: 'fake.pdf',
        mimeType: 'application/pdf',
        fileBase64: Buffer.from('<script>alert(1)</script>', 'utf8').toString('base64'),
      }),
    });
    assert.equal(spoofRes.status, 400);

    // 4. Warehouse keeper cannot upload to tax_report (403 RBAC)
    const whTaxRes = await fetch(`${baseUrl}/api/vault/upload`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${warehouseToken}` },
      body: JSON.stringify({
        docCategory: 'tax_report',
        docSubtype: 'single_tax_quarterly',
        title: 'Неавторизована декларація',
        documentDateIso: '2026-03-11',
        locationId: 'office',
        fileName: 'decl.xml',
        mimeType: 'application/xml',
        fileBase64: Buffer.from('<?xml version="1.0"?><DECLAR/>', 'utf8').toString('base64'),
      }),
    });
    assert.equal(whTaxRes.status, 403);

    // 5. Accountant uploads valid XML primary invoice with auto-OCR & WORM lock
    const sampleInvoiceXml = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice>
  <DocumentNumber>ВН-9942</DocumentNumber>
  <Date>2026-03-12</Date>
  <Supplier Name="ТОВ Одеська Пивоварня" EDRPOU="40192837"/>
  <Item UKTZED="2203 00 01 00" Qty="120"/>
  <TotalAmountUah>18450.00</TotalAmountUah>
</Invoice>`;

    const validUploadRes = await fetch(`${baseUrl}/api/vault/upload`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${accountantToken}` },
      body: JSON.stringify({
        docCategory: 'primary_496',
        docSubtype: 'supplier_invoice',
        title: 'Видаткова накладна ВН-9942',
        documentNumber: 'ВН-9942',
        documentDateIso: '2026-03-12',
        locationId: 'warehouse',
        counterpartyName: 'ТОВ Одеська Пивоварня',
        counterpartyEdrpou: '40192837',
        amountUah: 18450,
        fileName: 'VN-9942.xml',
        mimeType: 'application/xml',
        fileBase64: Buffer.from(sampleInvoiceXml, 'utf8').toString('base64'),
        runOcr: true,
      }),
    });
    assert.equal(validUploadRes.status, 201);
    const uploadedJson = (await validUploadRes.json()) as {
      data: {
        id: string;
        isWormLocked: boolean;
        ocrStatus: string;
        ocrExtracted?: { uktzedCodes: string[]; counterpartyEdrpou?: string };
      };
    };
    const docId = uploadedJson.data.id;
    assert.equal(uploadedJson.data.isWormLocked, true);
    assert.equal(uploadedJson.data.ocrStatus, 'completed');
    assert.equal(uploadedJson.data.ocrExtracted?.counterpartyEdrpou, '40192837');
    assert.ok(uploadedJson.data.ocrExtracted?.uktzedCodes.includes('2203000100'));

    // 6. Presigned URL generation + safe download with nosniff/CSP headers + audit trail
    const presignRes = await fetch(`${baseUrl}/api/vault/documents/${docId}/presign-download`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${accountantToken}` },
      body: JSON.stringify({ ttlSeconds: 120 }),
    });
    assert.equal(presignRes.status, 200);
    const presignJson = (await presignRes.json()) as {
      data: { url: string; expiresInSeconds: number };
    };
    assert.equal(presignJson.data.expiresInSeconds, 120);

    const downloadRes = await fetch(`${baseUrl}${presignJson.data.url}`);
    assert.equal(downloadRes.status, 200);
    assert.equal(downloadRes.headers.get('x-content-type-options'), 'nosniff');
    assert.match(downloadRes.headers.get('content-security-policy') ?? '', /default-src 'none'/);

    const tamperedDownloadRes = await fetch(`${baseUrl}${presignJson.data.url}tampered`);
    assert.equal(tamperedDownloadRes.status, 403);

    // 7. WORM deletion is strictly blocked (403 WORM_IMMUTABLE_RETENTION) even for Owner
    const deleteDocRes = await fetch(`${baseUrl}/api/vault/documents/${docId}`, {
      method: 'DELETE',
      headers: { ...baseHeaders, Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(deleteDocRes.status, 403);
    const deleteDocJson = (await deleteDocRes.json()) as {
      code?: string;
      error?: string;
      message?: string;
    };
    assert.equal(deleteDocJson.code ?? deleteDocJson.error, 'WORM_IMMUTABLE_RETENTION');

    // 8. Stage-2 DPS 10-second ZIP bundle: Manager blocked (403), Cashier allowed for own outlet
    const mgrBundleRes = await fetch(`${baseUrl}/api/vault/dps-bundle`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        locationId: 'center',
        fromIso: '2026-01-01',
        toIso: '2026-12-31',
      }),
    });
    assert.equal(mgrBundleRes.status, 403);

    const cashierBundleRes = await fetch(`${baseUrl}/api/vault/dps-bundle`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${cashierCenterToken}` },
      body: JSON.stringify({
        locationId: 'tairova', // Cashier cannot inspect other outlet — server enforces center or rejects
        fromIso: '2026-01-01',
        toIso: '2026-12-31',
      }),
    });
    assert.equal(cashierBundleRes.status, 403);

    const validBundleRes = await fetch(`${baseUrl}/api/vault/dps-bundle`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${cashierCenterToken}` },
      body: JSON.stringify({
        locationId: 'center',
        fromIso: '2026-01-01',
        toIso: '2026-12-31',
      }),
    });
    assert.equal(validBundleRes.status, 200);
    const bundleJson = (await validBundleRes.json()) as {
      data: { downloadUrl: string; docsIncluded: number; bundleSha256: string };
    };
    assert.ok(bundleJson.data.docsIncluded >= 3);
    assert.equal(bundleJson.data.bundleSha256.length, 64);

    const zipRes = await fetch(`${baseUrl}${bundleJson.data.downloadUrl}`);
    assert.equal(zipRes.status, 200);
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    // PKZIP local header signature PK\x03\x04
    assert.equal(zipBuf.subarray(0, 4).toString('hex'), '504b0304');
    assert.ok(zipBuf.toString('utf8').includes('00_INDEX_MANIFEST.json'));
  });
});

test('GET /api/catalog/products falls back cleanly to CSV catalog when DATABASE_URL is unreachable', async () => {
  await withTestServer(async (baseUrl) => {
    const prevDbUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://user:pass@127.0.0.1:1/pinta_unavailable?sslmode=disable';
    const baseHeaders = {
      Origin: baseUrl,
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ selectedEmployeeId: 'emp-1', password: '' }),
      });
      assert.equal(loginRes.status, 200);
      const loginJson = (await loginRes.json()) as { accessToken: string };

      const catalogRes = await fetch(`${baseUrl}/api/catalog/products?limit=25`, {
        headers: {
          ...baseHeaders,
          Authorization: `Bearer ${loginJson.accessToken}`,
        },
      });
      assert.equal(catalogRes.status, 200);
      const catalogJson = (await catalogRes.json()) as {
        ok: boolean;
        source: string;
        total: number;
        rows: unknown[];
        notice?: string;
      };
      assert.equal(catalogJson.ok, true);
      assert.equal(catalogJson.source, 'csv-fallback');
      assert.equal(catalogJson.rows.length, 25);
      assert.ok(catalogJson.total >= 1000);
      assert.ok(typeof catalogJson.notice === 'string' && catalogJson.notice.length > 0);
    } finally {
      if (prevDbUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = prevDbUrl;
      }
    }
  });
});

test('Discount System RBAC strictly limits configuration to Owner & Manager while allowing Cashier POS lookup', async () => {
  await withTestServer(async (baseUrl) => {
    const baseHeaders = {
      Origin: baseUrl,
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };

    const loginAs = async (employeeId: string): Promise<string> => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ selectedEmployeeId: employeeId, password: '' }),
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as { accessToken: string };
      return body.accessToken;
    };

    const ownerToken = await loginAs('emp-1'); // Власник
    const managerToken = await loginAs('emp-2'); // Керівник
    const warehouseToken = await loginAs('emp-3'); // Комірник
    const cashierCenterToken = await loginAs('emp-4'); // Касир (Центр)
    const accountantToken = await loginAs('emp-5'); // Бухгалтер

    // 1. Cashier, Warehouse Keeper, and Accountant CANNOT create/delete outlets, rules, or cards (403)
    for (const [roleName, token] of [
      ['cashier', cashierCenterToken],
      ['warehouse', warehouseToken],
      ['accountant', accountantToken],
    ] as const) {
      const addOutletRes = await fetch(`${baseUrl}/api/erp/discounts/outlets`, {
        method: 'POST',
        headers: { ...baseHeaders, Authorization: `Bearer ${token}` },
        body: JSON.stringify({ outletName: `Точка «Тест-${roleName}»` }),
      });
      assert.equal(addOutletRes.status, 403, `${roleName} must get 403 on add outlet`);

      const addRuleRes = await fetch(`${baseUrl}/api/erp/discounts/rules`, {
        method: 'POST',
        headers: { ...baseHeaders, Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          outletId: 'disc-outlet-center',
          title: 'Заборонений дисконт',
          discountPercent: 10,
          categories: ['Пиво розливне'],
        }),
      });
      assert.equal(addRuleRes.status, 403, `${roleName} must get 403 on add rule`);

      const delRuleRes = await fetch(`${baseUrl}/api/erp/discounts/rules/drule-center-beer`, {
        method: 'DELETE',
        headers: { ...baseHeaders, Authorization: `Bearer ${token}` },
      });
      assert.equal(delRuleRes.status, 403, `${roleName} must get 403 on delete rule`);

      const addCardRes = await fetch(`${baseUrl}/api/erp/discounts/cards`, {
        method: 'POST',
        headers: { ...baseHeaders, Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          holderName: 'Неавторизований',
          phone: '+380 67 000 11 22',
          cardNumber: 'ПК-9001',
          barcode: '2900009001001',
        }),
      });
      assert.equal(addCardRes.status, 403, `${roleName} must get 403 on add card`);
    }

    // 2. Warehouse keeper & Accountant receive 403 on GET /api/erp/discounts and lookup
    for (const token of [warehouseToken, accountantToken]) {
      const getRes = await fetch(`${baseUrl}/api/erp/discounts`, {
        headers: { ...baseHeaders, Authorization: `Bearer ${token}` },
      });
      assert.equal(getRes.status, 403);
    }

    // 3. Manager & Owner CAN add an outlet, add a category discount rule, add a card, and delete a discount rule
    const createOutletRes = await fetch(`${baseUrl}/api/erp/discounts/outlets`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        outletName: 'Точка «Аркадія»',
        address: 'м. Одеса, вул. Генуезька, 24',
      }),
    });
    assert.equal(createOutletRes.status, 201);
    const createdOutletJson = (await createOutletRes.json()) as {
      data: { id: string; outletName: string };
    };

    const createRuleRes = await fetch(`${baseUrl}/api/erp/discounts/rules`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        outletId: createdOutletJson.data.id,
        title: 'Пляжний вікенд -15% на рибу і чипси',
        discountPercent: 15,
        categories: ['Риба', 'Чипси'],
        identificationModes: ['card', 'barcode', 'phone'],
        minReceiptAmountUah: 300,
      }),
    });
    assert.equal(createRuleRes.status, 201);
    const createdRuleJson = (await createRuleRes.json()) as {
      data: { id: string; discountPercent: number; categories: string[] };
    };
    assert.equal(createdRuleJson.data.discountPercent, 15);
    assert.deepEqual(createdRuleJson.data.categories, ['Риба', 'Чипси']);

    // 4. Cashier CAN fetch scoped discounts and look up guest by phone / barcode / card
    const cashierListRes = await fetch(`${baseUrl}/api/erp/discounts`, {
      headers: { ...baseHeaders, Authorization: `Bearer ${cashierCenterToken}` },
    });
    assert.equal(cashierListRes.status, 200);
    const cashierListJson = (await cashierListRes.json()) as {
      data: {
        outlets: Array<{ outletName: string }>;
        rules: Array<{ outletName: string }>;
      };
    };
    assert.ok(cashierListJson.data.outlets.every((o) => o.outletName === 'Точка «Центр»'));
    assert.ok(cashierListJson.data.rules.every((r) => r.outletName === 'Точка «Центр»'));

    const lookupRes = await fetch(`${baseUrl}/api/erp/discounts/lookup`, {
      method: 'POST',
      headers: { ...baseHeaders, Authorization: `Bearer ${cashierCenterToken}` },
      body: JSON.stringify({ query: '0677181463', outlet: 'Точка «Таїрова»' }),
    });
    assert.equal(lookupRes.status, 200);
    const lookupJson = (await lookupRes.json()) as {
      data: { found: boolean; matchedBy: string; outletName: string };
    };
    assert.equal(lookupJson.data.found, true);
    assert.equal(lookupJson.data.matchedBy, 'phone');
    // Server locks cashier lookup outlet to their assignedOutlet ('Точка «Центр»')
    assert.equal(lookupJson.data.outletName, 'Точка «Центр»');

    // 5. Owner deletes the newly created discount rule («Видалити дисконт»)
    const ownerDelRuleRes = await fetch(
      `${baseUrl}/api/erp/discounts/rules/${createdRuleJson.data.id}`,
      {
        method: 'DELETE',
        headers: { ...baseHeaders, Authorization: `Bearer ${ownerToken}` },
      }
    );
    assert.equal(ownerDelRuleRes.status, 200);
  });
});

test('resolveR2Config safely rejects malformed R2 credential lengths (e.g. 53-char token) and strips surrounding quotes', () => {
  const prevEndpoint = process.env.R2_ENDPOINT;
  const prevKey = process.env.R2_ACCESS_KEY_ID;
  const prevSecret = process.env.R2_SECRET_ACCESS_KEY;
  const prevBucket = process.env.R2_WORM_BUCKET;

  try {
    process.env.R2_ENDPOINT = 'https://example-account.r2.cloudflarestorage.com/pkk';
    process.env.R2_WORM_BUCKET = 'pkk';

    // 1. 53-char Cloudflare API Token value pasted into R2_ACCESS_KEY_ID
    process.env.R2_ACCESS_KEY_ID = 'x'.repeat(53);
    process.env.R2_SECRET_ACCESS_KEY = 'y'.repeat(64);
    const bad53 = resolveR2Config();
    assert.equal(bad53.configured, false);
    assert.match(bad53.configError ?? '', /53/);
    assert.match(bad53.configError ?? '', /32/);

    // 2. Wrong secret length
    process.env.R2_ACCESS_KEY_ID = 'a'.repeat(32);
    process.env.R2_SECRET_ACCESS_KEY = 'b'.repeat(20);
    const badSecret = resolveR2Config();
    assert.equal(badSecret.configured, false);
    assert.match(badSecret.configError ?? '', /64/);

    // 3. Valid 32-char Access Key ID & 64-char Secret Access Key wrapped in quotes
    process.env.R2_ACCESS_KEY_ID = `"${'a'.repeat(32)}"`;
    process.env.R2_SECRET_ACCESS_KEY = `'${'b'.repeat(64)}'`;
    const valid = resolveR2Config();
    assert.equal(valid.configured, true);
    assert.equal(valid.configError, undefined);
    assert.equal(valid.endpoint, 'https://example-account.r2.cloudflarestorage.com');
    assert.equal(valid.accessKeyId?.length, 32);
    assert.equal(valid.secretAccessKey?.length, 64);
  } finally {
    if (prevEndpoint === undefined) delete process.env.R2_ENDPOINT;
    else process.env.R2_ENDPOINT = prevEndpoint;
    if (prevKey === undefined) delete process.env.R2_ACCESS_KEY_ID;
    else process.env.R2_ACCESS_KEY_ID = prevKey;
    if (prevSecret === undefined) delete process.env.R2_SECRET_ACCESS_KEY;
    else process.env.R2_SECRET_ACCESS_KEY = prevSecret;
    if (prevBucket === undefined) delete process.env.R2_WORM_BUCKET;
    else process.env.R2_WORM_BUCKET = prevBucket;
  }
});





