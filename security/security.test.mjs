import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { installSecurity } from './index.ts';
import { hashPassword, parseAccounts } from './accounts.ts';

const actor = { employeeId: 'emp-4', displayName: 'Ірина' };
const password = 'test-only-do-not-deploy';
const account = { ...actor, hash: await hashPassword(password) };
const env = { PPK_SECURITY: 'enabled', PPK_ACCOUNTS: JSON.stringify([account]), PPK_ORIGIN: 'https://test.invalid' };

test('accounts need no role or outlet and ignore older metadata', () => {
  for (const extra of [{}, { classId: 'cashier' }, { classId: 'cashier', assignedOutlet: 'Точка «Центр»' }]) {
    const accounts = parseAccounts(JSON.stringify([{ ...account, ...extra }]));
    assert.deepEqual(accounts.get(actor.employeeId), account);
  }
});
test('repeat login rotates only the current session and revokes its old token', async t => {
  const { call, login, useCookie } = await fixture(t);
  const old = await login();
  const current = await login();
  assert.notEqual(current, old);
  useCookie(old);
  assert.equal((await call('security/me')).status, 401);
  useCookie(current);
  assert.equal((await call('security/me')).status, 200);
});
test('invalid config cannot silently enable demo', () => {
  for (const fields of [{ PPK_SECURITY:'typo' }, { PPK_ORIGIN:'http://test.invalid' }, { PPK_ACCOUNTS:'[]' }])
    assert.throws(() => installSecurity(express(), { ...env, ...fields }));
  assert.throws(() => parseAccounts(JSON.stringify([account, account])));
  assert.throws(() => parseAccounts(JSON.stringify([{ ...account, displayName: '' }])));
});
async function fixture(t, config = env) {
  let clock = 0;
  const app = express();
  installSecurity(app, config, () => clock);
  app.use(express.json());
  app.get('/api/ai/status', (_, res) => res.json({ ok:true }));
  app.post('/api/assistant/chat', (req, res) => res.json(res.locals.trustedContext ?? req.body.userContext));
  app.get('/api/new', (_, res) => res.sendStatus(200));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  let cookie = '';
  async function call(path, body, origin = env.PPK_ORIGIN) {
    return fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method: body ? 'POST' : 'GET', headers: { origin, cookie, 'Content-Type':'application/json' },
      body: JSON.stringify(body),
    });
  }
  async function login() {
    const r = await call('security/login', { employeeId: actor.employeeId, password });
    assert.deepEqual(await r.json(), actor);
    const header = r.headers.get('set-cookie');
    for (const part of ['HttpOnly','SameSite=Strict','Secure','__Host-ppk=']) assert.ok(header.includes(part));
    assert.doesNotMatch(header, /(?:Max-Age|Expires)=/i);
    cookie = header.split(';')[0];
    return cookie;
  }
  return { call, login, advanceDay: () => clock += 86_400_000, useCookie: value => { cookie = value; } };
}
test('demo remains accessible without config', async t => {
  const { call } = await fixture(t, {});
  assert.equal((await call('ai/status')).status, 200);
});
test('requires login and correct origin', async t => {
  const { call } = await fixture(t);
  assert.equal((await call('ai/status')).status, 401);
  assert.equal((await call('assistant/chat', {})).status, 401);
  assert.equal((await call('security/login', {}, 'https://other.invalid')).status, 403);
  assert.equal((await call('security/login', { employeeId: actor.employeeId, password:'wrong' })).status, 401);
});
test('server context overrides client, denies new API paths, logout revokes cookie', async t => {
  const { call, login } = await fixture(t);
  await login();
  assert.deepEqual(await (await call('security/me')).json(), actor);
  assert.equal((await call('new')).status, 403);
  const result = await call('assistant/chat', { userContext:{ role:'owner', outlet:'Інша точка' } });
  assert.deepEqual(await result.json(), { name:'Ірина' });
  assert.equal((await call('security/logout', {})).status, 204);
  assert.equal((await call('security/me')).status, 401);
});
test('no time-based logout, including after a full day', async t => {
  const { call, login, advanceDay } = await fixture(t);
  await login();
  advanceDay();
  assert.equal((await call('ai/status')).status, 200);
  assert.deepEqual(await (await call('security/me')).json(), actor);
});
test('login attempts are limited', async t => {
  const { call } = await fixture(t);
  for(let i=0;i<10;i++) assert.equal((await call('security/login',{employeeId:'missing',password})).status,401);
  assert.equal((await call('security/login',{employeeId:'missing',password})).status,429);
});
