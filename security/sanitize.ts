import type { NextFunction, Request, Response } from 'express';
import { AppSecurityError } from './errors.ts';

export const PROTOTYPE_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function findPrototypePollutionPath(value: unknown, depth = 0): string | null {
  if (depth > 32 || value === null || typeof value !== 'object') {
    return null;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const found = findPrototypePollutionPath(value[i], depth + 1);
      if (found) return `[${i}].${found}`;
    }
    return null;
  }

  const ownKeys = Object.getOwnPropertyNames(value);
  for (const key of ownKeys) {
    if (PROTOTYPE_POLLUTION_KEYS.has(key)) {
      return key;
    }
    const child = (value as Record<string, unknown>)[key];
    const found = findPrototypePollutionPath(child, depth + 1);
    if (found) return `${key}.${found}`;
  }

  return null;
}

export function stripPrototypePollution<T>(value: T, depth = 0): T {
  if (depth > 32 || value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => stripPrototypePollution(item, depth + 1)) as unknown as T;
  }

  const safeObj: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    if (PROTOTYPE_POLLUTION_KEYS.has(key)) {
      continue;
    }
    safeObj[key] = stripPrototypePollution((value as Record<string, unknown>)[key], depth + 1);
  }
  return safeObj as T;
}

export function assertNoPrototypePollution(value: unknown): void {
  const dangerousPath = findPrototypePollutionPath(value);
  if (dangerousPath) {
    throw new AppSecurityError(
      400,
      'PROTOTYPE_POLLUTION_BLOCKED',
      'Запит містить заборонені службові ключі.'
    );
  }
}

export function prototypePollutionGuard(req: Request, _res: Response, next: NextFunction): void {
  try {
    if (req.body !== undefined) {
      assertNoPrototypePollution(req.body);
    }
    if (req.query !== undefined) {
      assertNoPrototypePollution(req.query);
    }
    next();
  } catch (err) {
    next(err);
  }
}
