import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Network, Search, X } from 'lucide-react';
import { searchDocs } from '../DocsLibApi.ts';
import type { ObjectTypeDef, SearchHit } from '../types.ts';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  objectTypes: ObjectTypeDef[];
  lightMode: boolean;
  onSelectSlug: (slug: string) => void;
  onOpenGraph: () => void;
  onOpenSearchPage: (q: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  objectTypes,
  lightMode,
  onSelectSlug,
  onOpenGraph,
  onOpenSearchPage,
}) => {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const typeMap = new Map(objectTypes.map((t) => [t.id, t]));

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    window.setTimeout(() => inputRef.current?.focus(), 20);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchDocs(query);
        if (!cancelled) {
          setHits(res.hits.slice(0, 10));
          setActiveIndex(0);
        }
      } catch {
        if (!cancelled) setHits([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((idx) => Math.min(Math.max(0, hits.length - 1), idx + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((idx) => Math.max(0, idx - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hit = hits[activeIndex];
      if (hit) {
        onSelectSlug(hit.slug);
        onClose();
      } else if (query.trim()) {
        onOpenSearchPage(query.trim());
        onClose();
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className={`w-full max-w-[600px] rounded-2xl border shadow-2xl overflow-hidden ${
          lightMode
            ? 'bg-white border-[#E2E4E9] text-[#111318]'
            : 'bg-[#151619] border-[#303238] text-[#E7E8EA]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`flex items-center gap-3 px-4 py-3.5 border-b ${
            lightMode ? 'border-[#E5E7EB]' : 'border-[#2B2D34]'
          }`}
        >
          <Search className="w-4 h-4 text-[#8B6BFF] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Пошук по модулях, API, таблицях, ролях…"
            className="flex-1 bg-transparent outline-none text-[14.5px] placeholder:text-[#8E939E]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити пошук"
            className="p-1 rounded-md hover:bg-white/10 text-[#8E939E] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto py-2">
          {loading && hits.length === 0 && (
            <div className="px-4 py-6 text-center text-xs text-[#8E939E]">Пошук…</div>
          )}
          {!loading && hits.length === 0 && (
            <div className="px-4 py-6 text-center text-xs text-[#8E939E]">
              Нічого не знайдено за запитом «{query}»
            </div>
          )}
          {hits.map((hit, idx) => {
            const def = typeMap.get(hit.objectType);
            const active = idx === activeIndex;
            return (
              <button
                key={hit.id}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  onSelectSlug(hit.slug);
                  onClose();
                }}
                className={`w-full px-4 py-2.5 flex items-start gap-3 text-left transition-colors cursor-pointer ${
                  active
                    ? lightMode
                      ? 'bg-[#F5F3FF]'
                      : 'bg-[#1F1C2E]'
                    : 'hover:bg-white/5'
                }`}
              >
                <span
                  className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: def?.color ?? '#8B6BFF' }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-semibold truncate">{hit.title}</span>
                    <span className="text-[11px] text-[#8E939E] shrink-0">{def?.label ?? hit.objectType}</span>
                  </div>
                  <p className="text-[12px] text-[#9A9FA9] line-clamp-1 mt-0.5">{hit.snippet}</p>
                </div>
                <ArrowRight className="w-3.5 h-3.5 mt-1 text-[#8E939E] shrink-0" />
              </button>
            );
          })}
        </div>

        <div
          className={`flex items-center justify-between px-4 py-2.5 border-t text-[11.5px] text-[#8E939E] ${
            lightMode ? 'bg-[#F8F9FB] border-[#E5E7EB]' : 'bg-[#111214] border-[#26282E]'
          }`}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onOpenGraph();
                onClose();
              }}
              className="inline-flex items-center gap-1 text-[#A995FF] hover:underline cursor-pointer"
            >
              <Network className="w-3.5 h-3.5" />
              <span>Увесь граф</span>
            </button>
            {query.trim() && (
              <button
                type="button"
                onClick={() => {
                  onOpenSearchPage(query.trim());
                  onClose();
                }}
                className="text-[#A995FF] hover:underline cursor-pointer"
              >
                Усі результати пошуку →
              </button>
            )}
          </div>
          <span>↑↓ вибір · Enter відкрити · Esc закрити</span>
        </div>
      </div>
    </div>
  );
};
