import React, { useState } from 'react';
import { AlertTriangle, Check, Copy, Info, Link2 } from 'lucide-react';
import { sanitizeExternalHref } from '../utils/safeReturnUrl.ts';

export interface TocItem {
  id: string;
  text: string;
  level: number;
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*_~]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 64) || 'section';
}

export function extractTocFromMarkdown(markdown: string): TocItem[] {
  const items: TocItem[] = [];
  const used = new Map<string, number>();
  let inCode = false;
  for (const rawLine of markdown.split('\n')) {
    const line = rawLine.trimEnd();
    if (line.startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const match = line.match(/^(#{1,4})\s+(.+)$/);
    if (!match) continue;
    const level = match[1].length;
    const text = match[2].replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/[`*]/g, '').trim();
    let id = slugifyHeading(text);
    const count = used.get(id) ?? 0;
    used.set(id, count + 1);
    if (count > 0) id = `${id}-${count + 1}`;
    items.push({ id, text, level });
  }
  return items;
}

interface WikiTarget {
  id: string;
  slug: string;
  title: string;
}

interface MarkdownRendererProps {
  markdown: string;
  linkTargets: WikiTarget[];
  onNavigateSlug: (slug: string) => void;
  lightMode: boolean;
}

const CodeBlock: React.FC<{ code: string; language: string; lightMode: boolean }> = ({
  code,
  language,
  lightMode,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      className={`my-4 rounded-xl border overflow-hidden ${
        lightMode
          ? 'bg-[#F3F4F6] border-[#E2E4E9]'
          : 'bg-[#0D0E10] border-[#303238]'
      }`}
    >
      <div
        className={`flex items-center justify-between px-3.5 py-2 border-b text-[11px] font-mono ${
          lightMode
            ? 'bg-[#E9EBEF] border-[#E2E4E9] text-[#525866]'
            : 'bg-[#151619] border-[#303238] text-[#9A9FA9]'
        }`}
      >
        <span>{language || 'text'}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
            lightMode
              ? 'hover:bg-[#DCE0E6] text-[#353A45]'
              : 'hover:bg-[#25272D] text-[#D4D6DC]'
          }`}
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Скопійовано' : 'Копіювати'}</span>
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[12.5px] leading-relaxed font-mono">
        <code className={lightMode ? 'text-[#1E222B]' : 'text-[#E7E8EA]'}>{code}</code>
      </pre>
    </div>
  );
};

function renderInline(
  text: string,
  targetByKey: Map<string, WikiTarget>,
  onNavigateSlug: (slug: string) => void,
  lightMode: boolean,
  keyPrefix: string
): React.ReactNode[] {
  // Pure React tokenization: wiki-links, inline code, bold, italic, markdown links
  const pattern =
    /(\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)]+)\))/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-${idx++}`;
    if (match[2] !== undefined) {
      // Wiki-link [[slug|label]] or [[slug]]
      const rawRef = match[2].trim();
      const customLabel = match[3]?.trim();
      const target = targetByKey.get(rawRef.toLowerCase());
      if (target) {
        parts.push(
          <button
            key={key}
            type="button"
            onClick={() => onNavigateSlug(target.slug)}
            className={`inline-flex items-center gap-1 font-medium underline decoration-dotted underline-offset-4 transition-colors cursor-pointer ${
              lightMode
                ? 'text-[#6D4AFF] hover:text-[#4F2EE5]'
                : 'text-[#A995FF] hover:text-[#C7BAFF]'
            }`}
          >
            <Link2 className="w-3 h-3 shrink-0 opacity-75" />
            <span>{customLabel || target.title}</span>
          </button>
        );
      } else {
        parts.push(
          <span
            key={key}
            title="Документ недоступний або обмежений вашою роллю"
            className={`px-1 rounded text-[0.92em] ${
              lightMode ? 'bg-[#F0F1F4] text-[#6B7280]' : 'bg-[#23252B] text-[#8E939E]'
            }`}
          >
            {customLabel || rawRef}
          </span>
        );
      }
    } else if (match[4] !== undefined) {
      parts.push(
        <code
          key={key}
          className={`px-1.5 py-0.5 rounded-md font-mono text-[0.87em] ${
            lightMode
              ? 'bg-[#EEF0F4] text-[#4C1D95]'
              : 'bg-[#1D1F23] border border-[#303238] text-[#C8BCFF]'
          }`}
        >
          {match[4]}
        </code>
      );
    } else if (match[5] !== undefined) {
      parts.push(
        <strong key={key} className={lightMode ? 'font-semibold text-[#111318]' : 'font-semibold text-white'}>
          {renderInline(match[5], targetByKey, onNavigateSlug, lightMode, `${key}-b`)}
        </strong>
      );
    } else if (match[6] !== undefined) {
      parts.push(
        <em key={key} className="italic">
          {match[6]}
        </em>
      );
    } else if (match[7] !== undefined && match[8] !== undefined) {
      const safeHref = sanitizeExternalHref(match[8]);
      if (safeHref?.startsWith('/docslib/')) {
        const slug = safeHref.replace('/docslib/', '').split('?')[0].split('#')[0];
        parts.push(
          <button
            key={key}
            type="button"
            onClick={() => onNavigateSlug(slug)}
            className={`underline underline-offset-4 cursor-pointer ${
              lightMode ? 'text-[#6D4AFF] hover:text-[#4F2EE5]' : 'text-[#A995FF] hover:text-[#C7BAFF]'
            }`}
          >
            {match[7]}
          </button>
        );
      } else if (safeHref) {
        parts.push(
          <a
            key={key}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-4 ${
              lightMode ? 'text-[#6D4AFF] hover:text-[#4F2EE5]' : 'text-[#A995FF] hover:text-[#C7BAFF]'
            }`}
          >
            {match[7]}
          </a>
        );
      } else {
        parts.push(match[7]);
      }
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  markdown,
  linkTargets,
  onNavigateSlug,
  lightMode,
}) => {
  const targetByKey = new Map<string, WikiTarget>();
  for (const t of linkTargets) {
    targetByKey.set(t.slug.toLowerCase(), t);
    targetByKey.set(t.id.toLowerCase(), t);
  }

  const lines = markdown.split('\n');
  const blocks: React.ReactNode[] = [];
  const usedIds = new Map<string, number>();

  const nextHeadingId = (text: string) => {
    const clean = text.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/[`*]/g, '').trim();
    const base = slugifyHeading(clean);
    const count = usedIds.get(base) ?? 0;
    usedIds.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  };

  let i = 0;
  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(<CodeBlock key={`code-${i}`} code={codeLines.join('\n')} language={lang} lightMode={lightMode} />);
      continue;
    }

    // Heading
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const content = hMatch[2].trim();
      const id = nextHeadingId(content);
      const inline = renderInline(content, targetByKey, onNavigateSlug, lightMode, `h-${i}`);
      const color = lightMode ? 'text-[#111318]' : 'text-[#F3F4F6]';
      if (level === 1) {
        blocks.push(
          <h1 id={id} key={`h-${i}`} className={`scroll-mt-20 mt-8 mb-3 text-2xl font-bold tracking-tight ${color}`}>
            {inline}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            id={id}
            key={`h-${i}`}
            className={`scroll-mt-20 mt-8 mb-3 pb-2 border-b text-[19px] font-semibold tracking-tight ${color} ${
              lightMode ? 'border-[#E5E7EB]' : 'border-[#26282E]'
            }`}
          >
            {inline}
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3 id={id} key={`h-${i}`} className={`scroll-mt-20 mt-6 mb-2 text-[16px] font-semibold ${color}`}>
            {inline}
          </h3>
        );
      } else {
        blocks.push(
          <h4 id={id} key={`h-${i}`} className={`scroll-mt-20 mt-5 mb-2 text-[14px] font-semibold ${color}`}>
            {inline}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    // Callout / Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const first = quoteLines[0] ?? '';
      const calloutMatch = first.match(/^\[!(INFO|WARNING|NOTE|TIP)\]\s*(.*)$/i);
      if (calloutMatch) {
        const kind = calloutMatch[1].toUpperCase();
        const title = calloutMatch[2] || kind;
        const bodyLines = quoteLines.slice(1);
        const isWarn = kind === 'WARNING';
        blocks.push(
          <div
            key={`co-${i}`}
            className={`my-4 rounded-xl border px-4 py-3.5 text-[13.5px] leading-relaxed ${
              isWarn
                ? lightMode
                  ? 'bg-[#FFFBEB] border-[#FCD34D] text-[#78350F]'
                  : 'bg-[#261E10] border-[#6B4E16] text-[#FDE68A]'
                : lightMode
                ? 'bg-[#F5F3FF] border-[#DDD6FE] text-[#3B0764]'
                : 'bg-[#1B1728] border-[#433375] text-[#DDD6FE]'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold mb-1.5">
              {isWarn ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <Info className="w-4 h-4 shrink-0" />}
              <span>{title}</span>
            </div>
            <div className="space-y-1">
              {bodyLines.map((bl, bi) => (
                <p key={bi}>{renderInline(bl, targetByKey, onNavigateSlug, lightMode, `co-${i}-${bi}`)}</p>
              ))}
            </div>
          </div>
        );
      } else {
        blocks.push(
          <blockquote
            key={`bq-${i}`}
            className={`my-4 pl-4 border-l-2 italic text-[14px] leading-relaxed ${
              lightMode ? 'border-[#8B6BFF] text-[#4B5563]' : 'border-[#8B6BFF] text-[#B4B9C3]'
            }`}
          >
            {quoteLines.map((ql, qi) => (
              <p key={qi}>{renderInline(ql, targetByKey, onNavigateSlug, lightMode, `bq-${i}-${qi}`)}</p>
            ))}
          </blockquote>
        );
      }
      continue;
    }

    // Markdown table
    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|[\s:-]+\|/.test(lines[i + 1].trim())) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(trimmed);
      i += 2; // Skip header & separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className={`my-5 rounded-xl border overflow-x-auto ${
            lightMode ? 'border-[#E2E4E9]' : 'border-[#303238]'
          }`}
        >
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className={lightMode ? 'bg-[#F3F4F6] text-[#111318]' : 'bg-[#1D1F23] text-[#F3F4F6]'}>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className={`px-3.5 py-2.5 font-semibold border-b whitespace-nowrap ${
                      lightMode ? 'border-[#E2E4E9]' : 'border-[#303238]'
                    }`}
                  >
                    {renderInline(h, targetByKey, onNavigateSlug, lightMode, `th-${i}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr
                  key={ri}
                  className={
                    lightMode
                      ? 'border-t border-[#ECEDF0] hover:bg-[#F9FAFB]'
                      : 'border-t border-[#24262C] hover:bg-[#191B1F]'
                  }
                >
                  {r.map((cell, ci) => (
                    <td
                      key={ci}
                      className={`px-3.5 py-2.5 align-top leading-relaxed ${
                        lightMode ? 'text-[#2D323E]' : 'text-[#D4D6DC]'
                      }`}
                    >
                      {renderInline(cell, targetByKey, onNavigateSlug, lightMode, `td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-3 space-y-1.5 pl-5 list-disc marker:text-[#8B6BFF]">
          {items.map((item, ii) => (
            <li key={ii} className={`text-[14.5px] leading-relaxed ${lightMode ? 'text-[#262A34]' : 'text-[#D8DBE0]'}`}>
              {renderInline(item, targetByKey, onNavigateSlug, lightMode, `ul-${i}-${ii}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-3 space-y-1.5 pl-5 list-decimal marker:text-[#8B6BFF] marker:font-semibold">
          {items.map((item, ii) => (
            <li key={ii} className={`text-[14.5px] leading-relaxed ${lightMode ? 'text-[#262A34]' : 'text-[#D8DBE0]'}`}>
              {renderInline(item, targetByKey, onNavigateSlug, lightMode, `ol-${i}-${ii}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (join contiguous plain lines)
    const pLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !lines[i].trim().startsWith('|') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      pLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p
        key={`p-${i}`}
        className={`my-3 text-[14.5px] leading-[1.7] ${lightMode ? 'text-[#262A34]' : 'text-[#D8DBE0]'}`}
      >
        {renderInline(pLines.join(' '), targetByKey, onNavigateSlug, lightMode, `p-${i}`)}
      </p>
    );
  }

  return <div className="min-w-0 break-words">{blocks}</div>;
};
