import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REJECTED_KEY_TTL_MS = 5 * 60_000;
const rejectedKeyExpiries = new Map<string, number>();

function hashKeyForCache(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex');
}

export function isUsableGeminiApiKey(key?: string | null): boolean {
  const trimmed = key?.trim() ?? '';
  if (!trimmed) return false;
  if (trimmed.startsWith('__AISTUDIO_SECRET_')) return false;
  // Google AI Studio / generativelanguage API keys start with AIza...; OAuth/preview AQ. tokens fail with ACCESS_TOKEN_TYPE_UNSUPPORTED (401)
  if (trimmed.startsWith('AQ.')) return false;
  return true;
}

export function isGeminiAuthFailure(err: unknown): boolean {
  const errObj = err as { status?: number; message?: string } | null;
  const status = typeof errObj?.status === 'number' ? errObj.status : undefined;
  const msg = typeof errObj?.message === 'string' ? errObj.message : '';
  if (status === 401 || status === 403) return true;
  return (
    msg.includes('API key not valid') ||
    msg.includes('ACCESS_TOKEN_TYPE_UNSUPPORTED') ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('UNAUTHENTICATED')
  );
}

export function markGeminiAuthRejected(key?: string | null): void {
  const trimmed = key?.trim() ?? '';
  if (!trimmed) return;
  rejectedKeyExpiries.set(hashKeyForCache(trimmed), Date.now() + REJECTED_KEY_TTL_MS);
}

export function isGeminiAuthRejected(key?: string | null): boolean {
  const trimmed = key?.trim() ?? '';
  if (!trimmed) return false;
  const hash = hashKeyForCache(trimmed);
  const exp = rejectedKeyExpiries.get(hash);
  if (!exp) return false;
  if (Date.now() >= exp) {
    rejectedKeyExpiries.delete(hash);
    return false;
  }
  return true;
}

export function clearRejectedGeminiKeysForTest(): void {
  rejectedKeyExpiries.clear();
}

export const resolveApiKey = (): string | null => {
  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (isUsableGeminiApiKey(envKey) && !isGeminiAuthRejected(envKey)) {
    return envKey!;
  }

  const rootDir = path.resolve(__dirname, '..');
  const candidateFiles = [
    path.join(rootDir, '.env'),
    path.join(rootDir, '.env.local'),
    path.join(__dirname, '.env'),
    path.join(__dirname, '.env.local'),
  ];

  for (const filePath of candidateFiles) {
    try {
      if (fs.existsSync(filePath)) {
        const fileContent = fs.readFileSync(filePath, 'utf8');
        const match = fileContent.match(/^\s*GEMINI_API_KEY=["']?([^"'\r\n]+)["']?/m);
        if (match && match[1]) {
          const val = match[1].trim();
          if (isUsableGeminiApiKey(val) && !isGeminiAuthRejected(val)) {
            process.env.GEMINI_API_KEY = val;
            return val;
          }
        }
      }
    } catch {
      // Ignore read errors
    }
  }

  return null;
};

export const getAiClient = (): GoogleGenAI | null => {
  const apiKey = resolveApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};
