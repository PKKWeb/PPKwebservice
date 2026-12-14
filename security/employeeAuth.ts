import { EMPLOYEE_CLASSES, SEED_EMPLOYEES } from '../src/data/employeesData.ts';
import type { EmployeeClassDefinition, EmployeeClassId, UserProfile } from '../src/types/crm.ts';
import { AppSecurityError } from './errors.ts';
import { hashPassword, verifyPassword } from './password.ts';
import { LoginRateLimiter } from './rateLimit.ts';
import { PROTOTYPE_POLLUTION_KEYS } from './sanitize.ts';
import { createSignedSessionToken, type SessionTokenPayload } from './session.ts';

export interface PublicAuthSessionInfo {
  authenticated: boolean;
  user: UserProfile | null;
  canSwitchEmployees: boolean;
  actorClassId: EmployeeClassId | null;
  actorEmployeeId: string | null;
  passwordStatus: Record<string, boolean>;
  passwordRequired: boolean;
}

export class EmployeeAuthService {
  private readonly passwordHashes = new Map<string, string>();
  public readonly rateLimiter: LoginRateLimiter;
  public readonly requirePasswords: boolean;

  constructor(options?: { rateLimiter?: LoginRateLimiter; requirePasswords?: boolean }) {
    this.rateLimiter = options?.rateLimiter ?? new LoginRateLimiter({
      maxAttempts: 5,
      windowMs: 15 * 60 * 1000,
      lockoutMs: 15 * 60 * 1000,
    });
    this.requirePasswords =
      options?.requirePasswords ?? (process.env.REQUIRE_EMPLOYEE_PASSWORDS === 'true');
    this.loadHashesFromEnv();
  }

  private loadHashesFromEnv(): void {
    const rawJson = process.env.EMPLOYEE_PASSWORD_HASHES_JSON?.trim();
    if (!rawJson) return;
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      for (const key of Object.keys(parsed)) {
        if (PROTOTYPE_POLLUTION_KEYS.has(key)) continue;
        const val = parsed[key];
        if (typeof val === 'string' && val.startsWith('scrypt$')) {
          const exists = SEED_EMPLOYEES.some((e) => e.employeeId === key);
          if (exists) {
            this.passwordHashes.set(key, val);
          }
        }
      }
    } catch {
      // Ignore invalid env hash map safely without exposing details
    }
  }

  public getPasswordStatusMap(): Record<string, boolean> {
    const status: Record<string, boolean> = {};
    for (const emp of SEED_EMPLOYEES) {
      status[emp.employeeId] = this.passwordHashes.has(emp.employeeId);
    }
    return status;
  }

  public findEmployee(login: string, selectedEmployeeId?: string): UserProfile | null {
    if (selectedEmployeeId) {
      const byId = SEED_EMPLOYEES.find((emp) => emp.employeeId === selectedEmployeeId);
      if (byId) return byId;
    }

    const trimmed = login.trim().toLowerCase();
    if (!trimmed) return null;

    return (
      SEED_EMPLOYEES.find(
        (emp) =>
          emp.email.toLowerCase() === trimmed ||
          emp.displayName.toLowerCase() === trimmed ||
          emp.fullName.toLowerCase() === trimmed ||
          emp.telegram.toLowerCase() === trimmed
      ) ?? null
    );
  }

  public getEmployeeById(employeeId: string): UserProfile | null {
    return SEED_EMPLOYEES.find((e) => e.employeeId === employeeId) ?? null;
  }

  public getClassDefinition(classId: EmployeeClassId): EmployeeClassDefinition {
    return EMPLOYEE_CLASSES[classId] ?? EMPLOYEE_CLASSES.owner;
  }

  public async setupEmployeePassword(input: {
    login: string;
    password: string;
    rememberSession?: boolean;
    selectedEmployeeId?: string;
    ip: string;
  }): Promise<{
    user: UserProfile;
    token: string;
    maxAgeSeconds: number;
    sessionInfo: PublicAuthSessionInfo;
  }> {
    const identifier = input.selectedEmployeeId || input.login;
    const rateDecision = this.rateLimiter.check(input.ip, identifier);
    if (!rateDecision.allowed) {
      throw new AppSecurityError(
        429,
        'TOO_MANY_ATTEMPTS',
        `Забагато спроб. Повторіть через ${rateDecision.retryAfterSeconds} сек.`,
        undefined,
        rateDecision.retryAfterSeconds
      );
    }

    const employee = this.findEmployee(input.login, input.selectedEmployeeId);
    if (!employee) {
      this.rateLimiter.recordFailure(input.ip, identifier);
      throw new AppSecurityError(404, 'EMPLOYEE_NOT_FOUND', 'Співробітника з таким логіном не знайдено.');
    }

    if (this.passwordHashes.has(employee.employeeId)) {
      throw new AppSecurityError(
        409,
        'ALREADY_ACTIVATED',
        'Для цього профілю пароль уже встановлено. Виконайте звичайний вхід.'
      );
    }

    const hash = await hashPassword(input.password);
    this.passwordHashes.set(employee.employeeId, hash);
    this.rateLimiter.recordSuccess(input.ip, identifier);

    const { token, maxAgeSeconds } = createSignedSessionToken(
      {
        employeeId: employee.employeeId,
        classId: employee.classId,
        actorEmployeeId: employee.employeeId,
        actorClassId: employee.classId,
        displayName: employee.displayName,
      },
      Boolean(input.rememberSession)
    );

    return {
      user: { ...employee },
      token,
      maxAgeSeconds,
      sessionInfo: {
        authenticated: true,
        user: { ...employee },
        canSwitchEmployees: employee.classId === 'owner',
        actorClassId: employee.classId,
        actorEmployeeId: employee.employeeId,
        passwordStatus: this.getPasswordStatusMap(),
        passwordRequired: this.requirePasswords,
      },
    };
  }

  public async loginEmployee(input: {
    login: string;
    password: string;
    rememberSession?: boolean;
    selectedEmployeeId?: string;
    ip: string;
  }): Promise<{
    user: UserProfile;
    token: string;
    maxAgeSeconds: number;
    sessionInfo: PublicAuthSessionInfo;
  }> {
    const identifier = input.selectedEmployeeId || input.login;
    const rateDecision = this.rateLimiter.check(input.ip, identifier);
    if (!rateDecision.allowed) {
      throw new AppSecurityError(
        429,
        'TOO_MANY_ATTEMPTS',
        `Забагато невдалих спроб входу. Спробуйте через ${rateDecision.retryAfterSeconds} сек.`,
        undefined,
        rateDecision.retryAfterSeconds
      );
    }

    const employee = this.findEmployee(input.login, input.selectedEmployeeId);
    const storedHash = employee ? this.passwordHashes.get(employee.employeeId) : undefined;
    const hasPasswordInput = input.password.length > 0;

    if (!employee) {
      const nextDecision = this.rateLimiter.recordFailure(input.ip, identifier);
      if (!nextDecision.allowed) {
        throw new AppSecurityError(
          429,
          'TOO_MANY_ATTEMPTS',
          `Забагато невдалих спроб входу. Спробуйте через ${nextDecision.retryAfterSeconds} сек.`,
          undefined,
          nextDecision.retryAfterSeconds
        );
      }
      throw new AppSecurityError(401, 'INVALID_CREDENTIALS', 'Невірний логін або пароль.');
    }

    if (this.requirePasswords) {
      if (!storedHash) {
        const nextDecision = this.rateLimiter.recordFailure(input.ip, identifier);
        if (!nextDecision.allowed) {
          throw new AppSecurityError(
            429,
            'TOO_MANY_ATTEMPTS',
            `Забагато невдалих спроб входу. Спробуйте через ${nextDecision.retryAfterSeconds} сек.`,
            undefined,
            nextDecision.retryAfterSeconds
          );
        }
        throw new AppSecurityError(
          401,
          'ACCOUNT_NOT_ACTIVATED',
          'Профіль ще не активовано. Задайте початковий пароль для активації.'
        );
      }

      const verified = await verifyPassword(input.password, storedHash);
      if (!verified) {
        const nextDecision = this.rateLimiter.recordFailure(input.ip, identifier);
        if (!nextDecision.allowed) {
          throw new AppSecurityError(
            429,
            'TOO_MANY_ATTEMPTS',
            `Забагато невдалих спроб входу. Спробуйте через ${nextDecision.retryAfterSeconds} сек.`,
            undefined,
            nextDecision.retryAfterSeconds
          );
        }
        throw new AppSecurityError(401, 'INVALID_CREDENTIALS', 'Невірний логін або пароль.');
      }
    } else if (hasPasswordInput && storedHash) {
      const verified = await verifyPassword(input.password, storedHash);
      if (!verified) {
        const nextDecision = this.rateLimiter.recordFailure(input.ip, identifier);
        if (!nextDecision.allowed) {
          throw new AppSecurityError(
            429,
            'TOO_MANY_ATTEMPTS',
            `Забагато невдалих спроб входу. Спробуйте через ${nextDecision.retryAfterSeconds} сек.`,
            undefined,
            nextDecision.retryAfterSeconds
          );
        }
        throw new AppSecurityError(401, 'INVALID_CREDENTIALS', 'Невірний логін або пароль.');
      }
    }

    this.rateLimiter.recordSuccess(input.ip, identifier);

    const { token, maxAgeSeconds } = createSignedSessionToken(
      {
        employeeId: employee.employeeId,
        classId: employee.classId,
        actorEmployeeId: employee.employeeId,
        actorClassId: employee.classId,
        displayName: employee.displayName,
      },
      Boolean(input.rememberSession)
    );

    return {
      user: { ...employee },
      token,
      maxAgeSeconds,
      sessionInfo: {
        authenticated: true,
        user: { ...employee },
        canSwitchEmployees: employee.classId === 'owner',
        actorClassId: employee.classId,
        actorEmployeeId: employee.employeeId,
        passwordStatus: this.getPasswordStatusMap(),
        passwordRequired: this.requirePasswords,
      },
    };
  }

  public switchActiveEmployee(
    currentSession: SessionTokenPayload,
    targetEmployeeId: string
  ): {
    user: UserProfile;
    token: string;
    maxAgeSeconds: number;
    sessionInfo: PublicAuthSessionInfo;
  } {
    // Only an owner identity (actorClassId === 'owner') may switch active employee views
    if (currentSession.actorClassId !== 'owner') {
      throw new AppSecurityError(
        403,
        'ROLE_ELEVATION_FORBIDDEN',
        'Перемикання профілів співробітників доступне лише власнику.'
      );
    }

    const target = this.getEmployeeById(targetEmployeeId);
    if (!target) {
      throw new AppSecurityError(404, 'EMPLOYEE_NOT_FOUND', 'Обраного співробітника не знайдено.');
    }

    const { token, maxAgeSeconds } = createSignedSessionToken(
      {
        employeeId: target.employeeId,
        classId: target.classId,
        actorEmployeeId: currentSession.actorEmployeeId,
        actorClassId: currentSession.actorClassId,
        displayName: target.displayName,
      },
      true
    );

    return {
      user: { ...target },
      token,
      maxAgeSeconds,
      sessionInfo: {
        authenticated: true,
        user: { ...target },
        canSwitchEmployees: true,
        actorClassId: currentSession.actorClassId,
        actorEmployeeId: currentSession.actorEmployeeId,
        passwordStatus: this.getPasswordStatusMap(),
        passwordRequired: this.requirePasswords,
      },
    };
  }

  public async changePassword(input: {
    session: SessionTokenPayload;
    currentPassword: string;
    newPassword: string;
    ip: string;
  }): Promise<void> {
    const rateDecision = this.rateLimiter.check(input.ip, `pwchange:${input.session.actorEmployeeId}`);
    if (!rateDecision.allowed) {
      throw new AppSecurityError(
        429,
        'TOO_MANY_ATTEMPTS',
        `Забагато спроб зміни пароля. Спробуйте через ${rateDecision.retryAfterSeconds} сек.`,
        undefined,
        rateDecision.retryAfterSeconds
      );
    }

    const storedHash = this.passwordHashes.get(input.session.actorEmployeeId);
    if (!storedHash) {
      throw new AppSecurityError(400, 'ACCOUNT_NOT_ACTIVATED', 'Пароль для цього акаунта ще не встановлено.');
    }

    const valid = await verifyPassword(input.currentPassword, storedHash);
    if (!valid) {
      this.rateLimiter.recordFailure(input.ip, `pwchange:${input.session.actorEmployeeId}`);
      throw new AppSecurityError(401, 'INVALID_CREDENTIALS', 'Поточний пароль невірний.');
    }

    const nextHash = await hashPassword(input.newPassword);
    this.passwordHashes.set(input.session.actorEmployeeId, nextHash);
    this.rateLimiter.recordSuccess(input.ip, `pwchange:${input.session.actorEmployeeId}`);
  }

  public getPublicSessionInfo(session: SessionTokenPayload | null): PublicAuthSessionInfo {
    const passwordStatus = this.getPasswordStatusMap();
    if (!session) {
      return {
        authenticated: false,
        user: null,
        canSwitchEmployees: false,
        actorClassId: null,
        actorEmployeeId: null,
        passwordStatus,
        passwordRequired: this.requirePasswords,
      };
    }

    const employee = this.getEmployeeById(session.employeeId);
    if (!employee) {
      return {
        authenticated: false,
        user: null,
        canSwitchEmployees: false,
        actorClassId: null,
        actorEmployeeId: null,
        passwordStatus,
        passwordRequired: this.requirePasswords,
      };
    }

    return {
      authenticated: true,
      user: { ...employee },
      canSwitchEmployees: session.actorClassId === 'owner',
      actorClassId: session.actorClassId,
      actorEmployeeId: session.actorEmployeeId,
      passwordStatus,
      passwordRequired: this.requirePasswords,
    };
  }
}
