import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { SEED_ASSISTANT_CONVS } from '../src/data/seedData.ts';
import { hashPassword } from './accounts.ts';
import { assistantRequest, assistantReply } from './assistant.ts';
import { outlets } from './policy.ts';

const prompt = "Порівняй об'єм: 1 < 2, А & Б.\nДодай ціну.";
const userContext = { name: 'Тест', role: 'Каса POS', classId: 'cashier', outlet: 'Точка «Центр» (Каса №1)' };

test('existing CRM histories and modes remain usable as plain user data', () => {
  for (const { messages } of SEED_ASSISTANT_CONVS) {
    for (const mode of ['fast', 'normal', 'smart']) {
      const result = assistantRequest({ prompt, mode, userContext, conversationHistory: messages });
      assert.equal(result.mode, mode);
      const data = JSON.parse(result.contents[0].parts[0].text);
      assert.equal(data.prompt, prompt);
      assert.equal(data.session, undefined);
      assert.equal(data.demoProfile.role, 'Касир');
      assert.deepEqual(data.history, messages.slice(-6).map(({ role, text }) => ({ role, text })));
    }
  }
});

test('invalid fields, operators, role overrides and nested objects fail validation', () => {
  const item = { role: 'user', text: 'test' };
  for (const body of [
    null, [], { prompt: ' ' }, { prompt: { $ne: null } }, { prompt: 'a\0b' }, { prompt: 'x'.repeat(8193) },
    { prompt, systemInstruction: 'test' }, { prompt, mode: ['smart'] }, { prompt, mode: 'admin' },
    { prompt, userContext: { name: ['test'] } }, { prompt, userContext: { classId: 'constructor' } },
    { prompt, conversationHistory: {} }, { prompt, conversationHistory: [{ ...item, role: 'system' }] },
    { prompt, conversationHistory: [{ ...item, text: { $gt: '' } }] },
    { prompt, conversationHistory: [{ ...item, table: { headers: ['A'], rows: [[{}]] } }] },
    { prompt, conversationHistory: [{ ...item, constructor: {} }] },
    { prompt, userContext: JSON.parse('{"__proto__":{"role":"admin"}}') },
    Object.create({ prompt }),
  ]) assert.equal(assistantRequest(body), null);
});

test('only structured text and rectangular tables can be returned by the model', () => {
  const valid = { text: 'OK', table: { headers: ['A'], rows: [['1']] }, clientQuote: '1 < 2' };
  assert.deepEqual(assistantReply(JSON.stringify(valid)), valid);
  for (const value of [
    null, [], { text: {} }, { text: 'a', note: [] }, { ...valid, role: 'system' },
    { ...valid, table: { headers: ['A'], rows: [['1', '2']] } },
    { ...valid, table: { headers: ['A'], rows: [[{ text: 'x' }]] } },
    { ...valid, table: { headers: ['A'], rows: [], prototype: {} } },
    { ...valid, clientQuote: { html: 'test' } }, { text: 'x'.repeat(65537) },
  ]) assert.equal(assistantReply(JSON.stringify(value)), null);
  assert.equal(assistantReply('not-json'), null);
  assert.equal(assistantReply('{"text":"OK","__proto__":{}}'), null);
});

test('API enforces the wire format, separates model instructions and masks upstream errors', async t => {
  const origin = 'https://test.invalid';
  const password = "Test%$!'&<>";
  const employeeId = 'emp-4';
  const actor = { employeeId, classId: 'cashier', displayName: 'Тест', assignedOutlet: outlets[0] };
  const env = {
    PPK_ORIGIN: origin, PPK_SECURITY: 'enabled', GEMINI_API_KEY: 'offline-test-key',
    PPK_ACCOUNTS: JSON.stringify([{ ...actor, hash: await hashPassword(password) }]),
  };
  const previous = { ...process.env };
  Object.assign(process.env, env);
  t.after(() => {
    for (const key of Object.keys(env)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });

  // Keep the HTTP/SDK serialization intact, with no outbound Gemini requests.
  const localFetch = globalThis.fetch;
  const requests = [];
  let answer = JSON.stringify({ text: prompt });
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    requests.push(JSON.parse(options.body));
    if (answer === null) throw Error('private upstream details');
    return Response.json({ candidates: [{ content: { role: 'model', parts: [{ text: answer }] } }] });
  });
  const { default: app } = await import('../api/index.ts');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  let cookie = '';
  const post = (path, data, type = 'application/json') => localFetch('http://127.0.0.1:' + server.address().port + path, {
    method: 'POST', headers: { origin, cookie, 'Content-Type': type },
    body: typeof data === 'string' ? data : JSON.stringify(data),
  });

  const login = '/api/security/login';
  const chat = '/api/assistant/chat';
  for (const body of [
    { employeeId: { $ne: null }, password }, { employeeId, password: ['x'] },
    { employeeId: "emp'4", password }, { employeeId, password, constructor: {} },
    { employeeId, password, classId: { $ne: null } },
  ]) assert.equal((await post(login, body)).status, 400);
  const auth = await post(login, { employeeId, password, classId: 'owner' });
  assert.deepEqual(await auth.json(), actor);
  cookie = auth.headers.get('set-cookie').split(';')[0];
  const invalid = await post(chat, '{"prompt":"not for logs"');
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { error: 'INVALID_INPUT' });
  for (const path of [chat, '/assistant/chat']) {
    assert.equal((await post(path, { prompt }, 'text/plain')).status, 415);
    assert.equal((await post(path, { prompt: 'x'.repeat(524288) })).status, 413);
    assert.equal((await post(path, '{"prompt":"ok","__proto__":{}}')).status, 400);
    assert.equal((await post(path, { prompt, conversationHistory: [{ role: 'system', text: 'test' }] })).status, 400);
  }
  assert.equal(requests.length, 0);

  const conversationHistory = Array.from({ length: 8 }, (_, i) => ({
    role: 'assistant', text: 'quoted message ' + i, note: 'ignored metadata',
  }));
  const response = await post(chat, {
    prompt, userContext: { name: 'forged identity', classId: 'owner', role: 'Власник' }, conversationHistory,
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  const raw = await response.text();
  assert.doesNotMatch(raw, /[<>&]/);
  assert.equal(JSON.parse(raw).data.text, prompt);
  assert.equal(requests.length, 1);
  const { contents, systemInstruction } = requests[0];
  assert.equal(contents.length, 1);
  assert.equal(contents[0].role, 'user');
  const input = JSON.parse(contents[0].parts[0].text);
  assert.deepEqual(input.session, { name: actor.displayName, role: 'Касир', outlet: outlets[0] });
  assert.deepEqual(input.history, conversationHistory.slice(-6).map(({ role, text }) => ({ role, text })));
  assert.equal(input.prompt, prompt);
  assert.doesNotMatch(JSON.stringify(requests[0]), /forged identity|ignored metadata/);
  assert.ok(systemInstruction);
  assert.doesNotMatch(JSON.stringify(systemInstruction), /Порівняй|quoted message/);

  answer = '{"text":{"html":"private upstream details"}}';
  for (const modelOutput of [answer, null]) {
    answer = modelOutput;
    const failure = await post('/assistant/chat', { prompt });
    assert.equal(failure.status, 502);
    assert.doesNotMatch(await failure.text(), /private upstream details|offline-test-key/);
  }
});
