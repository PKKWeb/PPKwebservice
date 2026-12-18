import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { createApiApp } from './index.ts';
import { attachTeamChatWebSocket, TeamChatService } from './teamChat.ts';
import {
  clearRevokedSessionsForTest,
  EmployeeAuthService,
  LoginRateLimiter,
} from '../security/index.ts';
import type { TeamChatServerEvent } from '../src/types/teamChat.ts';

async function withTeamChatServer(
  run: (ctx: { baseUrl: string; wsBaseUrl: string; origin: string }) => Promise<void>
): Promise<void> {
  clearRevokedSessionsForTest();
  const authService = new EmployeeAuthService({
    rateLimiter: new LoginRateLimiter({ maxAttempts: 20, windowMs: 60_000, lockoutMs: 60_000 }),
  });
  const teamChatService = new TeamChatService({ enablePostgres: false });
  const app = createApiApp({ authService, teamChatService });

  const server = http.createServer(app);
  attachTeamChatWebSocket(server, teamChatService);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${port}`;
  const wsBaseUrl = `ws://127.0.0.1:${port}`;

  try {
    await run({ baseUrl: origin, wsBaseUrl, origin });
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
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
  assert.equal(res.status, 200, `Expected 200 login for ${employeeId}`);
  const setCookie = res.headers.get('set-cookie');
  assert.ok(setCookie, `Expected Set-Cookie for ${employeeId}`);
  return setCookie.split(';')[0];
}

function connectWsClient(
  wsBaseUrl: string,
  origin: string,
  cookie: string
): Promise<{
  ws: WebSocket;
  events: TeamChatServerEvent[];
  waitForEvent: (
    predicate: (ev: TeamChatServerEvent) => boolean,
    timeoutMs?: number
  ) => Promise<TeamChatServerEvent>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}/ws/team-chat`, {
      headers: {
        Origin: origin,
        Cookie: cookie,
      },
    });
    const events: TeamChatServerEvent[] = [];
    const waiters: Array<{
      predicate: (ev: TeamChatServerEvent) => boolean;
      resolve: (ev: TeamChatServerEvent) => void;
    }> = [];

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString('utf8')) as TeamChatServerEvent;
        events.push(parsed);
        for (let i = waiters.length - 1; i >= 0; i -= 1) {
          if (waiters[i].predicate(parsed)) {
            const w = waiters[i];
            waiters.splice(i, 1);
            w.resolve(parsed);
          }
        }
      } catch {
        // Ignore malformed
      }
    });

    const waitForEvent = (
      predicate: (ev: TeamChatServerEvent) => boolean,
      timeoutMs = 3000
    ): Promise<TeamChatServerEvent> => {
      const existing = events.find(predicate);
      if (existing) return Promise.resolve(existing);
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          rej(new Error(`Timed out waiting for WS event after ${timeoutMs}ms`));
        }, timeoutMs);
        waiters.push({
          predicate,
          resolve: (ev) => {
            clearTimeout(timer);
            res(ev);
          },
        });
      });
    };

    ws.once('open', () => resolve({ ws, events, waitForEvent }));
    ws.once('error', (err) => reject(err));
  });
}

test('Team chat rejects unauthenticated API and WebSocket connections and cross-origin WS upgrades', async () => {
  await withTeamChatServer(async ({ baseUrl, wsBaseUrl, origin }) => {
    // Unauthenticated REST bootstrap
    const unauthRes = await fetch(`${baseUrl}/api/team-chat/bootstrap`);
    assert.equal(unauthRes.status, 401);

    // Unauthenticated WebSocket upgrade -> 401
    await assert.rejects(async () => {
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(`${wsBaseUrl}/ws/team-chat`, {
          headers: { Origin: origin },
        });
        ws.once('open', () => resolve());
        ws.once('error', (err) => reject(err));
      });
    });

    // Cross-origin WebSocket upgrade -> 403 even with valid cookie
    const emp1Cookie = await loginEmployee(baseUrl, 'emp-1');
    await assert.rejects(async () => {
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(`${wsBaseUrl}/ws/team-chat`, {
          headers: {
            Origin: 'https://evil.example.com',
            Cookie: emp1Cookie,
          },
        });
        ws.once('open', () => resolve());
        ws.once('error', (err) => reject(err));
      });
    });
  });
});

test('Real-time multi-user team chat: presence, broadcast, edit/delete auth, read receipts, channel creation, and strict DM isolation', async () => {
  await withTeamChatServer(async ({ baseUrl, wsBaseUrl, origin }) => {
    const cookie1 = await loginEmployee(baseUrl, 'emp-1'); // Даніїл
    const cookie4 = await loginEmployee(baseUrl, 'emp-4'); // Олександр Мороз
    const cookie6 = await loginEmployee(baseUrl, 'emp-6'); // Аліна Кравченко

    const client1 = await connectWsClient(wsBaseUrl, origin, cookie1);
    const client4 = await connectWsClient(wsBaseUrl, origin, cookie4);

    try {
      // Presence update includes both emp-1 and emp-4
      const presenceEv = await client1.waitForEvent(
        (ev) =>
          ev.type === 'presence:update' &&
          ev.onlineEmployeeIds.includes('emp-1') &&
          ev.onlineEmployeeIds.includes('emp-4')
      );
      assert.equal(presenceEv.type, 'presence:update');

      // emp-1 sends message to #Загальний чат -> emp-4 receives it in real time over WebSocket
      const sendRes = await fetch(`${baseUrl}/api/team-chat/channels/team-general/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          'X-Requested-With': 'XMLHttpRequest',
          Cookie: cookie1,
        },
        body: JSON.stringify({ text: 'Зміна відкрита, всім гарного дня!' }),
      });
      assert.equal(sendRes.status, 201);
      const sendJson = (await sendRes.json()) as { ok: boolean; data: { id: string; senderEmployeeId: string } };
      assert.equal(sendJson.ok, true);
      assert.equal(sendJson.data.senderEmployeeId, 'emp-1');

      const createdEv = await client4.waitForEvent(
        (ev) => ev.type === 'message:created' && ev.message.id === sendJson.data.id
      );
      assert.equal(createdEv.type, 'message:created');

      // emp-4 marks channel read -> emp-1 receives channel:read
      const readRes = await fetch(`${baseUrl}/api/team-chat/channels/team-general/read`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          'X-Requested-With': 'XMLHttpRequest',
          Cookie: cookie4,
        },
        body: JSON.stringify({}),
      });
      assert.equal(readRes.status, 200);
      await client1.waitForEvent(
        (ev) => ev.type === 'channel:read' && ev.channelId === 'team-general' && ev.employeeId === 'emp-4'
      );

      // Authorization check: emp-4 CANNOT edit emp-1's message (403)
      const forbiddenEdit = await fetch(
        `${baseUrl}/api/team-chat/channels/team-general/messages/${sendJson.data.id}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Origin: origin,
            'X-Requested-With': 'XMLHttpRequest',
            Cookie: cookie4,
          },
          body: JSON.stringify({ text: 'Спроба підміни' }),
        }
      );
      assert.equal(forbiddenEdit.status, 403);

      // emp-1 edits own message -> emp-4 receives message:updated
      const editRes = await fetch(
        `${baseUrl}/api/team-chat/channels/team-general/messages/${sendJson.data.id}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Origin: origin,
            'X-Requested-With': 'XMLHttpRequest',
            Cookie: cookie1,
          },
          body: JSON.stringify({ text: 'Зміна відкрита, гарної роботи команді!' }),
        }
      );
      assert.equal(editRes.status, 200);
      await client4.waitForEvent(
        (ev) =>
          ev.type === 'message:updated' &&
          ev.message.id === sendJson.data.id &&
          ev.message.edited === true
      );

      // emp-1 creates a new group channel -> emp-4 receives channel:created
      const chRes = await fetch(`${baseUrl}/api/team-chat/channels`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          'X-Requested-With': 'XMLHttpRequest',
          Cookie: cookie1,
        },
        body: JSON.stringify({
          title: 'Перезмінка',
          description: 'Передача зміни між касирами',
          avatarColor: '#3F9B5B',
        }),
      });
      assert.equal(chRes.status, 201);
      const chJson = (await chRes.json()) as { ok: boolean; data: { id: string; title: string } };
      assert.equal(chJson.data.title, 'Перезмінка');
      await client4.waitForEvent(
        (ev) => ev.type === 'channel:created' && ev.channel.id === chJson.data.id
      );

      // Strict 1-on-1 DM isolation: emp-1 <-> emp-4
      const dmSendRes = await fetch(`${baseUrl}/api/team-chat/channels/dm:emp-1:emp-4/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          'X-Requested-With': 'XMLHttpRequest',
          Cookie: cookie1,
        },
        body: JSON.stringify({ text: 'Приватне питання по касі Центр' }),
      });
      assert.equal(dmSendRes.status, 201);
      await client4.waitForEvent(
        (ev) => ev.type === 'message:created' && ev.message.channelId === 'dm:emp-1:emp-4'
      );

      // Third colleague (emp-6) CANNOT post to dm:emp-1:emp-4 (403) and does NOT see it in bootstrap
      const dmForbidden = await fetch(`${baseUrl}/api/team-chat/channels/dm:emp-1:emp-4/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          'X-Requested-With': 'XMLHttpRequest',
          Cookie: cookie6,
        },
        body: JSON.stringify({ text: 'Сторонній доступ' }),
      });
      assert.equal(dmForbidden.status, 403);

      const emp6Bootstrap = await fetch(`${baseUrl}/api/team-chat/bootstrap`, {
        headers: { Cookie: cookie6 },
      });
      assert.equal(emp6Bootstrap.status, 200);
      const emp6Json = (await emp6Bootstrap.json()) as {
        data: { channels: Array<{ id: string }> };
      };
      assert.equal(
        emp6Json.data.channels.some((c) => c.id === 'dm:emp-1:emp-4'),
        false,
        'emp-6 must not see private DM between emp-1 and emp-4'
      );

      // emp-1 deletes own message -> emp-4 receives message:deleted
      const deleteRes = await fetch(
        `${baseUrl}/api/team-chat/channels/team-general/messages/${sendJson.data.id}`,
        {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Origin: origin,
            'X-Requested-With': 'XMLHttpRequest',
            Cookie: cookie1,
          },
          body: JSON.stringify({}),
        }
      );
      assert.equal(deleteRes.status, 200);
      await client4.waitForEvent(
        (ev) => ev.type === 'message:deleted' && ev.messageId === sendJson.data.id
      );

      // Typing indicator over WebSocket from emp-4 reaches emp-1
      client4.ws.send(JSON.stringify({ type: 'typing', channelId: 'team-general', isTyping: true }));
      await client1.waitForEvent(
        (ev) =>
          ev.type === 'typing:update' &&
          ev.channelId === 'team-general' &&
          ev.employeeId === 'emp-4' &&
          ev.isTyping === true
      );

      // Disconnecting emp-4 updates presence for emp-1
      client4.ws.close();
      await client1.waitForEvent(
        (ev) =>
          ev.type === 'presence:update' &&
          ev.onlineEmployeeIds.includes('emp-1') &&
          !ev.onlineEmployeeIds.includes('emp-4')
      );
    } finally {
      client1.ws.close();
      client4.ws.close();
    }
  });
});
