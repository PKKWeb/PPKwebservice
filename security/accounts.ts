import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { outlets, roles, type Actor } from './policy.ts';

export type Account = Actor & { hash: string };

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
    const { employeeId, classId, displayName, assignedOutlet, hash } = row;
    if (typeof employeeId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(employeeId)
      || accounts.has(employeeId) || typeof classId !== 'string' || !Object.hasOwn(roles, classId)
      || typeof displayName !== 'string' || !displayName.trim()
      || (classId === 'cashier' ? !outlets.includes(assignedOutlet) : assignedOutlet !== undefined)
      || typeof hash !== 'string' || !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash)) {
      throw Error('Invalid or duplicate security account');
    }
    accounts.set(employeeId, { employeeId, classId: row.classId, displayName, assignedOutlet, hash });
  }
  return accounts;
}
