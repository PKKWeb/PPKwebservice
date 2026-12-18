import React, { useMemo, useState, useEffect, useRef } from 'react';
import { Search, X, FileText, Users, Package, ArrowLeftRight } from 'lucide-react';
import type { Client, NavScreenId, Order, Product, StoreTransfer } from '../types/crm';
import { formatCurrencyUk } from '../utils/formatters';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  allowedScreens: NavScreenId[];
  orders: Order[];
  clients: Client[];
  products: Product[];
  transfers: StoreTransfer[];
  onSelectOrder: (orderId: string) => void;
  onNavigate: (screen: NavScreenId) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  onClose,
  allowedScreens,
  orders,
  clients,
  products,
  transfers,
  onSelectOrder,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const canOrders = allowedScreens.includes('orders');
  const canClients = allowedScreens.includes('clients');
  const canWarehouse = allowedScreens.includes('warehouse');
  const canProducts = allowedScreens.includes('products');
  const canTransfers = allowedScreens.includes('transfers');

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedOrders = canOrders
      ? orders
          .filter(
            (o) =>
              !q ||
              o.number.toLowerCase().includes(q) ||
              o.clientName.toLowerCase().includes(q) ||
              (o.ttn ?? '').includes(q)
          )
          .slice(0, 4)
      : [];

    const matchedClients = canClients
      ? clients
          .filter(
            (c) =>
              !q ||
              c.name.toLowerCase().includes(q) ||
              c.phone.toLowerCase().includes(q) ||
              c.contactName.toLowerCase().includes(q)
          )
          .slice(0, 3)
      : [];

    const matchedProducts =
      canWarehouse || canProducts
        ? products
            .filter(
              (p) =>
                !q ||
                p.name.toLowerCase().includes(q) ||
                p.code1C.toLowerCase().includes(q) ||
                p.barcode.includes(q)
            )
            .slice(0, 3)
        : [];

    const matchedTransfers = canTransfers
      ? transfers
          .filter(
            (t) =>
              !q ||
              t.number.toLowerCase().includes(q) ||
              t.fromOutlet.toLowerCase().includes(q) ||
              t.toOutlet.toLowerCase().includes(q) ||
              t.items.some((it) => it.productName.toLowerCase().includes(q))
          )
          .slice(0, 3)
      : [];

    return { matchedOrders, matchedClients, matchedProducts, matchedTransfers };
  }, [query, orders, clients, products, transfers, canOrders, canClients, canWarehouse, canProducts, canTransfers]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-[#12141A]/30 dark:bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Глобальний пошук по CRM"
        className="glass-card w-full max-w-[640px] rounded-[24px] p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-3 py-2.5 rounded-[16px] bg-white/80 dark:bg-white/10 border border-white dark:border-white/15">
          <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Пошук по доступних розділах…"
            className="w-full bg-transparent text-[14px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити пошук"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-3 max-h-[380px] overflow-y-auto space-y-3 pr-1">
          {results.matchedOrders.length > 0 && (
            <div>
              <div className="text-[11px] font-semibold text-[#8A91A3] dark:text-[#A8B7CE] px-2 mb-1">
                Замовлення
              </div>
              {results.matchedOrders.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => {
                    onSelectOrder(o.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-[12px] hover:bg-white/75 dark:hover:bg-white/10 text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <FileText className="w-4 h-4 text-[#1FA4DC]" />
                    <span className="text-[13.5px] font-semibold text-[#12141A] dark:text-white">
                      {o.number} {o.clientName}
                    </span>
                  </span>
                  <span className="text-[13px] font-medium text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                    {formatCurrencyUk(o.amount, 2)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {results.matchedClients.length > 0 && (
            <div>
              <div className="text-[11px] font-semibold text-[#8A91A3] dark:text-[#A8B7CE] px-2 mb-1">
                Клієнти
              </div>
              {results.matchedClients.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onNavigate('clients');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-[12px] hover:bg-white/75 dark:hover:bg-white/10 text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Users className="w-4 h-4 text-[#3F9B5B]" />
                    <span className="text-[13.5px] font-medium text-[#12141A] dark:text-white">
                      {c.name}
                    </span>
                  </span>
                  <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">{c.phone}</span>
                </button>
              ))}
            </div>
          )}

          {results.matchedProducts.length > 0 && (
            <div>
              <div className="text-[11px] font-semibold text-[#8A91A3] dark:text-[#A8B7CE] px-2 mb-1">
                Товари та склад
              </div>
              {results.matchedProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onNavigate(canWarehouse ? 'warehouse' : 'products');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-[12px] hover:bg-white/75 dark:hover:bg-white/10 text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Package className="w-4 h-4 text-[#E5A924]" />
                    <span className="text-[13.5px] font-medium text-[#12141A] dark:text-white">
                      {p.name}
                    </span>
                  </span>
                  <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                    Склад: {p.stockWarehouse} {p.unit}
                  </span>
                </button>
              ))}
            </div>
          )}

          {results.matchedTransfers.length > 0 && (
            <div>
              <div className="text-[11px] font-semibold text-[#8A91A3] dark:text-[#A8B7CE] px-2 mb-1">
                Переміщення між точками
              </div>
              {results.matchedTransfers.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onNavigate('transfers');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-[12px] hover:bg-white/75 dark:hover:bg-white/10 text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ArrowLeftRight className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
                    <span className="text-[13.5px] font-medium text-[#12141A] dark:text-white truncate">
                      {t.number} · {t.fromOutlet.replace('Точка ', '')} → {t.toOutlet.replace('Точка ', '')}
                    </span>
                  </span>
                  <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] truncate max-w-[200px]">
                    {t.items.map((it) => it.productName).join(', ')}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
