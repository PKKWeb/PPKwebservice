const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const BIDI_OVERRIDE_REGEX = /[\u202A-\u202E\u2066-\u2069]/g;

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '/': '&#x2F;',
};

const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

export function stripControlAndDangerousChars(input: string, maxLength = 8000): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(CONTROL_CHARS_REGEX, '')
    .replace(BIDI_OVERRIDE_REGEX, '')
    .slice(0, maxLength);
}

export function sanitizePlainText(input: string, maxLength = 4000): string {
  return stripControlAndDangerousChars(input, maxLength).trim();
}

export function escapeHtml(input: string): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[&<>"'/]/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

export function sanitizeSafeUrl(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string') return null;
  const cleaned = stripControlAndDangerousChars(rawUrl, 2048).trim();
  if (!cleaned) return null;

  // Reject scheme-obfuscated whitespace/control attempts before parsing
  const compact = cleaned.replace(/[\s\u0000-\u0020]+/g, '');
  if (/^(javascript|data|vbscript|file):/i.test(compact)) {
    return null;
  }

  // Allow safe root-relative paths
  if (cleaned.startsWith('/') && !cleaned.startsWith('//')) {
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (!SAFE_URL_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface SanitizedAssistantTable {
  headers: string[];
  rows: string[][];
}

export interface SanitizedAssistantReply {
  text: string;
  table?: SanitizedAssistantTable;
  note?: string;
  clientQuote?: string;
  footerAction?: string;
  model?: string;
}

export function sanitizeAssistantReply(raw: unknown): SanitizedAssistantReply {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const text = sanitizePlainText(typeof source.text === 'string' ? source.text : '', 6000) || 'Відповідь отримана.';

  let table: SanitizedAssistantTable | undefined;
  if (source.table && typeof source.table === 'object' && !Array.isArray(source.table)) {
    const rawTable = source.table as Record<string, unknown>;
    if (Array.isArray(rawTable.headers) && Array.isArray(rawTable.rows)) {
      const headers = rawTable.headers
        .slice(0, 12)
        .map((h) => sanitizePlainText(typeof h === 'string' ? h : String(h ?? ''), 120));
      const rows = rawTable.rows
        .slice(0, 50)
        .filter((r): r is unknown[] => Array.isArray(r))
        .map((row) =>
          row.slice(0, 12).map((cell) => sanitizePlainText(typeof cell === 'string' ? cell : String(cell ?? ''), 240))
        );
      if (headers.length > 0) {
        table = { headers, rows };
      }
    }
  }

  const note =
    typeof source.note === 'string' ? sanitizePlainText(source.note, 1500) || undefined : undefined;
  const clientQuote =
    typeof source.clientQuote === 'string'
      ? sanitizePlainText(source.clientQuote, 2000) || undefined
      : undefined;
  const footerAction =
    typeof source.footerAction === 'string'
      ? sanitizePlainText(source.footerAction, 300) || undefined
      : undefined;
  const model =
    typeof source.model === 'string' ? sanitizePlainText(source.model, 80) || undefined : undefined;

  return {
    text,
    table,
    note,
    clientQuote,
    footerAction,
    model,
  };
}
