import type { NextFunction, Request, Response } from 'express';

const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const DOCUMENT_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  IS_PRODUCTION ? "connect-src 'self' https: wss:" : "connect-src 'self' https: ws: wss:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.usercontent.goog",
].join('; ');

export function applySecurityHeaders(isApiRoute: boolean, res: Response): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

  if (isApiRoute) {
    res.setHeader('Content-Security-Policy', API_CSP);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  } else {
    res.setHeader('Content-Security-Policy', DOCUMENT_CSP);
  }
}

export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  const path = req.path || req.url || '';
  const isDocsLibHtml = path === '/docslib' || path.startsWith('/docslib/');
  const isDocsLibApi = path === '/api/docs' || path.startsWith('/api/docs/');
  const isApi =
    path.startsWith('/api') ||
    path.startsWith('/ai/') ||
    path.startsWith('/auth/') ||
    path.startsWith('/assistant/');
  applySecurityHeaders(isApi, res);
  if (isDocsLibHtml || isDocsLibApi) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
  }
  next();
}
