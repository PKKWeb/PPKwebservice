import express from 'express';
import { AppSecurityError } from './errors.ts';
import { EmployeeAuthService } from './employeeAuth.ts';
import { extractClientIp } from './rateLimit.ts';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  isHttpsRequest,
  readSessionFromRequest,
  requireAuthSession,
  revokeSessionId,
  type AuthenticatedRequest,
} from './session.ts';
import { validateStrictObject } from './validation.ts';

const SPOOFABLE_AUTH_FIELDS = [
  'classId',
  'role',
  'isAdmin',
  'permissions',
  'actorClassId',
  'actorEmployeeId',
  'accessLevel',
] as const;

export function createAuthRouter(authService: EmployeeAuthService): express.Router {
  const router = express.Router();

  const handleGetSession = (req: express.Request, res: express.Response) => {
    const session = readSessionFromRequest(req);
    const info = authService.getPublicSessionInfo(session);
    res.json({ ok: true, ...info });
  };

  const handleSetup = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    try {
      const body = validateStrictObject<{
        login: string;
        password: string;
        rememberSession?: boolean;
        selectedEmployeeId?: string;
      }>(
        req.body,
        {
          login: { type: 'string', required: false, allowEmpty: true, maxLength: 160 },
          password: { type: 'string', required: true, minLength: 6, maxLength: 128, trim: false },
          rememberSession: { type: 'boolean', required: false },
          selectedEmployeeId: { type: 'string', required: false, minLength: 2, maxLength: 40 },
        },
        { forbiddenSpoofFields: SPOOFABLE_AUTH_FIELDS }
      );

      if (!body.login && !body.selectedEmployeeId) {
        throw new AppSecurityError(
          400,
          'MISSING_LOGIN',
          'Вкажіть логін або оберіть співробітника зі списку.'
        );
      }

      const result = await authService.setupEmployeePassword({
        login: body.login ?? '',
        password: body.password,
        rememberSession: body.rememberSession,
        selectedEmployeeId: body.selectedEmployeeId,
        ip: extractClientIp(req),
      });

      res.setHeader(
        'Set-Cookie',
        buildSessionCookieHeader(result.token, {
          isHttps: isHttpsRequest(req),
          maxAgeSeconds: result.maxAgeSeconds,
        })
      );

      res.status(201).json({ ok: true, accessToken: result.token, ...result.sessionInfo });
    } catch (err) {
      next(err);
    }
  };

  const handleLogin = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    try {
      const body = validateStrictObject<{
        login?: string;
        password?: string;
        rememberSession?: boolean;
        selectedEmployeeId?: string;
      }>(
        req.body,
        {
          login: { type: 'string', required: false, allowEmpty: true, maxLength: 160 },
          password: { type: 'string', required: false, allowEmpty: true, maxLength: 128, trim: false },
          rememberSession: { type: 'boolean', required: false },
          selectedEmployeeId: { type: 'string', required: false, minLength: 2, maxLength: 40 },
        },
        { forbiddenSpoofFields: SPOOFABLE_AUTH_FIELDS }
      );

      if (!body.login && !body.selectedEmployeeId) {
        throw new AppSecurityError(
          400,
          'MISSING_LOGIN',
          'Вкажіть логін або email співробітника.'
        );
      }

      const result = await authService.loginEmployee({
        login: body.login ?? '',
        password: body.password ?? '',
        rememberSession: body.rememberSession,
        selectedEmployeeId: body.selectedEmployeeId,
        ip: extractClientIp(req),
      });

      res.setHeader(
        'Set-Cookie',
        buildSessionCookieHeader(result.token, {
          isHttps: isHttpsRequest(req),
          maxAgeSeconds: result.maxAgeSeconds,
        })
      );

      res.json({ ok: true, accessToken: result.token, ...result.sessionInfo });
    } catch (err) {
      next(err);
    }
  };

  const handleLogout = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    try {
      // Allow empty JSON `{}` on logout
      if (req.body !== undefined) {
        validateStrictObject<Record<string, never>>(req.body, {});
      }

      const session = readSessionFromRequest(req);
      if (session) {
        revokeSessionId(session.sid);
      }

      res.setHeader(
        'Set-Cookie',
        buildClearSessionCookieHeader({ isHttps: isHttpsRequest(req) })
      );
      res.json({ ok: true, authenticated: false });
    } catch (err) {
      next(err);
    }
  };

  const handleSwitchEmployee = (
    req: AuthenticatedRequest,
    res: express.Response,
    next: express.NextFunction
  ) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація.');
      }

      const body = validateStrictObject<{ employeeId: string }>(
        req.body,
        {
          employeeId: { type: 'string', required: true, minLength: 2, maxLength: 40 },
        },
        { forbiddenSpoofFields: ['classId', 'role', 'actorClassId', 'isAdmin'] }
      );

      const switched = authService.switchActiveEmployee(session, body.employeeId);
      res.setHeader(
        'Set-Cookie',
        buildSessionCookieHeader(switched.token, {
          isHttps: isHttpsRequest(req),
          maxAgeSeconds: switched.maxAgeSeconds,
        })
      );
      res.json({ ok: true, accessToken: switched.token, ...switched.sessionInfo });
    } catch (err) {
      next(err);
    }
  };

  const handleChangePassword = async (
    req: AuthenticatedRequest,
    res: express.Response,
    next: express.NextFunction
  ) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація.');
      }

      const body = validateStrictObject<{ currentPassword: string; newPassword: string }>(
        req.body,
        {
          currentPassword: { type: 'string', required: true, minLength: 1, maxLength: 128, trim: false },
          newPassword: { type: 'string', required: true, minLength: 6, maxLength: 128, trim: false },
        },
        { forbiddenSpoofFields: SPOOFABLE_AUTH_FIELDS }
      );

      await authService.changePassword({
        session,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
        ip: extractClientIp(req),
      });

      res.json({ ok: true, message: 'Пароль успішно оновлено.' });
    } catch (err) {
      next(err);
    }
  };

  router.get('/api/auth/session', handleGetSession);
  router.get('/auth/session', handleGetSession);
  router.post('/api/auth/setup', handleSetup);
  router.post('/auth/setup', handleSetup);
  router.post('/api/auth/login', handleLogin);
  router.post('/auth/login', handleLogin);
  router.post('/api/auth/logout', handleLogout);
  router.post('/auth/logout', handleLogout);
  router.post('/api/auth/switch-employee', requireAuthSession, handleSwitchEmployee);
  router.post('/auth/switch-employee', requireAuthSession, handleSwitchEmployee);
  router.post('/api/auth/change-password', requireAuthSession, handleChangePassword);
  router.post('/auth/change-password', requireAuthSession, handleChangePassword);

  return router;
}
