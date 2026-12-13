import express, { type Express } from 'express';
import { randomBytes } from 'node:crypto';
import { fields, jsonBody } from './input.ts';
import { isEmployeeId, parseAccounts, matches } from './accounts.ts';
import { can, isClassId, roles, type Actor } from './policy.ts';

const lifetime = 8 * 60 * 60 * 1000;
const windowMs = 60_000;

export function installSecurity(app: Express, env: NodeJS.ProcessEnv = process.env, now = Date.now) {
  app.set('json escape', true);
  app.disable('x-powered-by');
  app.use(['/api', '/assistant/chat', '/ai/status'], (_req, res, next) => {
    res.removeHeader('X-Powered-By');
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });

  if (env.PPK_SECURITY === undefined && !env.PPK_ACCOUNTS && !env.PPK_ORIGIN) {
    console.warn('[security] Demo: API sessions disabled');
    return;
  }
  if (env.PPK_SECURITY !== 'enabled') throw Error('Expected PPK_SECURITY=enabled');
  const accounts = parseAccounts(env.PPK_ACCOUNTS || '[]');
  const origin = new URL(env.PPK_ORIGIN || '');
  const secure = origin.protocol === 'https:';
  if (origin.origin !== env.PPK_ORIGIN || (!secure && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin.origin))) {
    throw Error('Set PPK_ORIGIN to an exact HTTPS origin or local HTTP origin');
  }
  const cookie = secure ? '__Host-ppk' : 'ppk-local';
  const flags = { path: '/', httpOnly: true, secure, sameSite: 'strict' as const };
  const sessions = new Map<string, { actor: Actor; until: number }>();
  const attempts = new Map<string, { count: number; until: number }>();
  let busy = 0;
  const fallback = [...accounts.values()][0].hash;
  const api = express.Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.get('origin') !== origin.origin) {
      res.status(403).json({ error: 'ORIGIN' });
      return;
    }
    const token = req.headers.cookie?.split(';').map(s => s.trim())
      .find(s => s.startsWith(cookie + '='))?.slice(cookie.length + 1);
    if (token) {
      res.locals.token = token;
      const session = sessions.get(token);
      if (session && session.until > now()) res.locals.actor = session.actor;
      else sessions.delete(token);
    }
    next();
  });

  api.post('/security/login', jsonBody(4096), async (req: express.Request, res: express.Response) => {
    const body: unknown = req.body;
    if (!fields(body, ['employeeId', 'password', 'classId'])
      || !isEmployeeId(body.employeeId) || typeof body.password !== 'string'
      || !body.password || body.password.length > 256
      || (body.classId !== undefined && !isClassId(body.classId))) {
      res.status(400).json({ error: 'INVALID_INPUT' });
      return;
    }
    // Older clients may send classId. Only the server account determines permissions.
    const { employeeId, password } = body;
    const time = now();
    for (const [id, entry] of attempts) if (entry.until <= time) attempts.delete(id);
    for (const [id, session] of sessions) if (session.until <= time) sessions.delete(id);
    const ip = req.ip || 'unknown';
    const entry = attempts.get(ip) ?? { count: 0, until: time + windowMs };
    if (busy >= 3 || entry.count >= 10 || (!attempts.has(ip) && attempts.size >= 5000)) {
      res.status(429).json({ error: 'TRY_LATER' });
      return;
    }
    entry.count++;
    attempts.set(ip, entry);
    busy++;
    try {
      const account = accounts.get(employeeId);
      const valid = await matches(password, account?.hash ?? fallback);
      if (!valid || !account) {
        res.status(401).json({ error: 'INVALID_LOGIN' });
        return;
      }
      const { hash, ...actor } = account;
      sessions.delete(res.locals.token);
      if (sessions.size >= 5000) {
        res.status(503).json({ error: 'SESSION_LIMIT' });
        return;
      }
      const token = randomBytes(32).toString('hex');
      sessions.set(token, { actor, until: now() + lifetime });
      res.cookie(cookie, token, { ...flags, maxAge: lifetime }).json(actor);
    } catch {
      res.status(500).json({ error: 'LOGIN_ERROR' });
    } finally {
      busy--;
    }
  });

  api.post('/security/logout', (req, res) => {
    sessions.delete(res.locals.token);
    res.clearCookie(cookie, flags).sendStatus(204);
  });
  api.use((req, res, next) => {
    if (!res.locals.actor) res.status(401).json({ error: 'LOGIN_REQUIRED' });
    else next();
  });
  api.get('/security/me', (req, res) => res.json(res.locals.actor));

  // Explicit allowlist. Register future ERP handlers with their own resource checks.
  api.use((req, res, next) => {
    const actor: Actor = res.locals.actor;
    const action = req.method === 'POST' && req.path === '/assistant/chat' ? 'assistant.chat'
      : req.method === 'GET' && req.path === '/ai/status' ? 'ai.status' : null;
    if (!action || !can(actor, action)) {
      res.status(403).json({ error: 'FORBIDDEN' });
      return;
    }
    res.locals.trustedContext = {
      name: actor.displayName, role: roles[actor.classId],
      outlet: actor.assignedOutlet ?? (actor.classId === 'warehouse_keeper' ? 'Головний склад' : 'Усі точки'),
    };
    next();
  });
  app.use('/api', api);
  // Vercel and local Express also register these handlers without /api.
  app.all(['/ai/status', '/assistant/chat'], api);
}
