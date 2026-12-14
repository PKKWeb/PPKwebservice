import type { Request } from 'express';

export interface RateLimitDecision {
  allowed: boolean;
  remainingAttempts: number;
  retryAfterSeconds: number;
}

interface BucketRecord {
  failures: number[];
  lockedUntil: number;
  lastSeen: number;
}

export interface LoginRateLimiterOptions {
  maxAttempts?: number;
  windowMs?: number;
  lockoutMs?: number;
  maxBuckets?: number;
}

export class LoginRateLimiter {
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly lockoutMs: number;
  private readonly maxBuckets: number;
  private readonly buckets = new Map<string, BucketRecord>();

  constructor(options: LoginRateLimiterOptions = {}) {
    this.maxAttempts = options.maxAttempts ?? 5;
    this.windowMs = options.windowMs ?? 15 * 60 * 1000;
    this.lockoutMs = options.lockoutMs ?? 15 * 60 * 1000;
    this.maxBuckets = options.maxBuckets ?? 5000;
  }

  private normalizeKeys(ip: string, identifier?: string): string[] {
    const cleanIp = (ip || 'unknown').trim().slice(0, 128);
    const keys = [`ip:${cleanIp}`];
    if (identifier && identifier.trim()) {
      const normId = identifier.trim().toLowerCase().slice(0, 160);
      keys.push(`pair:${cleanIp}:${normId}`);
    }
    return keys;
  }

  private pruneBucket(record: BucketRecord, now: number): void {
    const cutoff = now - this.windowMs;
    record.failures = record.failures.filter((ts) => ts > cutoff);
    if (record.lockedUntil <= now) {
      record.lockedUntil = 0;
    }
  }

  private evictIfNeeded(now: number): void {
    if (this.buckets.size < this.maxBuckets) return;
    for (const [k, rec] of this.buckets.entries()) {
      this.pruneBucket(rec, now);
      if (rec.failures.length === 0 && rec.lockedUntil === 0) {
        this.buckets.delete(k);
      }
    }
    while (this.buckets.size >= this.maxBuckets) {
      const oldestKey = this.buckets.keys().next().value;
      if (!oldestKey) break;
      this.buckets.delete(oldestKey);
    }
  }

  public check(ip: string, identifier?: string, now = Date.now()): RateLimitDecision {
    const keys = this.normalizeKeys(ip, identifier);
    let maxLockedUntil = 0;
    let minRemaining = this.maxAttempts;

    for (const key of keys) {
      const rec = this.buckets.get(key);
      if (!rec) continue;
      this.pruneBucket(rec, now);
      if (rec.lockedUntil > maxLockedUntil) {
        maxLockedUntil = rec.lockedUntil;
      }
      // IP bucket gets 3x threshold so shared office NAT doesn't lock out unrelated staff immediately
      const limit = key.startsWith('ip:') ? this.maxAttempts * 3 : this.maxAttempts;
      const remaining = Math.max(0, limit - rec.failures.length);
      if (remaining < minRemaining) {
        minRemaining = remaining;
      }
    }

    if (maxLockedUntil > now) {
      return {
        allowed: false,
        remainingAttempts: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((maxLockedUntil - now) / 1000)),
      };
    }

    return {
      allowed: true,
      remainingAttempts: minRemaining,
      retryAfterSeconds: 0,
    };
  }

  public recordFailure(ip: string, identifier?: string, now = Date.now()): RateLimitDecision {
    this.evictIfNeeded(now);
    const keys = this.normalizeKeys(ip, identifier);

    for (const key of keys) {
      const existing = this.buckets.get(key) ?? { failures: [], lockedUntil: 0, lastSeen: now };
      this.pruneBucket(existing, now);
      existing.failures.push(now);
      existing.lastSeen = now;

      const limit = key.startsWith('ip:') ? this.maxAttempts * 3 : this.maxAttempts;
      if (existing.failures.length >= limit) {
        existing.lockedUntil = now + this.lockoutMs;
      }
      this.buckets.set(key, existing);
    }

    return this.check(ip, identifier, now);
  }

  public recordSuccess(ip: string, identifier?: string): void {
    const keys = this.normalizeKeys(ip, identifier);
    for (const key of keys) {
      if (key.startsWith('pair:')) {
        this.buckets.delete(key);
      }
    }
  }

  public clearAll(): void {
    this.buckets.clear();
  }
}

export function extractClientIp(req: Request): string {
  // Rely on Express req.ip (respecting `app.set('trust proxy', 1)`)
  return req.ip || req.socket?.remoteAddress || 'unknown';
}
