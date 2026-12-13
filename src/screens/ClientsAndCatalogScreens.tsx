import React, { useState } from 'react';
import {
  Search,
  Plus,
  Building2,
  Phone,
  MapPin,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import type { Client, Product } from '../types/crm';
import { formatCurrencyUk } from '../utils/formatters';
import { MobileHeaderButton } from '../components/Sidebar';

export const ClientsScreen: React.FC<{
  clients: Client[];
  onOpenMobileMenu: () => void;
  onCreateOrderForClient: (client: Client) => void;
}> = ({ clients, onOpenMobileMenu, onCreateOrderForClient }) => {
  const [search, setSearch] = useState('');
  const filtered = clients.filter(
    (c) =>
      !search.trim() ||
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.contactName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4 pb-16">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-3">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none">
            <span className="text-[#12141A] dark:text-white">Клієнти, </span>
            <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{clients.length} гостей</span>
          </h1>
        </div>
      </div>

      <div className="glass-card rounded-full h-11 px-4 max-w-[420px] flex items-center gap-2 min-w-0">
        <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Пошук гостя, телефону…"
          className="w-full min-w-0 bg-transparent text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((c) => (
          <div key={c.id} className="glass-card rounded-[24px] p-5 flex flex-col justify-between gap-4 min-w-0 overflow-hidden">
            <div className="space-y-2 min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="w-9 h-9 rounded-[10px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] inline-flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-[#12141A] dark:text-white truncate">
                      {c.name}
                    </div>
                    <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                      {c.type} · Картка {c.loyaltyCard} · {c.preferredOutlet}
                    </div>
                  </div>
                </div>
                {c.debt > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FFF5D6] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0 leading-none">
                    післяплата {formatCurrencyUk(c.debt, 2)}
                  </span>
                )}
              </div>

              <div className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9] space-y-1 pt-1 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Phone className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                  <span className="truncate">
                    {c.contactName} · <span className="tabular-nums">{c.phone}</span>
                  </span>
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                  <span className="truncate">
                    {c.city}, {c.address}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-black/5 dark:border-white/10 flex items-center justify-between gap-2">
              <div className="text-[12.5px] tabular-nums min-w-0 truncate">
                <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{c.ordersCount} зам. · </span>
                <span className="font-bold text-[#12141A] dark:text-white">{formatCurrencyUk(c.totalRevenue)}</span>
              </div>
              <button
                type="button"
                onClick={() => onCreateOrderForClient(c)}
                className="h-8 px-3.5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Замовлення</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ProductsScreen: React.FC<{
  products: Product[];
  onOpenMobileMenu: () => void;
}> = ({ products, onOpenMobileMenu }) => {
  const [search, setSearch] = useState('');
  const filtered = products.filter(
    (p) =>
      !search.trim() ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.code1C.toLowerCase().includes(search.toLowerCase()) ||
      p.barcode.includes(search)
  );

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-center gap-3">
        <MobileHeaderButton onOpen={onOpenMobileMenu} />
        <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none">
          <span className="text-[#12141A] dark:text-white">Товари, </span>
          <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{products.length} позицій</span>
        </h1>
      </div>

      <div className="glass-card rounded-full h-11 px-4 max-w-[420px] flex items-center gap-2 min-w-0">
        <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Назва, код 1С або штрихкод…"
          className="w-full min-w-0 bg-transparent text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
        />
      </div>

      <div className="glass-card rounded-[24px] p-4 overflow-x-auto min-w-0">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/5 dark:border-white/10">
              <th className="py-3 px-3 font-medium">Назва</th>
              <th className="py-3 px-3 font-medium">Категорія</th>
              <th className="py-3 px-3 font-medium">Фасування</th>
              <th className="py-3 px-3 font-medium">Од.</th>
              <th className="py-3 px-3 font-medium">Код 1С</th>
              <th className="py-3 px-3 font-medium">Штрихкод</th>
              <th className="py-3 px-3 font-medium text-right">Собівартість</th>
              <th className="py-3 px-3 font-medium text-right">Прайс</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/5 dark:divide-white/10 text-[13.5px] text-[#12141A] dark:text-white">
            {filtered.map((p) => (
              <tr key={p.id} className="h-[56px]">
                <td className="px-3 font-semibold">{p.name}</td>
                <td className="px-3 text-[#5D6475] dark:text-[#B8C5D9]">{p.category}</td>
                <td className="px-3 text-[#8A91A3] dark:text-[#A8B7CE]">{p.packDescription}</td>
                <td className="px-3 font-medium">{p.unit}</td>
                <td className="px-3 tabular-nums text-[#8A91A3] dark:text-[#A8B7CE]">{p.code1C}</td>
                <td className="px-3 tabular-nums text-[#8A91A3] dark:text-[#A8B7CE]">{p.barcode}</td>
                <td className="px-3 text-right tabular-nums text-[#8A91A3] dark:text-[#A8B7CE]">
                  {formatCurrencyUk(p.costPrice, 2)}
                </td>
                <td className="px-3 text-right font-bold tabular-nums">
                  {formatCurrencyUk(p.price, 2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const ErrorsScreen: React.FC<{ onOpenMobileMenu: () => void }> = ({ onOpenMobileMenu }) => (
  <div className="space-y-4 pb-16">
    <div className="flex items-center gap-3">
      <MobileHeaderButton onOpen={onOpenMobileMenu} />
      <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none text-[#12141A] dark:text-white">
        Помилки
      </h1>
    </div>
    <div className="glass-card rounded-[24px] p-8 flex flex-col items-center justify-center text-center gap-3 min-w-0 overflow-hidden">
      <span className="w-12 h-12 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] inline-flex items-center justify-center shrink-0">
        <AlertTriangle className="w-6 h-6" />
      </span>
      <div className="text-[16px] font-bold text-[#12141A] dark:text-white">Критичних помилок інтеграцій немає</div>
      <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
        Telegram, Instagram, Viber та обмін з 1С працюють у штатному режимі.
      </div>
    </div>
  </div>
);

export const TrashScreen: React.FC<{ onOpenMobileMenu: () => void }> = ({ onOpenMobileMenu }) => (
  <div className="space-y-4 pb-16">
    <div className="flex items-center gap-3">
      <MobileHeaderButton onOpen={onOpenMobileMenu} />
      <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none text-[#12141A] dark:text-white">
        Кошик
      </h1>
    </div>
    <div className="glass-card rounded-[24px] p-8 flex flex-col items-center justify-center text-center gap-3 min-w-0 overflow-hidden">
      <span className="w-12 h-12 rounded-full bg-white/80 dark:bg-white/10 text-[#8A91A3] dark:text-[#A8B7CE] inline-flex items-center justify-center shrink-0">
        <Trash2 className="w-6 h-6" />
      </span>
      <div className="text-[16px] font-bold text-[#12141A] dark:text-white">Кошик порожній</div>
      <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
        Видалені замовлення, ліди та документи зберігаються тут 30 днів.
      </div>
    </div>
  </div>
);
