/**
 * Strict validation helpers for /docslib return URLs and external links.
 * Prevents open redirects, protocol-relative bypasses, CRLF injection, and javascript: URIs.
 */

const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F\\]/;

export function isSafeDocsLibPath(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const candidate = raw.trim();
  if (!candidate) return false;
  if (CONTROL_CHAR_REGEX.test(candidate)) return false;
  if (candidate.startsWith('//')) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) return false;

  const pathPart = candidate.split('?')[0].split('#')[0];
  if (pathPart !== '/docslib' && !pathPart.startsWith('/docslib/')) {
    return false;
  }

  // Reject path traversal segments
  const segments = pathPart.split('/');
  if (segments.some((seg) => seg === '..')) {
    return false;
  }

  return true;
}

export function getSafeDocsLibReturnUrl(raw: unknown, fallback = '/docslib'): string {
  if (isSafeDocsLibPath(raw)) {
    return raw.trim();
  }
  return fallback;
}

export function buildLoginRedirectUrl(currentDocsUrl: string): string {
  const safeTarget = getSafeDocsLibReturnUrl(currentDocsUrl, '/docslib');
  return `/?next=${encodeURIComponent(safeTarget)}`;
}

export function sanitizeExternalHref(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) return null;
  if (trimmed.startsWith('/docslib')) return trimmed;
  if (trimmed.startsWith('#')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
