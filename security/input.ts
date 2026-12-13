import express, { type ErrorRequestHandler, type RequestHandler } from 'express';

// Compatibility field from older clients. Never use it for authorization.
export function validLegacyClassId(value: unknown): boolean {
  return value === undefined || (typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value)
    && !Object.hasOwn(Object.prototype, value) && value !== 'prototype');
}

// Only accept JSON objects with the fields defined for this particular endpoint.
export function fields(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return (prototype === null || prototype === Object.prototype)
    && Object.keys(value).every(key => keys.includes(key));
}

export function jsonBody(limit: number) {
  const parse = express.json({ limit });
  const check: RequestHandler = (req, res, next) => {
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'JSON_REQUIRED' });
      return;
    }
    if (Number(req.get('content-length')) > limit) {
      res.status(413).json({ error: 'BODY_TOO_LARGE' });
      return;
    }
    // server.ts or the platform may have already consumed the stream.
    if (req.readableEnded && req.body !== undefined) {
      try {
        if (Buffer.byteLength(JSON.stringify(req.body)) > limit) {
          res.status(413).json({ error: 'BODY_TOO_LARGE' });
          return;
        }
      } catch {
        res.status(400).json({ error: 'INVALID_INPUT' });
        return;
      }
      next();
      return;
    }
    parse(req, res, next);
  };
  const invalid: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err.status === 413) res.status(413).json({ error: 'BODY_TOO_LARGE' });
    else if (err.status === 415) res.status(415).json({ error: 'UNSUPPORTED_ENCODING' });
    else res.status(400).json({ error: 'INVALID_INPUT' });
  };
  return [check, invalid];
}
