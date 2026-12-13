// Run from the project root, after npm run build. No Gemini requests.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { hashPassword } from './accounts.ts';
import { outlets } from './policy.ts';

const port = 41000 + Math.floor(Math.random() * 8000);
const origin = 'http://127.0.0.1:' + port;
const password = randomBytes(24).toString('hex');
const employeeId = 'smoke-test';
const account = { employeeId, classId: 'cashier', displayName: 'Test', assignedOutlet: outlets[0], hash: await hashPassword(password) };
const child = spawn(process.execPath, ['server.ts'], {
  env: { ...process.env, NODE_ENV: 'production', PORT: String(port), PPK_SECURITY: 'enabled',
    PPK_ORIGIN: origin, PPK_ACCOUNTS: JSON.stringify([account]) },
  stdio: ['ignore', 'pipe', 'inherit'],
});
let ready = false;
child.stdout.on('data', data => { if (data.toString().includes('Server listening')) ready = true; });
try {
  for (let i = 0; !ready && child.exitCode === null && i < 150; i++) await delay(100);
  assert.ok(ready, 'server.ts did not start');
  let cookie = '';
  async function check(path, status, body) {
    const result = await fetch(origin + '/api/' + path, {
      method: body ? 'POST' : 'GET', headers: { origin, cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(10000)
    });
    assert.equal(result.status, status, path);
    return result;
  }
  await check('ai/status', 401);
  await check('assistant/chat', 401, {});
  async function aliases(status, chatStatus) {
    const headers = { origin, cookie, 'Content-Type': 'application/json' };
    assert.equal((await fetch(origin + '/ai/status', { headers })).status, status);
    assert.equal((await fetch(origin + '/assistant/chat', { method: 'POST', headers, body: '{}' })).status, chatStatus);
  }
  await aliases(401, 401);
  await check('security/login', 413, { employeeId, password: 'a'.repeat(4096) });
  await check('security/login', 400, { employeeId: { $ne: null }, password });
  const auth = await check('security/login', 200, { employeeId, password });
  cookie = auth.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await check('security/me', 200)).json()).assignedOutlet, outlets[0]);
  await check('ai/status', 200);
  await aliases(200, 400);
  await check('assistant/chat', 400, {});
  await check('assistant/chat', 400, { prompt: 'test', userContext: { role: {} } });
  await check('assistant/chat', 413, { prompt: 'x'.repeat(512 * 1024) });
  await check('security/logout', 204, {});
  await check('ai/status', 401);
  await aliases(401, 401);
  console.log('OK: server.ts login, role context, API access, logout');
} finally {
  child.kill();
}
