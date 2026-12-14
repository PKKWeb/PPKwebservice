import type { NextFunction, Request, Response } from 'express';
import { AppSecurityError } from './errors.ts';
import { assertNoPrototypePollution } from './sanitize.ts';
import { stripControlAndDangerousChars } from './xss.ts';

export const DEFAULT_JSON_BODY_LIMIT = '64kb';
export const DEFAULT_MAX_BYTES = 64 * 1024;

export type FieldRule =
  | {
      type: 'string';
      required?: boolean;
      minLength?: number;
      maxLength?: number;
      trim?: boolean;
      allowEmpty?: boolean;
    }
  | {
      type: 'boolean';
      required?: boolean;
    }
  | {
      type: 'number';
      required?: boolean;
      min?: number;
      max?: number;
      integer?: boolean;
    }
  | {
      type: 'enum';
      required?: boolean;
      values: readonly string[];
    }
  | {
      type: 'custom';
      required?: boolean;
      validate: (value: unknown, fieldName: string) => unknown;
    };

export type StrictSchema<T extends Record<string, unknown>> = {
  [K in keyof T]: FieldRule;
};

export function assertPlainObject(value: unknown, message = 'Очікується JSON-об’єкт.'): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppSecurityError(400, 'INVALID_PAYLOAD_TYPE', message);
  }
  assertNoPrototypePollution(value);
  return value as Record<string, unknown>;
}

export function validateStrictObject<T extends Record<string, unknown>>(
  rawBody: unknown,
  schema: StrictSchema<T>,
  options?: {
    forbiddenSpoofFields?: readonly string[];
  }
): T {
  const input = assertPlainObject(rawBody);
  const allowedKeys = new Set(Object.keys(schema));
  const forbiddenSet = new Set(options?.forbiddenSpoofFields ?? []);

  for (const key of Object.keys(input)) {
    if (forbiddenSet.has(key)) {
      throw new AppSecurityError(
        403,
        'IDENTITY_OR_ROLE_SPOOFING_BLOCKED',
        'Заборонено передавати параметри ролі або ідентифікації клієнта у запиті.'
      );
    }
    if (!allowedKeys.has(key)) {
      throw new AppSecurityError(
        400,
        'UNEXPECTED_FIELD',
        `Неприпустиме поле запиту: ${key}`
      );
    }
  }

  const output: Record<string, unknown> = {};

  for (const [key, rule] of Object.entries(schema) as Array<[string, FieldRule]>) {
    const rawVal = input[key];
    if (rawVal === undefined) {
      if (rule.required) {
        throw new AppSecurityError(400, 'MISSING_REQUIRED_FIELD', `Обов’язкове поле «${key}» відсутнє.`);
      }
      continue;
    }

    if (rule.type === 'string') {
      if (typeof rawVal !== 'string') {
        throw new AppSecurityError(400, 'INVALID_FIELD_TYPE', `Поле «${key}» має бути рядком.`);
      }
      if (rawVal.includes('\u0000')) {
        throw new AppSecurityError(400, 'INVALID_FIELD_VALUE', `Поле «${key}» містить заборонені символи.`);
      }
      const cleaned = stripControlAndDangerousChars(rawVal, (rule.maxLength ?? 4000) + 1);
      const val = rule.trim !== false ? cleaned.trim() : cleaned;
      if (!rule.allowEmpty && val.length === 0 && rule.required) {
        throw new AppSecurityError(400, 'EMPTY_FIELD', `Поле «${key}» не може бути порожнім.`);
      }
      if (rule.minLength !== undefined && val.length < rule.minLength) {
        throw new AppSecurityError(
          400,
          'FIELD_TOO_SHORT',
          `Поле «${key}» занадто коротке (мін. ${rule.minLength}).`
        );
      }
      if (rule.maxLength !== undefined && val.length > rule.maxLength) {
        throw new AppSecurityError(
          400,
          'FIELD_TOO_LONG',
          `Поле «${key}» перевищує допустиму довжину (${rule.maxLength}).`
        );
      }
      output[key] = val;
    } else if (rule.type === 'boolean') {
      if (typeof rawVal !== 'boolean') {
        throw new AppSecurityError(400, 'INVALID_FIELD_TYPE', `Поле «${key}» має бути boolean.`);
      }
      output[key] = rawVal;
    } else if (rule.type === 'number') {
      if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) {
        throw new AppSecurityError(400, 'INVALID_FIELD_TYPE', `Поле «${key}» має бути числом.`);
      }
      if (rule.integer && !Number.isInteger(rawVal)) {
        throw new AppSecurityError(400, 'INVALID_FIELD_TYPE', `Поле «${key}» має бути цілим числом.`);
      }
      if (rule.min !== undefined && rawVal < rule.min) {
        throw new AppSecurityError(400, 'OUT_OF_RANGE', `Поле «${key}» менше допустимого мінімуму.`);
      }
      if (rule.max !== undefined && rawVal > rule.max) {
        throw new AppSecurityError(400, 'OUT_OF_RANGE', `Поле «${key}» більше допустимого максимуму.`);
      }
      output[key] = rawVal;
    } else if (rule.type === 'enum') {
      if (typeof rawVal !== 'string' || !rule.values.includes(rawVal)) {
        throw new AppSecurityError(400, 'INVALID_ENUM_VALUE', `Неприпустиме значення поля «${key}».`);
      }
      output[key] = rawVal;
    } else if (rule.type === 'custom') {
      output[key] = rule.validate(rawVal, key);
    }
  }

  return output as T;
}

export interface ChatHistoryEntry {
  role: 'user' | 'assistant';
  text: string;
}

export function validateConversationHistory(raw: unknown): ChatHistoryEntry[] {
  if (!Array.isArray(raw)) {
    throw new AppSecurityError(400, 'INVALID_FIELD_TYPE', 'Історія розмови має бути масивом.');
  }
  if (raw.length > 50) {
    throw new AppSecurityError(400, 'ARRAY_TOO_LARGE', 'Історія розмови містить забагато повідомлень.');
  }

  return raw.slice(-12).map((item, idx) => {
    const obj = assertPlainObject(item, `Елемент історії #${idx + 1} має бути об’єктом.`);
    const role = obj.role;
    const text = obj.text;
    if (role !== 'user' && role !== 'assistant') {
      throw new AppSecurityError(400, 'INVALID_FIELD_VALUE', 'Неприпустима роль в історії діалогу.');
    }
    if (typeof text !== 'string') {
      throw new AppSecurityError(400, 'INVALID_FIELD_TYPE', 'Текст повідомлення має бути рядком.');
    }
    const sanitized = stripControlAndDangerousChars(text, 2500).trim();
    return { role, text: sanitized };
  });
}

export function enforceMaxPayloadBytes(maxBytes = DEFAULT_MAX_BYTES) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const rawLength = req.headers['content-length'];
    if (rawLength !== undefined) {
      const parsedLength = Number(rawLength);
      if (!Number.isFinite(parsedLength) || parsedLength < 0) {
        next(new AppSecurityError(400, 'INVALID_CONTENT_LENGTH', 'Некоректний заголовок Content-Length.'));
        return;
      }
      if (parsedLength > maxBytes) {
        next(
          new AppSecurityError(
            413,
            'PAYLOAD_TOO_LARGE',
            'Розмір запиту перевищує допустимий ліміт.'
          )
        );
        return;
      }
    }
    next();
  };
}

export function requireJsonContentType(req: Request, _res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const contentType = req.headers['content-type'];
  if (!contentType || !contentType.toLowerCase().includes('application/json')) {
    next(
      new AppSecurityError(
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'Очікується заголовок Content-Type: application/json.'
      )
    );
    return;
  }

  next();
}
