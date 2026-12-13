import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { installSecurity } from './index.ts';
import { hashPassword, parseAccounts } from './accounts.ts';
import { can, outlets } from './policy.ts';

const actor = { employeeId: 'emp-4', classId: 'cashier', displayName: 'Ірина', assignedOutlet: outlets[0] };
const password = 'test-only-do-not-deploy';
const account = { ...actor, hash: await hashPassword(password) };
const env = { PPK_SECURITY: 'enabled', PPK_ACCOUNTS: JSON.stringify([account]), PPK_ORIGIN: 'https://test.invalid' };

test('cashier may sell only at the assigned outlet', () => {
  for (const point of outlets) assert.equal(can(actor, 'pos.sell', point), point === outlets[0]);
  assert.equal(can(actor, 'pos.sell'), false);
  assert.equal(can(actor, 'finance.read'), false);
  assert.equal(can(actor, 'roles.manage'), false);
  assert.equal(can(actor, 'unknown'), false);
});
test('separate warehouse, accountant and owner permissions', () => {
  const staff = classId => ({ employeeId: 'staff', displayName: 'Staff', classId });
  assert.equal(can(staff('owner'), 'roles.manage'), true);
  assert.equal(can(staff('accountant'), 'finance.read'), true);
  assert.equal(can(staff('accountant'), 'pos.sell', outlets[0]), false);
  assert.equal(can(staff('warehouse_keeper'), 'stock.dispatch', outlets[1]), true);
  assert.equal(can(staff('warehouse_keeper'), 'finance.read'), false);
});
test('invalid config cannot silently enable demo', () => {
  for (const fields of [{ PPK_SECURITY:'typo' }, { PPK_ORIGIN:'http://test.invalid' }, { PPK_ACCOUNTS:'[]' }])
    assert.throws(() => installSecurity(express(), { ...env, ...fields }));
  assert.throws(() => parseAccounts(JSON.stringify([account, account])));
  assert.throws(() => parseAccounts(JSON.stringify([{ ...account, assignedOutlet: undefined }])));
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
    const r = await call('security/login', { employeeId: actor.employeeId, password, classId:'owner' });
    assert.deepEqual(await r.json(), actor);
    const header = r.headers.get('set-cookie');
    for (const part of ['HttpOnly','SameSite=Strict','Secure','__Host-ppk=']) assert.ok(header.includes(part));
    cookie = header.split(';')[0];
  }
  return { call, login, expire: () => clock += 8 * 3600000 };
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
  const result = await call('assistant/chat', { userContext:{ role:'owner', outlet:outlets[1] } });
  assert.deepEqual(await result.json(), { role:'Касир', outlet:outlets[0], name:'Ірина' });
  assert.equal((await call('security/logout', {})).status, 204);
  assert.equal((await call('security/me')).status, 401);
});
test('session expires', async t => {
  const { call, login, expire } = await fixture(t);
  await login();
  expire();
  assert.equal((await call('ai/status')).status, 401);
});
test('login attempts are limited', async t => {
  const { call } = await fixture(t);
  for(let i=0;i<10;i++) assert.equal((await call('security/login',{employeeId:'missing',password})).status,401);
  assert.equal((await call('security/login',{employeeId:'missing',password})).status,429);
});
