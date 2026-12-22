import type { NextFunction, Request, Response } from 'express';

export interface PublicErrorPayload {
  ok: false;
  error: string;
  message: string;
  retryAfterSeconds?: number;
}

export class AppSecurityError extends Error {
  public readonly statusCode: number;
  public readonly publicCode: string;
  public readonly publicMessage: string;
  public readonly retryAfterSeconds?: number;

  constructor(
    statusCode: number,
    publicCode: string,
    publicMessage: string,
    internalMessage?: string,
    retryAfterSeconds?: number
  ) {
    super(internalMessage || publicMessage);
    this.name = 'AppSecurityError';
    this.statusCode = statusCode;
    this.publicCode = publicCode;
    this.publicMessage = publicMessage;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const INTERNAL_SENSITIVE_PATTERN =
  /(?:[A-Za-z]:\\|\/(?:app|Users|home|var|etc|usr|tmp)\/|\bat\s+\S+\s*\(|ENOENT|EACCES|ECONNREFUSED|ETIMEDOUT|SyntaxError|TypeError|ReferenceError|GEMINI_API_KEY|AUTH_SESSION_SECRET|scrypt)/i;

export function sanitizePublicError(error: unknown): {
  statusCode: number;
  body: PublicErrorPayload;
} {
  if (error instanceof AppSecurityError) {
    const body: PublicErrorPayload = {
      ok: false,
      error: error.publicCode,
      message: error.publicMessage,
    };
    if (typeof error.retryAfterSeconds === 'number') {
      body.retryAfterSeconds = error.retryAfterSeconds;
    }
    return { statusCode: error.statusCode, body };
  }

  const errObj = error as { status?: number; statusCode?: number; type?: string; message?: string } | null;

  if (errObj?.type === 'entity.too.large' || errObj?.status === 413 || errObj?.statusCode === 413) {
    return {
      statusCode: 413,
      body: {
        ok: false,
        error: 'PAYLOAD_TOO_LARGE',
        message: 'Розмір запиту перевищує допустимий ліміт.',
      },
    };
  }

  if (
    error instanceof SyntaxError &&
    (errObj?.status === 400 || errObj?.statusCode === 400 || errObj?.type === 'entity.parse.failed')
  ) {
    return {
      statusCode: 400,
      body: {
        ok: false,
        error: 'INVALID_JSON',
        message: 'Некоректний формат JSON у тілі запиту.',
      },
    };
  }

  const rawStatus =
    typeof errObj?.statusCode === 'number'
      ? errObj.statusCode
      : typeof errObj?.status === 'number'
      ? errObj.status
      : 500;
  const safeStatus = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;

  // Never leak stack traces, paths, SDK JSON payloads, or internal error strings
  const defaultMsg =
    safeStatus === 400
      ? 'Некоректні параметри запиту.'
      : safeStatus === 401
      ? 'Потрібна авторизація.'
      : safeStatus === 403
      ? 'Недостатньо прав доступу.'
      : safeStatus === 404
      ? 'Запитуваний ресурс не знайдено.'
      : safeStatus === 429
      ? 'Забагато запитів. Будь ласка, спробуйте пізніше.'
      : 'Внутрішня помилка сервера. Спробуйте пізніше.';

  return {
    statusCode: safeStatus,
    body: {
      ok: false,
      error: safeStatus >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
      message: defaultMsg,
    },
  };
}

export function formatRedactedServerLog(context: string, error: unknown): string {
  const rawMessage = error instanceof Error ? error.message : String(error ?? 'Unknown error');
  const scrubbed = INTERNAL_SENSITIVE_PATTERN.test(rawMessage)
    ? '[redacted internal error details]'
    : rawMessage.slice(0, 200);
  return `[${context}] ${scrubbed}`;
}

export function safeErrorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  const { statusCode, body } = sanitizePublicError(err);
  const isExpectedAuthChallenge = err instanceof AppSecurityError && statusCode === 401;
  if (!isExpectedAuthChallenge) {
    console.error(formatRedactedServerLog('express-error', err));
  }
  if (typeof body.retryAfterSeconds === 'number') {
    res.setHeader('Retry-After', String(body.retryAfterSeconds));
  }
  res.status(statusCode).json(body);
}
