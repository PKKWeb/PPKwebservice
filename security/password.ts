import crypto from 'node:crypto';
import { AppSecurityError } from './errors.ts';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LEN = 64;
const SALT_BYTES = 16;

export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 128;

export function validatePasswordStrength(password: string): string {
  if (typeof password !== 'string') {
    throw new AppSecurityError(400, 'INVALID_PASSWORD', 'Пароль має бути рядком.');
  }
  if (password.includes('\u0000')) {
    throw new AppSecurityError(400, 'INVALID_PASSWORD', 'Пароль містить неприпустимі символи.');
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw new AppSecurityError(
      400,
      'WEAK_PASSWORD',
      `Пароль має містити щонайменше ${PASSWORD_MIN_LENGTH} символів.`
    );
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    throw new AppSecurityError(
      400,
      'PASSWORD_TOO_LONG',
      `Пароль не може перевищувати ${PASSWORD_MAX_LENGTH} символів.`
    );
  }
  return password;
}

function deriveScryptKey(password: string, saltHex: string, N = SCRYPT_N, r = SCRYPT_R, p = SCRYPT_P): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const saltBuffer = Buffer.from(saltHex, 'hex');
    crypto.scrypt(
      password,
      saltBuffer,
      SCRYPT_KEY_LEN,
      { N, r, p, maxmem: 64 * 1024 * 1024 },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      }
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const validPassword = validatePasswordStrength(password);
  const saltHex = crypto.randomBytes(SALT_BYTES).toString('hex');
  const derivedKey = await deriveScryptKey(validPassword, saltHex);
  return `scrypt$N=${SCRYPT_N},r=${SCRYPT_R},p=${SCRYPT_P}$${saltHex}$${derivedKey.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (
    typeof password !== 'string' ||
    typeof storedHash !== 'string' ||
    password.length === 0 ||
    password.length > PASSWORD_MAX_LENGTH ||
    password.includes('\u0000')
  ) {
    return false;
  }

  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt') {
    return false;
  }

  const paramMatch = /^N=(\d+),r=(\d+),p=(\d+)$/.exec(parts[1]);
  if (!paramMatch) {
    return false;
  }

  const N = Number(paramMatch[1]);
  const r = Number(paramMatch[2]);
  const p = Number(paramMatch[3]);
  const saltHex = parts[2];
  const expectedHex = parts[3];

  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    N < 1024 ||
    N > 131072 ||
    !/^[a-f0-9]+$/i.test(saltHex) ||
    !/^[a-f0-9]+$/i.test(expectedHex)
  ) {
    return false;
  }

  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (expectedBuf.length !== SCRYPT_KEY_LEN) {
      return false;
    }
    const derivedBuf = await deriveScryptKey(password, saltHex, N, r, p);
    if (derivedBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(derivedBuf, expectedBuf);
  } catch {
    return false;
  }
}
