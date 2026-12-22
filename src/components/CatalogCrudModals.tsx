import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { History, X } from 'lucide-react';
import type {
  Client,
  Order,
  PosReceipt,
  Product,
  ProductCategory,
  ProductUnit,
  RetailOutlet,
  Supplier,
} from '../types/crm';
import { RETAIL_OUTLETS } from '../utils/businessLogic';
import { formatCurrencyUk, formatQtyUk } from '../utils/formatters';
import { getTodayIso } from '../utils/dateUtils';

const CLIENT_TYPES: Client['type'][] = [
  'Постійний гість',
  'VIP-картка',
  'Клуб лояльності',
  'Передзамовлення',
];

const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Пиво розливне',
  'Пиво пляшкове',
  'Риба',
  'М’ясні снеки',
  'Горіхи та сухарики',
  'Чипси',
];

const PRODUCT_UNITS: ProductUnit[] = ['л', 'кг', '50 г', 'шт', 'уп'];

export const ClientEditorModal: React.FC<{
  initial: Client | null;
  onSave: (client: Client, isNew: boolean) => void;
  onClose: () => void;
}> = ({ initial, onSave, onClose }) => {
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState<Client['type']>(initial?.type ?? 'Постійний гість');
  const [contactName, setContactName] = useState(initial?.contactName ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [telegram, setTelegram] = useState(initial?.telegram ?? '');
  const [loyaltyCard, setLoyaltyCard] = useState(initial?.loyaltyCard ?? '');
  const [city, setCity] = useState(initial?.city ?? 'Одеса');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [preferredOutlet, setPreferredOutlet] = useState<RetailOutlet>(
    initial?.preferredOutlet ?? 'Точка «Центр»'
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const saved: Client = {
      id: initial?.id ?? `cl-${Date.now()}`,
      name: name.trim(),
      type,
      loyaltyCard: loyaltyCard.trim() || `PK-${Math.floor(1000 + Math.random() * 9000)}`,
      contactName: contactName.trim() || name.trim(),
      phone: phone.trim(),
      email: email.trim(),
      telegram: telegram.trim(),
      city: city.trim() || 'Одеса',
      address: address.trim() || preferredOutlet,
      preferredOutlet,
      ordersCount: initial?.ordersCount ?? 0,
      totalRevenue: initial?.totalRevenue ?? 0,
      totalProfit: initial?.totalProfit ?? 0,
      avgCheck: initial?.avgCheck ?? 0,
      debt: initial?.debt ?? 0,
      firstOrderDate: initial?.firstOrderDate ?? new Date().toISOString().slice(0, 10),
      lastOrderDate: initial?.lastOrderDate ?? new Date().toISOString().slice(0, 10),
      comment: initial?.comment ?? '',
    };
    onSave(saved, !initial);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9990] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[520px] max-h-[90vh] flex flex-col rounded-[24px] bg-white dark:bg-[#131F32] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/8 dark:border-white/10">
          <h2 className="text-[17px] font-bold text-[#12141A] dark:text-white">
            {initial ? 'Редагувати клієнта' : 'Новий клієнт'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
          <div className="sm:col-span-2 space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Ім’я / назва *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
              placeholder="Наприклад: Олександр Петренко"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Тип клієнта</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as Client['type'])}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            >
              {CLIENT_TYPES.map((t) => (
                <option key={t} value={t} className="bg-white dark:bg-[#162235]">
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Точка покупки</label>
            <select
              value={preferredOutlet}
              onChange={(e) => setPreferredOutlet(e.target.value as RetailOutlet)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            >
              {RETAIL_OUTLETS.map((ro) => (
                <option key={ro} value={ro} className="bg-white dark:bg-[#162235]">
                  {ro}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Контактна особа</label>
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Телефон</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
              placeholder="+380..."
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Картка лояльності</label>
            <input
              type="text"
              value={loyaltyCard}
              onChange={(e) => setLoyaltyCard(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
              placeholder="PK-1042"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Telegram</label>
            <input
              type="text"
              value={telegram}
              onChange={(e) => setTelegram(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
              placeholder="@username"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Місто</label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Примітка / адреса</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
        </div>

        <div className="px-5 py-4 border-t border-black/8 dark:border-white/10 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-full bg-black/5 dark:bg-white/10 text-[13px] font-semibold cursor-pointer"
          >
            Скасувати
          </button>
          <button
            type="submit"
            className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold cursor-pointer"
          >
            {initial ? 'Зберегти зміни' : 'Створити клієнта'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};

export const ClientHistoryModal: React.FC<{
  client: Client;
  orders: Order[];
  posReceipts: PosReceipt[];
  onClose: () => void;
}> = ({ client, orders, posReceipts, onClose }) => {
  const matchedOrders = useMemo(
    () => orders.filter((o) => o.clientId === client.id || (client.phone && o.phone === client.phone)),
    [orders, client]
  );

  const matchedReceipts = useMemo(() => {
    const cardNorm = client.loyaltyCard.trim().toLowerCase();
    const nameNorm = client.name.trim().toLowerCase();
    return posReceipts.filter((r) => {
      if (cardNorm && r.discountCardNumber?.trim().toLowerCase() === cardNorm) return true;
      if (nameNorm && r.discountCardHolder?.trim().toLowerCase() === nameNorm) return true;
      return false;
    });
  }, [posReceipts, client]);

  const combinedTotal =
    matchedOrders.reduce((s, o) => s + o.amount, 0) +
    matchedReceipts.reduce((s, r) => s + (r.isReturn ? -Math.abs(r.total) : r.total), 0);

  return createPortal(
    <div
      className="fixed inset-0 z-[9990] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[600px] max-h-[88vh] flex flex-col rounded-[24px] bg-white dark:bg-[#131F32] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/8 dark:border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-[12px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/20 text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center justify-center shrink-0">
              <History className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <div className="text-[16px] font-bold text-[#12141A] dark:text-white truncate">
                Історія покупок · {client.name}
              </div>
              <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                Картка {client.loyaltyCard} · {client.phone} · {client.preferredOutlet}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-[14px] bg-black/4 dark:bg-white/6 p-3">
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Замовлень</div>
              <div className="text-[20px] font-bold tabular-nums">{matchedOrders.length}</div>
            </div>
            <div className="rounded-[14px] bg-black/4 dark:bg-white/6 p-3">
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Чеків POS</div>
              <div className="text-[20px] font-bold tabular-nums">{matchedReceipts.length}</div>
            </div>
            <div className="rounded-[14px] bg-black/4 dark:bg-white/6 p-3">
              <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Сума (збіги)</div>
              <div className="text-[17px] font-bold tabular-nums">{formatCurrencyUk(combinedTotal)}</div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[12.5px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
              Замовлення на точках ({matchedOrders.length})
            </div>
            {matchedOrders.length === 0 ? (
              <div className="text-[12.5px] text-[#8A91A3] py-2">Немає знайдених замовлень.</div>
            ) : (
              <div className="divide-y divide-black/6 dark:divide-white/8 rounded-[14px] border border-black/8 dark:border-white/10">
                {matchedOrders.map((o) => (
                  <div key={o.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-[13px]">
                    <div className="min-w-0">
                      <div className="font-semibold">Замовлення {o.number}</div>
                      <div className="text-[11.5px] text-[#8A91A3]">{o.date} · {o.paymentStatus === 'paid' ? 'Оплачено' : 'Не оплачено'}</div>
                    </div>
                    <div className="font-bold tabular-nums shrink-0">{formatCurrencyUk(o.amount, 2)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="text-[12.5px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
              Чеки POS за дисконтною карткою ({matchedReceipts.length})
            </div>
            {matchedReceipts.length === 0 ? (
              <div className="text-[12.5px] text-[#8A91A3] py-2">
                Чеки ще не прив’язані до картки {client.loyaltyCard}.
              </div>
            ) : (
              <div className="divide-y divide-black/6 dark:divide-white/8 rounded-[14px] border border-black/8 dark:border-white/10">
                {matchedReceipts.map((r) => (
                  <div key={r.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-[13px]">
                    <div className="min-w-0">
                      <div className="font-semibold">
                        {r.isReturn ? '↩ ' : ''}Чек №{r.number} · {r.outlet}
                      </div>
                      <div className="text-[11.5px] text-[#8A91A3] truncate">
                        {r.date} {r.time} · {r.items.map((it) => `${it.name} × ${formatQtyUk(it.qty, it.unit)}`).join(', ')}
                      </div>
                    </div>
                    <div className={`font-bold tabular-nums shrink-0 ${r.isReturn ? 'text-[#A82419]' : ''}`}>
                      {r.isReturn ? `-${formatCurrencyUk(Math.abs(r.total), 2)}` : formatCurrencyUk(r.total, 2)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const ProductEditorModal: React.FC<{
  initial: Product | null;
  onSave: (product: Product, isNew: boolean) => void;
  onClose: () => void;
}> = ({ initial, onSave, onClose }) => {
  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState<ProductCategory>(initial?.category ?? 'Пиво розливне');
  const [unit, setUnit] = useState<ProductUnit>(initial?.unit ?? 'л');
  const [packDescription, setPackDescription] = useState(initial?.packDescription ?? 'кег 30 л');
  const [packSize, setPackSize] = useState(String(initial?.packSize ?? 30));
  const [price, setPrice] = useState(String(initial?.price ?? 0));
  const [costPrice, setCostPrice] = useState(String(initial?.costPrice ?? 0));
  const [code1C, setCode1C] = useState(initial?.code1C ?? '');
  const [barcode, setBarcode] = useState(initial?.barcode ?? '');
  const [uktzedCode, setUktzedCode] = useState(initial?.uktzedCode ?? '');
  const [isExcise, setIsExcise] = useState<boolean>(Boolean(initial?.isExcise ?? false));
  const [minStock, setMinStock] = useState(String(initial?.minStock ?? 5));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const saved: Product = {
      id: initial?.id ?? `prod-${Date.now()}`,
      name: name.trim(),
      category,
      unit,
      packDescription: packDescription.trim() || unit,
      packSize: Math.max(0.01, Number(packSize.replace(',', '.')) || 1),
      price: Math.max(0, Number(price.replace(',', '.')) || 0),
      costPrice: Math.max(0, Number(costPrice.replace(',', '.')) || 0),
      code1C: code1C.trim() || `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      barcode: barcode.trim() || `482${Math.floor(100000000 + Math.random() * 900000000)}`,
      uktzedCode: uktzedCode.trim() || undefined,
      isExcise,
      taxCategory: isExcise ? 'excise_beer' : 'non_excise_snacks',
      zone: initial?.zone ?? 'A1',
      minStock: Math.max(0, Number(minStock.replace(',', '.')) || 0),
      stockWarehouse: initial?.stockWarehouse ?? 0,
      stockCenter: initial?.stockCenter ?? 0,
      stockPrivoz: initial?.stockPrivoz ?? 0,
      stockTairova: initial?.stockTairova ?? 0,
      daysWithoutMove: initial?.daysWithoutMove ?? 0,
    };
    onSave(saved, !initial);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9990] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[540px] max-h-[90vh] flex flex-col rounded-[24px] bg-white dark:bg-[#131F32] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/8 dark:border-white/10">
          <h2 className="text-[17px] font-bold text-[#12141A] dark:text-white">
            {initial ? 'Редагувати товар' : 'Новий товар'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
          <div className="sm:col-span-2 space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Назва товару *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Категорія</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ProductCategory)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            >
              {PRODUCT_CATEGORIES.map((c) => (
                <option key={c} value={c} className="bg-white dark:bg-[#162235]">
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Одиниця виміру</label>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as ProductUnit)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            >
              {PRODUCT_UNITS.map((u) => (
                <option key={u} value={u} className="bg-white dark:bg-[#162235]">
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Роздрібна ціна, ₴ *</label>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15 tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Собівартість, ₴</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15 tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Код 1С</label>
            <input
              type="text"
              value={code1C}
              onChange={(e) => setCode1C(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Штрихкод</label>
            <input
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">УКТ ЗЕД (для акцизу)</label>
            <input
              type="text"
              value={uktzedCode}
              onChange={(e) => setUktzedCode(e.target.value)}
              placeholder="2203000100"
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Мін. залишок</label>
            <input
              type="number"
              min="0"
              step="0.5"
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15 tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Фасування</label>
            <input
              type="text"
              value={packDescription}
              onChange={(e) => setPackDescription(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Розмір тари</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={packSize}
              onChange={(e) => setPackSize(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15 tabular-nums"
            />
          </div>
          <label className="sm:col-span-2 flex items-center gap-2 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={isExcise}
              onChange={(e) => setIsExcise(e.target.checked)}
              className="w-4 h-4 accent-[#004B9B]"
            />
            <span className="text-[13px] font-medium">Підакцизний товар (5% роздрібний акциз)</span>
          </label>
        </div>

        <div className="px-5 py-4 border-t border-black/8 dark:border-white/10 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-full bg-black/5 dark:bg-white/10 text-[13px] font-semibold cursor-pointer"
          >
            Скасувати
          </button>
          <button
            type="submit"
            className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold cursor-pointer"
          >
            {initial ? 'Зберегти товар' : 'Додати товар'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};

export const SupplierEditorModal: React.FC<{
  initial: Supplier | null;
  onSave: (supplier: Supplier, isNew: boolean) => void;
  onClose: () => void;
}> = ({ initial, onSave, onClose }) => {
  const [name, setName] = useState(initial?.name ?? '');
  const [edrpou, setEdrpou] = useState(initial?.edrpou ?? '');
  const [contactName, setContactName] = useState(initial?.contactName ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'Пивоварня');
  const [paymentTerms, setPaymentTerms] = useState(initial?.paymentTerms ?? 'Відстрочка 14 днів');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [active, setActive] = useState(initial?.active ?? true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(
      {
        id: initial?.id ?? `sup-${Date.now()}`,
        name: name.trim(),
        edrpou: edrpou.trim(),
        contactName: contactName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        category: category.trim() || 'Постачальник',
        paymentTerms: paymentTerms.trim() || 'Передоплата',
        notes: notes.trim() || undefined,
        active,
        createdAtIso: initial?.createdAtIso ?? getTodayIso(),
      },
      !initial
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9990] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[520px] max-h-[90vh] flex flex-col rounded-[24px] bg-white dark:bg-[#131F32] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/8 dark:border-white/10">
          <h2 className="text-[17px] font-bold text-[#12141A] dark:text-white">
            {initial ? 'Редагувати постачальника' : 'Новий постачальник'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
          <div className="sm:col-span-2 space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Назва компанії *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
              placeholder="ТОВ «Одеська Пивоварня»"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">ЄДРПОУ / РНОКПП</label>
            <input
              type="text"
              value={edrpou}
              onChange={(e) => setEdrpou(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Категорія</label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Контактна особа</label>
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Телефон</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Умови оплати</label>
            <input
              type="text"
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">Примітка</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full h-10 px-3 rounded-[12px] bg-black/4 dark:bg-white/8 border border-black/10 dark:border-white/15"
            />
          </div>
          <label className="sm:col-span-2 flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-4 h-4 accent-[#004B9B]"
            />
            <span className="text-[13px] font-medium">Активний постачальник</span>
          </label>
        </div>

        <div className="px-5 py-4 border-t border-black/8 dark:border-white/10 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-full bg-black/5 dark:bg-white/10 text-[13px] font-semibold cursor-pointer"
          >
            Скасувати
          </button>
          <button
            type="submit"
            className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold cursor-pointer"
          >
            {initial ? 'Зберегти' : 'Додати постачальника'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};
