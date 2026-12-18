import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type pg from 'pg';
import type { TelegramAccountInfo } from '../src/types/telegram.ts';
import { ensureErpSchema } from '../db/erpDb.ts';
import { formatRedactedServerLog } from '../security/index.ts';

const TELEGRAM_SESSION_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS public.erp_telegram_sessions (
  employee_id TEXT PRIMARY KEY,
  encrypted_session TEXT NOT NULL,
  account_json JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export interface PersistedTelegramSession {
  employeeId: string;
  sessionString: string;
  account: TelegramAccountInfo | null;
  updatedAtIso: string;
}

interface StoredFileEnvelope {
  version: 1;
  sessions: Record<
    string,
    {
      encryptedSession: string;
      account: TelegramAccountInfo | null;
      updatedAtIso: string;
    }
  >;
}

const CIPHER_PREFIX = 'v1';

/**
 * Derives a deterministic 32-byte AES-256-GCM key from server-side secrets only.
 */
export function deriveSessionEncryptionKey(secretOverride?: string): Buffer {
  const material =
    secretOverride?.trim() ||
    process.env.TELEGRAM_SESSION_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.APP_SESSION_SECRET?.trim() ||
    process.env.TELEGRAM_API_HASH?.trim() ||
    'pinta-erp-local-telegram-session-key';

  return crypto
    .createHash('sha256')
    .update(`pinta-tg-mtproto-v1:${material}`, 'utf8')
    .digest();
}

export function encryptSessionString(plaintext: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${CIPHER_PREFIX}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSessionString(ciphertext: string, key: Buffer): string | null {
  try {
    const parts = ciphertext.split(':');
    if (parts.length !== 4 || parts[0] !== CIPHER_PREFIX) return null;
    const iv = Buffer.from(parts[1], 'hex');
    const authTag = Buffer.from(parts[2], 'hex');
    const encrypted = Buffer.from(parts[3], 'hex');
    if (iv.length !== 12 || authTag.length !== 16) return null;

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export interface TelegramSessionStoreOptions {
  enablePostgres?: boolean;
  filePath?: string;
  encryptionSecret?: string;
}

export class TelegramSessionStore {
  private readonly enablePostgres: boolean;
  private readonly filePath: string;
  private readonly encryptionSecret?: string;
  private readonly memoryCache = new Map<string, PersistedTelegramSession>();
  private pgPool: pg.Pool | null = null;
  private pgInitPromise: Promise<pg.Pool | null> | null = null;
  private fileLoaded = false;

  constructor(options: TelegramSessionStoreOptions = {}) {
    this.enablePostgres = options.enablePostgres ?? true;
    this.filePath =
      options.filePath ?? path.resolve(process.cwd(), '.data', 'telegram-sessions.json');
    this.encryptionSecret = options.encryptionSecret;
  }

  private getKey(): Buffer {
    return deriveSessionEncryptionKey(this.encryptionSecret);
  }

  private async getPool(): Promise<pg.Pool | null> {
    if (!this.enablePostgres) return null;
    if (this.pgPool) return this.pgPool;
    if (!this.pgInitPromise) {
      this.pgInitPromise = (async () => {
        try {
          const pool = await ensureErpSchema();
          if (!pool) return null;
          await pool.query(TELEGRAM_SESSION_SCHEMA_SQL);
          this.pgPool = pool;
          return pool;
        } catch (err) {
          console.warn(formatRedactedServerLog('telegram-session-pg-init', err));
          return null;
        }
      })();
    }
    return this.pgInitPromise;
  }

  private async loadFileCache(): Promise<void> {
    if (this.fileLoaded) return;
    this.fileLoaded = true;
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as StoredFileEnvelope;
      if (!parsed || parsed.version !== 1 || !parsed.sessions) return;
      const key = this.getKey();
      for (const [employeeId, entry] of Object.entries(parsed.sessions)) {
        if (!entry || typeof entry.encryptedSession !== 'string') continue;
        const decrypted = decryptSessionString(entry.encryptedSession, key);
        if (!decrypted) continue;
        this.memoryCache.set(employeeId, {
          employeeId,
          sessionString: decrypted,
          account: entry.account ?? null,
          updatedAtIso: entry.updatedAtIso ?? new Date().toISOString(),
        });
      }
    } catch {
      // File does not exist yet or unreadable — start empty
    }
  }

  private async persistFileCache(): Promise<void> {
    const dir = path.dirname(this.filePath);
    const key = this.getKey();
    const sessions: StoredFileEnvelope['sessions'] = {};
    for (const [employeeId, item] of this.memoryCache.entries()) {
      sessions[employeeId] = {
        encryptedSession: encryptSessionString(item.sessionString, key),
        account: item.account,
        updatedAtIso: item.updatedAtIso,
      };
    }
    const payload: StoredFileEnvelope = { version: 1, sessions };
    try {
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      await fs.writeFile(this.filePath, JSON.stringify(payload, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
    } catch (err) {
      console.warn(formatRedactedServerLog('telegram-session-file-save', err));
    }
  }

  async load(employeeId: string): Promise<PersistedTelegramSession | null> {
    const cached = this.memoryCache.get(employeeId);
    if (cached) return cached;

    const pool = await this.getPool();
    if (pool) {
      try {
        const res = await pool.query<{
          employee_id: string;
          encrypted_session: string;
          account_json: TelegramAccountInfo | null;
          updated_at: Date;
        }>(
          `SELECT employee_id, encrypted_session, account_json, updated_at
           FROM public.erp_telegram_sessions
           WHERE employee_id = $1`,
          [employeeId]
        );
        if (res.rows.length > 0) {
          const row = res.rows[0];
          const decrypted = decryptSessionString(row.encrypted_session, this.getKey());
          if (decrypted) {
            const session: PersistedTelegramSession = {
              employeeId: row.employee_id,
              sessionString: decrypted,
              account: row.account_json ?? null,
              updatedAtIso: row.updated_at?.toISOString?.() ?? new Date().toISOString(),
            };
            this.memoryCache.set(employeeId, session);
            return session;
          }
        }
      } catch (err) {
        console.warn(formatRedactedServerLog('telegram-session-pg-load', err));
      }
    }

    await this.loadFileCache();
    return this.memoryCache.get(employeeId) ?? null;
  }

  async save(
    employeeId: string,
    sessionString: string,
    account: TelegramAccountInfo | null
  ): Promise<void> {
    const updatedAtIso = new Date().toISOString();
    const record: PersistedTelegramSession = {
      employeeId,
      sessionString,
      account,
      updatedAtIso,
    };
    this.memoryCache.set(employeeId, record);

    const encrypted = encryptSessionString(sessionString, this.getKey());
    const pool = await this.getPool();
    if (pool) {
      try {
        await pool.query(
          `INSERT INTO public.erp_telegram_sessions (employee_id, encrypted_session, account_json, updated_at)
           VALUES ($1, $2, $3::jsonb, NOW())
           ON CONFLICT (employee_id)
           DO UPDATE SET encrypted_session = EXCLUDED.encrypted_session,
                         account_json = EXCLUDED.account_json,
                         updated_at = NOW()`,
          [employeeId, encrypted, account ? JSON.stringify(account) : null]
        );
        return;
      } catch (err) {
        console.warn(formatRedactedServerLog('telegram-session-pg-save', err));
      }
    }

    await this.loadFileCache();
    this.memoryCache.set(employeeId, record);
    await this.persistFileCache();
  }

  async remove(employeeId: string): Promise<void> {
    this.memoryCache.delete(employeeId);

    const pool = await this.getPool();
    if (pool) {
      try {
        await pool.query(`DELETE FROM public.erp_telegram_sessions WHERE employee_id = $1`, [
          employeeId,
        ]);
      } catch (err) {
        console.warn(formatRedactedServerLog('telegram-session-pg-delete', err));
      }
    }

    await this.loadFileCache();
    this.memoryCache.delete(employeeId);
    await this.persistFileCache();
  }
}
