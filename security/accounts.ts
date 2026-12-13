import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export type Identity = { employeeId: string; displayName: string };

export function isEmployeeId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

export type Account = Identity & { hash: string };

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => error ? reject(error) : resolve(key));
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + (await derive(password, salt)).toString('hex');
}

export async function matches(password: string, hash: string) {
  const [salt, expected] = hash.split(':');
  return timingSafeEqual(await derive(password, salt), Buffer.from(expected, 'hex'));
}

export function parseAccounts(source: string) {
  const records = JSON.parse(source);
  if (!Array.isArray(records) || !records.length) throw Error('Missing security accounts');
  const accounts = new Map<string, Account>();
  for (const row of records) {
    // Project only identity fields from both new and legacy account records.
    const { employeeId, displayName, hash } = row;
    if (!isEmployeeId(employeeId)
      || accounts.has(employeeId)
      || typeof displayName !== 'string' || !displayName.trim()
      || typeof hash !== 'string' || !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash)) {
      throw Error('Invalid or duplicate security account');
    }
    accounts.set(employeeId, { employeeId, displayName, hash });
  }
  return accounts;
}
