import React, { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Copy,
  MoreHorizontal,
  ChevronDown,
  ChevronUp,
  MessageCircle,
  FileText,
  Phone,
  Mail,
  Send,
  Truck,
  CheckSquare,
  RefreshCw,
} from 'lucide-react';
import type { Client, Order, OrderStage } from '../types/crm';
import { formatCurrencyUk } from '../utils/formatters';
import { formatDateUkFromIso, formatTimeUk } from '../utils/dateUtils';
import { getOrderStageLabel } from '../utils/businessLogic';
import { useConfirm } from '../components/ConfirmDialog';

interface OrderDetailScreenProps {
  order: Order;
  client?: Client;
  onBack: () => void;
  onChangeStage: (orderId: string, stage: OrderStage) => void;
  onAddComment: (orderId: string, text: string) => void;
  onTogglePaid: (orderId: string) => void;
  onOpenChat: () => void;
}

const STEPPER_STAGES: { stage: OrderStage; label: string }[] = [
  { stage: 'new', label: 'Новий' },
  { stage: 'invoice', label: 'Чек передзамовлення' },
  { stage: 'awaiting_payment', label: 'Очікуємо оплату' },
  { stage: 'picking', label: 'Комплектація на складі' },
  { stage: 'shipped_np', label: 'Відвантажено Новою Поштою' },
  { stage: 'shipped_courier', label: 'Відвантажено нашим кур’єром' },
  { stage: 'ready_warehouse', label: 'Готово · на складі' },
  { stage: 'ready_pickup', label: 'Готово · самовивіз' },
  { stage: 'delivered', label: 'Доставлено' },
];

export const OrderDetailScreen: React.FC<OrderDetailScreenProps> = ({
  order,
  client,
  onBack,
  onChangeStage,
  onAddComment,
  onTogglePaid,
  onOpenChat,
}) => {
  const confirm = useConfirm();
  const [commentInput, setCommentInput] = useState('');
  const [showCommentBox, setShowCommentBox] = useState(false);
  const [addressSavedToast, setAddressSavedToast] = useState(false);

  const [city, setCity] = useState(order.city);
  const [address, setAddress] = useState(order.address);
  const [recipient, setRecipient] = useState(order.recipient);
  const [phone, setPhone] = useState(order.phone);

  const activeStepIdx = Math.max(
    0,
    STEPPER_STAGES.findIndex((s) => s.stage === order.stage)
  );
  // Default visual match to №1964: highlight 'Комплектація на складі' if shipped_outlet
  const effectiveIdx = order.stage === 'shipped_outlet' ? 3 : activeStepIdx;

  const handleSaveComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentInput.trim()) return;
    onAddComment(order.id, commentInput.trim());
    setCommentInput('');
    setShowCommentBox(false);
  };

  return (
    <div className="space-y-4 pb-16">
      {/* Top Full-Width Header Card */}
      <div className="glass-card rounded-[24px] p-5 md:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5D6475] dark:text-[#B8C5D9] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Замовлення
            </button>

            <h1 className="text-[28px] md:text-[36px] font-bold tracking-[-0.02em] text-[#12141A] dark:text-white leading-tight">
              {order.number} {order.clientName}
            </h1>

            {/* Chips Row */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="relative inline-flex items-center max-w-full">
                <select
                  aria-label="Поточний етап"
                  value={order.stage === 'shipped_outlet' ? 'picking' : order.stage}
                  onChange={(e) => onChangeStage(order.id, e.target.value as OrderStage)}
                  className="appearance-none max-w-full truncate h-8 pl-6 pr-7 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-medium cursor-pointer focus:outline-none"
                >
                  {STEPPER_STAGES.map((st) => (
                    <option key={st.stage} value={st.stage} className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                      {st.label}
                    </option>
                  ))}
                </select>
                <span className="w-1.5 h-1.5 rounded-full bg-white dark:bg-[#12141A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <ChevronDown className="w-3.5 h-3.5 text-white dark:text-[#12141A] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <button
                type="button"
                onClick={async () => {
                  const isPaid = order.paymentStatus === 'paid';
                  const ok = await confirm({
                    title: isPaid
                      ? `Зняти відмітку «Оплачено» для ${order.number}?`
                      : `Підтвердити оплату замовлення ${order.number}?`,
                    message: isPaid
                      ? 'Замовлення знову стане неоплаченим і відображатиметься в дебіторській заборгованості.'
                      : 'Статус оплати впливає на фінансову аналітику, касовий облік та розрахунок заборгованості клієнта.',
                    details: [
                      `Клієнт: ${order.clientName}`,
                      `Сума замовлення: ${formatCurrencyUk(order.amount, 2)}`,
                      `Новий статус: ${isPaid ? 'Не оплачено' : 'Оплачено'}`,
                    ],
                    confirmLabel: isPaid ? 'Позначити неоплаченим' : 'Підтвердити оплату',
                    cancelLabel: 'Скасувати',
                    tone: isPaid ? 'danger' : 'warning',
                    irreversible: isPaid,
                  });
                  if (ok) onTogglePaid(order.id);
                }}
                className={`h-8 px-3.5 rounded-full text-[12.5px] font-semibold cursor-pointer ${
                  order.paymentStatus === 'paid'
                    ? 'bg-[#3F9B5B] text-white'
                    : 'bg-[#D93829] text-white'
                }`}
              >
                {order.paymentStatus === 'paid' ? 'Оплачено' : 'Не оплачено'}
              </button>

              <span className="h-8 px-3.5 rounded-full bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12.5px] text-[#4B5263] dark:text-[#D1D6E3] inline-flex items-center gap-1.5">
                Джерело {order.source}
              </span>
            </div>
          </div>

          {/* Right Date Pills + Actions */}
          <div className="flex flex-col items-start lg:items-end gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="h-9 px-3 rounded-[12px] bg-white/75 dark:bg-white/10 border border-black/8 dark:border-white/15 flex items-center gap-2 text-[12.5px]">
                <span className="text-[#8A91A3] dark:text-[#A8B7CE]">Дата</span>
                <span className="font-semibold tabular-nums text-[#12141A] dark:text-white">
                  {order.isoDate ? formatDateUkFromIso(order.isoDate) : order.date}
                </span>
                <Calendar className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE]" />
              </div>
              <div className="h-9 px-3 rounded-[12px] bg-white/75 dark:bg-white/10 border border-black/8 dark:border-white/15 flex items-center gap-2 text-[12.5px]">
                <span className="text-[#8A91A3] dark:text-[#A8B7CE]">Готовність</span>
                <span className="font-semibold tabular-nums text-[#12141A] dark:text-white">
                  {order.readinessDate || '—'}
                </span>
                <Calendar className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE]" />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChangeStage(order.id, 'new')}
                className="h-9 px-4 rounded-full bg-white/75 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white inline-flex items-center justify-center gap-1.5 hover:bg-white dark:hover:bg-white/15 cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" />
                Повторити
              </button>
              <button
                type="button"
                aria-label="Додаткові дії"
                className="w-9 h-9 rounded-full bg-white/75 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white inline-flex items-center justify-center hover:bg-white dark:hover:bg-white/15 cursor-pointer shrink-0"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* 9-Segment Stage Stepper */}
        <div className="pt-2 space-y-2">
          <div className="grid grid-cols-3 md:grid-cols-9 gap-1.5">
            {STEPPER_STAGES.map((step, i) => {
              const isPast = i < effectiveIdx;
              const isCurrent = i === effectiveIdx;
              return (
                <button
                  key={step.stage}
                  type="button"
                  onClick={() => onChangeStage(order.id, step.stage)}
                  className="text-left group cursor-pointer"
                >
                  <div
                    className={`h-[5px] rounded-full transition-colors ${
                      isCurrent
                        ? 'bg-[#12141A] dark:bg-white'
                        : isPast
                        ? 'bg-[#1FA4DC]'
                        : 'bg-black/8 dark:bg-white/15 group-hover:bg-[#1FA4DC]/50'
                    }`}
                  />
                  <div
                    className={`mt-1.5 text-[11px] leading-tight ${
                      isCurrent
                        ? 'font-bold text-[#12141A] dark:text-white'
                        : 'text-[#8A91A3] dark:text-[#A8B7CE]'
                    }`}
                  >
                    {step.label}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={async () => {
                const ok = await confirm({
                  title: `Позначити замовлення ${order.number} як «Брак»?`,
                  message: 'Замовлення буде переведено у статус браку та виключено зі звичайної воронки виконання.',
                  details: [
                    `Клієнт: ${order.clientName}`,
                    `Сума: ${formatCurrencyUk(order.amount, 2)}`,
                  ],
                  confirmLabel: 'Позначити як брак',
                  cancelLabel: 'Скасувати',
                  tone: 'warning',
                });
                if (ok) onChangeStage(order.id, 'defect');
              }}
              className="px-2.5 py-0.5 rounded-full bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9] hover:text-[#D93829] dark:hover:text-[#FF8C82] cursor-pointer"
            >
              × Брак
            </button>
            <button
              type="button"
              onClick={async () => {
                const ok = await confirm({
                  title: `Скасувати замовлення ${order.number}?`,
                  message: 'Замовлення буде знято з роботи та виключено з активних показників виручки.',
                  details: [
                    `Клієнт: ${order.clientName}`,
                    `Сума: ${formatCurrencyUk(order.amount, 2)}`,
                  ],
                  confirmLabel: 'Скасувати замовлення',
                  cancelLabel: 'Залишити в роботі',
                  tone: 'danger',
                  irreversible: true,
                });
                if (ok) onChangeStage(order.id, 'cancelled');
              }}
              className="px-2.5 py-0.5 rounded-full bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[11.5px] text-[#5D6475] dark:text-[#B8C5D9] hover:text-[#D93829] dark:hover:text-[#FF8C82] cursor-pointer"
            >
              × Скасовано
            </button>
          </div>
        </div>

        {/* Warehouse Sub-line */}
        <div className="pt-2 border-t border-black/5 dark:border-white/10 space-y-2">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-[12.5px] font-semibold text-[#12141A] dark:text-white">
              Склад
            </span>
            <div className="flex-1 min-w-[260px] grid grid-cols-3 gap-2">
              <div>
                <div className="h-[5px] rounded-full bg-[#1FA4DC]" />
                <div className="text-[11.5px] font-medium text-[#12141A] dark:text-white mt-1">
                  Перевірка {order.warehouseSteps.checkCount}
                </div>
              </div>
              <div>
                <div className="h-[5px] rounded-full bg-[#12141A] dark:bg-white" />
                <div className="text-[11.5px] font-bold text-[#12141A] dark:text-white mt-1">
                  Збір за списком {order.warehouseSteps.pickCount}
                </div>
              </div>
              <div>
                <div className="h-[5px] rounded-full bg-black/10 dark:bg-white/15" />
                <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] mt-1">Пакування</div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
            <span className="inline-flex items-center gap-1.5">
              Оновлено {formatTimeUk()} ·{' '}
              <button type="button" className="inline-flex items-center gap-1 hover:text-[#12141A] dark:hover:text-white cursor-pointer">
                <RefreshCw className="w-3 h-3" /> Оновити
              </button>
            </span>
            <button
              type="button"
              className="px-3 py-1 rounded-full border border-dashed border-[#8A91A3]/50 text-[#5D6475] dark:text-[#B8C5D9] hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer"
            >
              + тег
            </button>
          </div>
        </div>
      </div>

      {/* 3-Column Collapsible Glass Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Column 1 */}
        <div className="space-y-4">
          <div className="glass-card rounded-[24px] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-[#12141A] dark:text-white">Коментарі</h2>
              <ChevronUp className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
            </div>

            {order.comments.map((cm) => (
              <div
                key={cm.id}
                className="rounded-[14px] bg-white/75 dark:bg-white/10 p-3.5 border border-black/5 dark:border-white/10 space-y-1"
              >
                <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[#8A91A3] dark:text-[#A8B7CE]">
                  {cm.isClientRequest ? 'ЗАПИТ ГОСТЯ' : cm.author}
                </div>
                <div className="text-[13.5px] text-[#12141A] dark:text-white">{cm.text}</div>
              </div>
            ))}

            {showCommentBox ? (
              <form onSubmit={handleSaveComment} className="space-y-2">
                <input
                  type="text"
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="Введіть коментар менеджера…"
                  className="w-full h-9 px-3 rounded-[12px] bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCommentBox(false)}
                    className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white px-2 cursor-pointer"
                  >
                    Скасувати
                  </button>
                  <button
                    type="submit"
                    className="h-7 px-3 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12px] font-medium cursor-pointer"
                  >
                    Додати
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowCommentBox(true)}
                className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
              >
                + коментар менеджера
              </button>
            )}
          </div>

          <div className="glass-card rounded-[24px] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-[#12141A] dark:text-white">
                Клієнт · історія
              </h2>
              <ChevronUp className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-[14px] bg-white/75 dark:bg-white/10 p-3">
                <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Замовлень</div>
                <div className="text-[22px] font-bold text-[#12141A] dark:text-white tabular-nums">
                  {client?.ordersCount ?? 0}
                </div>
              </div>
              <div className="rounded-[14px] bg-white/75 dark:bg-white/10 p-3">
                <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">На суму</div>
                <div className="text-[15px] font-bold text-[#12141A] dark:text-white tabular-nums mt-1">
                  {formatCurrencyUk(client?.totalRevenue ?? 0, 2)}
                </div>
              </div>
              <div className="rounded-[14px] bg-white/75 dark:bg-white/10 p-3">
                <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Прибуток</div>
                <div className="text-[15px] font-bold text-[#12141A] dark:text-white tabular-nums mt-1">
                  {formatCurrencyUk(client?.totalProfit ?? 0, 2)}
                </div>
              </div>
              <div className="rounded-[14px] bg-white/75 dark:bg-white/10 p-3">
                <div className="text-[11px] text-[#8A91A3] dark:text-[#A8B7CE]">Середній чек</div>
                <div className="text-[15px] font-bold text-[#12141A] dark:text-white tabular-nums mt-1">
                  {formatCurrencyUk(client?.avgCheck ?? 0, 2)}
                </div>
              </div>
            </div>

            <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
              Перше {client?.firstOrderDate || '—'} · останнє {client?.lastOrderDate || '—'}
            </div>

            <div className="pt-2 border-t border-black/5 dark:border-white/10 text-[12px] text-[#8A91A3] dark:text-[#A8B7CE]">
              Історія попередніх виконаних замовлень клієнта порожня
            </div>
          </div>
        </div>

        {/* Column 2: Клієнт */}
        <div className="glass-card rounded-[24px] p-5 space-y-3.5 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-bold text-[#12141A] dark:text-white">Клієнт</h2>
            <ChevronUp className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenChat}
              className="flex-1 h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-medium inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap min-w-0"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">Написати клієнту</span>
            </button>
            <button
              type="button"
              className="h-10 px-4 rounded-full bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/15 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              Документи
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>

          <div className="rounded-[16px] bg-white/75 dark:bg-white/10 p-3 flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-[10px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] inline-flex items-center justify-center font-bold text-[13px] leading-none shrink-0">
              {order.clientName
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((w) => w[0])
                .join('')
                .toUpperCase()}
            </span>
            <div className="min-w-0">
              <div className="text-[13.5px] font-bold text-[#12141A] dark:text-white truncate">
                {order.clientName}
              </div>
              <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums truncate">
                Картка лояльності {client?.loyaltyCard || '—'}
              </div>
            </div>
          </div>

          <div className="rounded-[16px] bg-white/75 dark:bg-white/10 p-3 flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] inline-flex items-center justify-center text-[13px] font-semibold leading-none shrink-0">
              {(client?.contactName ?? order.recipient)
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((w) => w[0])
                .join('')
                .toUpperCase()}
            </span>
            <div className="text-[13.5px] font-semibold text-[#12141A] dark:text-white truncate min-w-0">
              {client?.contactName ?? order.recipient}
            </div>
          </div>

          <div className="space-y-2.5 text-[13px] pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#8A91A3] dark:text-[#A8B7CE]">Чат</span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[12px] font-medium whitespace-nowrap">
                {order.source} (чат)
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[#8A91A3] dark:text-[#A8B7CE] shrink-0">Телефон</span>
              <span className="inline-flex items-center gap-2 font-medium text-[#12141A] dark:text-white tabular-nums min-w-0 truncate">
                <span className="truncate">{order.phone}</span>
                <Phone className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[#8A91A3] dark:text-[#A8B7CE] shrink-0">Email</span>
              <span className="inline-flex items-center gap-2 font-medium text-[#12141A] dark:text-white min-w-0 truncate">
                <span className="truncate">{client?.email || '—'}</span>
                <Mail className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[#8A91A3] dark:text-[#A8B7CE] shrink-0">Telegram</span>
              <span className="inline-flex items-center gap-2 font-medium text-[#12141A] dark:text-white min-w-0 truncate">
                <span className="truncate">{client?.telegram || '—'}</span>
                <Send className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
              </span>
            </div>
          </div>

          <button
            type="button"
            className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
          >
            + Додати контакт
          </button>

          <div className="pt-2 border-t border-black/5 dark:border-white/10">
            <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] mb-1">Коментар до клієнта</div>
            <div className="rounded-[12px] bg-white/75 dark:bg-white/10 p-3 text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9]">
              {client?.comment ?? 'Що важливо знати про цього клієнта'}
            </div>
          </div>
        </div>

        {/* Column 3: Доставка + Задачі */}
        <div className="space-y-4 min-w-0">
          <div className="glass-card rounded-[24px] p-5 space-y-3 min-w-0 overflow-hidden">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-[#12141A] dark:text-white flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                Доставка
              </h2>
              <ChevronUp className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
            </div>

            <div className="space-y-2.5 text-[13px]">
              <div className="grid grid-cols-[90px_1fr] items-center gap-2">
                <span className="text-[#8A91A3] dark:text-[#A8B7CE]">Спосіб</span>
                <div className="h-9 px-3 rounded-[10px] bg-white/80 dark:bg-white/10 flex items-center justify-between font-medium text-[#12141A] dark:text-white min-w-0">
                  <span className="truncate">{order.deliveryMethod}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                </div>
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-2">
                <span className="text-[#8A91A3] dark:text-[#A8B7CE]">Місто</span>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full min-w-0 h-9 px-3 rounded-[10px] bg-white/80 dark:bg-white/10 text-[#12141A] dark:text-white font-medium focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-2">
                <span className="text-[#8A91A3] dark:text-[#A8B7CE]">Адреса</span>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full min-w-0 h-9 px-3 rounded-[10px] bg-white/80 dark:bg-white/10 text-[#12141A] dark:text-white font-medium focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-2">
                <span className="text-[#8A91A3] dark:text-[#A8B7CE]">Отримувач</span>
                <input
                  type="text"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  className="w-full min-w-0 h-9 px-3 rounded-[10px] bg-white/80 dark:bg-white/10 text-[#12141A] dark:text-white font-medium focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-2">
                <span className="text-[#8A91A3] dark:text-[#A8B7CE]">Телефон</span>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-w-0 h-9 px-3 rounded-[10px] bg-white/80 dark:bg-white/10 text-[#12141A] dark:text-white font-medium tabular-nums focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setAddressSavedToast(true);
                  setTimeout(() => setAddressSavedToast(false), 2000);
                }}
                className="text-[12.5px] font-medium text-[#5D6475] dark:text-[#B8C5D9] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
              >
                {addressSavedToast ? '✓ Адресу збережено' : 'Зберегти адресу клієнту'}
              </button>
            </div>
          </div>

          <div className="glass-card rounded-[24px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-[#12141A] dark:text-white">Задачі</h2>
              <ChevronUp className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
            </div>

            <div className="py-6 flex flex-col items-center justify-center text-center gap-2">
              <div className="w-10 h-10 rounded-[12px] bg-white/75 dark:bg-white/10 flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE]">
                <CheckSquare className="w-5 h-5" />
              </div>
              <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">Задач немає</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
