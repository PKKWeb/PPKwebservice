import React, { useEffect, useRef, useState } from 'react';
import type { Product } from '../../types/crm';
import type { InventoryAct, InventoryInput } from '../../types/operations';
import { useConfirm } from '../ConfirmDialog';
import { describeError, OperationError, request } from './request';

const endpoint = '/api/erp/inventory';
const pageSize = 25;
type Ledger = { mode: 'postgres' | 'demo'; acts: InventoryAct[] };
const qty = (value: number) => value.toLocaleString('uk-UA', { maximumFractionDigits: 3 });
const change = (value: number) => value > 0 ? 'Надлишок +' + qty(value)
  : value < 0 ? 'Нестача ' + qty(-value) : 'Збігається';

export function Inventory({ products, onPosted }: {
  products: Product[];
  onPosted: (id: string, value: number) => void;
}) {
  const confirm = useConfirm();
  const [ledger, setLedger] = useState<Ledger>();
  const [history, setHistory] = useState<InventoryAct[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [values, setValues] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const pending = useRef(new Map<string, { signature: string; requestId: string }>());
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let current = true;
    setLedger(undefined);
    setHistory([]);
    request<Ledger>(endpoint).then((data) => {
      if (current) setLedger(data);
    }).catch((err) => { if (current) setError(describeError(err)); });
    return () => { current = false; };
  }, [version]);

  const latest = new Map<string, InventoryAct>(ledger?.acts.map((act) => [act.productId, act] as const));
  const q = search.trim().toLowerCase();
  const matches = products.filter((p) => !q || [p.name, p.code1C, p.barcode]
    .some((field) => field?.toLowerCase().includes(q)));
  const exact = q && matches.filter((p) => p.barcode === q || p.code1C?.toLowerCase() === q);
  const found = exact && exact.length ? exact : matches;
  const rows = found.slice(page * pageSize, (page + 1) * pageSize);
  const demo = ledger?.mode === 'demo';

  async function showHistory(productId: string) {
    setBusy(true);
    setError('');
    setHistory([]);
    try {
      const result = await request<Ledger>(endpoint + '?productId=' + encodeURIComponent(productId));
      setHistory(result.acts);
    } catch (err) { setError(describeError(err)); }
    finally { setBusy(false); }
  }

  async function save(p: Product, value: string) {
    if (!ledger || busy) return;
    setInfo('');
    setError('');
    const actual = Number(value.replace(',', '.'));
    if (!/^\d+([.,]\d{1,3})?$/.test(value.trim()) || actual > 999999999.999) {
      setError('Введіть невід’ємну кількість із точністю до трьох знаків.');
      return;
    }
    const expected = Number(p.stockWarehouse.toFixed(3));
    const previous = latest.get(p.id);
    const delta = Number((actual - expected).toFixed(3));
    setBusy(true);
    try {
      const ok = await confirm({
        title: 'Звірити залишок · ' + p.name,
        message: demo ? 'Демо. Зміниться лише локальний залишок, без акта в БД.'
          : 'Акт збереже показаний обліковий залишок і результат перерахунку в PostgreSQL.',
        details: [
          'Облік на цьому пристрої · ' + qty(expected) + ' ' + p.unit,
          ...(previous ? ['Останній акт у БД · ' + qty(previous.actual) + ' ' + previous.unit] : []),
          'Фактично · ' + qty(actual) + ' ' + p.unit,
          change(delta),
        ],
        tone: delta || (previous && previous.actual !== expected) ? 'warning' : 'primary',
        confirmLabel: demo ? 'Змінити локально' : 'Провести акт',
        irreversible: true,
      });
      if (!ok) return;
      if (demo) {
        onPosted(p.id, actual);
      } else {
        const payload = { productId: p.id, productName: p.name, unit: p.unit,
          expected, actual, revision: previous?.revision ?? 0 };
        const retry = pending.current.get(p.id);
        const signature = JSON.stringify(payload);
        const requestId = retry?.signature === signature ? retry.requestId : crypto.randomUUID();
        const input: InventoryInput = { ...payload, requestId };
        pending.current.set(p.id, { signature, requestId });
        const { act, replay } = await request<{ act: InventoryAct; replay: boolean }>(endpoint, input);
        pending.current.delete(p.id);
        setLedger({ ...ledger, acts: [act, ...ledger.acts.filter((a) => a.productId !== p.id)] });
        setHistory([act]);
        setInfo((replay ? 'Акт уже збережено' : 'Акт проведено') + ' · ' + change(act.delta));
        onPosted(p.id, act.actual);
      }
      setValues((old) => { const copy = new Map(old); copy.delete(p.id); return copy; });
    } catch (err) {
      if (err instanceof OperationError && err.code === 'COUNT_CONFLICT') {
        pending.current.delete(p.id);
        setVersion((v) => v + 1);
      }
      setError(describeError(err));
    } finally { setBusy(false); }
  }

  return (
    <section className="glass-card rounded-[24px] p-5 space-y-4 text-[13px] text-[#12141A] dark:text-white">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <h2 className="text-[18px] font-bold">Інвентаризація головного складу</h2>
        <button disabled={busy} onClick={() => { setError(''); setInfo(''); setVersion((v) => v + 1); }}
          className="underline">Оновити журнал</button>
      </div>
      <p className="opacity-80">{demo ? 'Демо · акти в БД не зберігаються' : ledger
        ? 'PostgreSQL · облік на пристрої та останній перерахунок у БД показано окремо.'
        : 'Журнал актів недоступний або завантажується.'}</p>
      <input type="search" value={search} aria-label="Пошук товару для інвентаризації"
        placeholder="Скануйте штрихкод або введіть назву чи код 1С"
        onChange={(e) => { setSearch(e.target.value); setPage(0); }}
        className="w-full border border-current/20 rounded-xl px-3 py-2" />
      {error && <p role="alert" className="text-red-600 dark:text-red-300">{error}</p>}
      {info && <p role="status" className="text-emerald-700 dark:text-emerald-300">{info}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-left whitespace-nowrap tabular-nums">
          <thead><tr className="opacity-70">
            <th className="p-2">Товар / зона</th><th className="p-2">Облік</th>
            <th className="p-2">Останній акт</th><th className="p-2">Фактично</th><th>Дія</th>
          </tr></thead>
          <tbody>{rows.map((p) => {
            const value = values.get(p.id) ?? String(Number(p.stockWarehouse.toFixed(3)));
            const act = latest.get(p.id);
            return <tr key={p.id} className="border-t border-current/10">
              <td className="p-2 font-medium">{p.name}<div className="opacity-65 text-xs">{p.zone} · {p.code1C}</div></td>
              <td className="p-2">{qty(p.stockWarehouse)} {p.unit}</td>
              <td className="p-2">{act ? <button className="underline" disabled={busy}
                onClick={() => void showHistory(p.id)}>{qty(act.actual)} {act.unit} · історія</button> : '—'}</td>
              <td className="p-2"><input inputMode="decimal" value={value} disabled={busy}
                onChange={(e) => setValues(new Map(values).set(p.id, e.target.value))}
                aria-label={'Фактичний залишок ' + p.name}
                className="w-28 border border-current/20 rounded-lg p-2 text-right" /></td>
              <td><button type="button" disabled={busy || !ledger} onClick={() => void save(p, value)}
                className="rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] px-3 py-2 disabled:opacity-40">
                {demo ? 'Локально' : 'Провести акт'}
              </button></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <div className="flex justify-between">
        <button disabled={!page} className="disabled:opacity-40" onClick={() => setPage(page - 1)}>Назад</button>
        <span>{found.length ? page * pageSize + 1 : 0}–{page * pageSize + rows.length} з {found.length}</span>
        <button disabled={(page + 1) * pageSize >= found.length} className="disabled:opacity-40"
          onClick={() => setPage(page + 1)}>Далі</button>
      </div>
      {!!history.length && <div className="space-y-2 border-t border-current/10 pt-3">
        <h3 className="font-semibold">Акти · {history[0].productName}</h3>
        {history.map((a) => <div key={a.requestId}>
          №{a.revision} · {new Date(a.postedAt).toLocaleString('uk-UA')} · {a.employeeId} · {qty(a.expected)} → {qty(a.actual)} {a.unit} · {change(a.delta)}
        </div>)}
      </div>}
    </section>
  );
}
