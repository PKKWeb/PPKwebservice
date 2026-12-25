import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  RotateCcw,
  Save,
  Printer,
  CreditCard,
  Wifi,
} from 'lucide-react';
import type {
  RetailOutlet,
  VchasnoDeviceInfo,
  VchasnoDmMode,
  VchasnoEmulatorScenario,
  VchasnoOutletConfig,
  VchasnoPrintDocsConfig,
  VchasnoShiftStatus,
} from '../../types/crm';
import { RETAIL_OUTLETS } from '../../utils/businessLogic';
import {
  createDefaultPrintDocsConfig,
  createDefaultVchasnoOutletConfig,
  dmCheckShiftStatus,
  dmFetchDevices,
  loadVchasnoConfigMap,
  normalizeVchasnoBaseUrl,
  saveVchasnoConfigMap,
  type VchasnoConfigMap,
} from '../../utils/vchasnoDeviceManager';

export const VchasnoPrroSettingsPanel: React.FC = () => {
  const [configMap, setConfigMap] = useState<VchasnoConfigMap>(() => loadVchasnoConfigMap());
  const [selectedOutlet, setSelectedOutlet] = useState<RetailOutlet>('Точка «Центр»');
  const [draft, setDraft] = useState<VchasnoOutletConfig>(() => configMap['Точка «Центр»']);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagResult, setDiagResult] = useState<VchasnoShiftStatus | null>(null);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [dmDevices, setDmDevices] = useState<VchasnoDeviceInfo[]>([]);
  const [devicesNote, setDevicesNote] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSelectOutlet = (ro: RetailOutlet) => {
    setSelectedOutlet(ro);
    setDraft(configMap[ro]);
    setSaveMessage(null);
    setDiagResult(null);
    setDevicesNote(null);
  };

  const updateDraft = <K extends keyof VchasnoOutletConfig>(key: K, value: VchasnoOutletConfig[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setSaveMessage(null);
  };

  const updatePrintDoc = (key: keyof VchasnoPrintDocsConfig, checked: boolean) => {
    setDraft((prev) => ({
      ...prev,
      printDocs: {
        ...createDefaultPrintDocsConfig(),
        ...prev.printDocs,
        [key]: checked,
      },
    }));
    setSaveMessage(null);
  };

  const handleLoadDevices = async () => {
    const checked = normalizeVchasnoBaseUrl(draft.baseUrl);
    if (draft.mode === 'live' && !checked.ok) {
      setDevicesNote({ ok: false, text: checked.error ?? 'Невірний URL Device Manager.' });
      return;
    }
    setDevicesLoading(true);
    setDevicesNote(null);
    try {
      const res = await dmFetchDevices({
        ...draft,
        baseUrl: checked.ok ? checked.url : draft.baseUrl,
      });
      if (!res.ok) {
        setDmDevices([]);
        setDevicesNote({
          ok: false,
          text: res.errorMessage ?? 'Не вдалося отримати список пристроїв із Device Manager.',
        });
        return;
      }
      setDmDevices(res.devices);
      const printersCount = res.devices.filter((d) => d.type === 'printer').length;
      if (!draft.printerDeviceName.trim()) {
        const firstPrinter = res.devices.find((d) => d.type === 'printer' && d.active);
        if (firstPrinter) {
          setDraft((prev) => ({ ...prev, printerDeviceName: firstPrinter.name }));
        }
      }
      setDevicesNote({
        ok: true,
        text:
          res.devices.length > 0
            ? `Знайдено пристроїв: ${res.devices.length} (принтерів: ${printersCount}).`
            : 'Device Manager відповів, але список пристроїв порожній — введіть назву вручну.',
      });
    } finally {
      setDevicesLoading(false);
    }
  };

  const handleSave = () => {
    const checked = normalizeVchasnoBaseUrl(draft.baseUrl);
    if (!checked.ok) {
      setSaveMessage({ ok: false, text: checked.error ?? 'Невірний URL Device Manager.' });
      return;
    }
    const cleanTimeout = Math.min(300, Math.max(10, Math.round(Number(draft.terminalTimeoutSec) || 90)));
    const nextOutletCfg: VchasnoOutletConfig = {
      ...draft,
      outlet: selectedOutlet,
      baseUrl: checked.url,
      prroDeviceName: draft.prroDeviceName.trim() || createDefaultVchasnoOutletConfig(selectedOutlet).prroDeviceName,
      terminalDeviceName: draft.terminalDeviceName.trim() || 'Terminal',
      merchantId: draft.merchantId.trim(),
      printerDeviceName: draft.printerDeviceName.trim(),
      terminalTimeoutSec: cleanTimeout,
      defaultTaxGroup: Math.max(0, Math.min(20, Math.round(Number(draft.defaultTaxGroup) || 1))),
      exciseTaxGroup: Math.max(0, Math.min(20, Math.round(Number(draft.exciseTaxGroup) || 2))),
      printDocs: {
        ...createDefaultPrintDocsConfig(),
        ...draft.printDocs,
      },
    };
    const nextMap: VchasnoConfigMap = { ...configMap, [selectedOutlet]: nextOutletCfg };
    setConfigMap(nextMap);
    setDraft(nextOutletCfg);
    saveVchasnoConfigMap(nextMap);
    setSaveMessage({
      ok: true,
      text: `Збережено налаштування ПРРО для «${selectedOutlet}» (${nextOutletCfg.mode === 'emulator' ? 'емуляція' : nextOutletCfg.baseUrl}).`,
    });
  };

  const handleReset = () => {
    const fresh = createDefaultVchasnoOutletConfig(selectedOutlet);
    setDraft(fresh);
    setDiagResult(null);
    setSaveMessage({ ok: true, text: 'Повернуто типові значення. Натисніть «Зберегти налаштування».' });
  };

  const handleCheckConnection = async () => {
    const checked = normalizeVchasnoBaseUrl(draft.baseUrl);
    if (draft.mode === 'live' && !checked.ok) {
      setSaveMessage({ ok: false, text: checked.error ?? 'Невірний URL Device Manager.' });
      return;
    }
    setDiagLoading(true);
    setDiagResult(null);
    try {
      const status = await dmCheckShiftStatus({
        ...draft,
        baseUrl: checked.ok ? checked.url : draft.baseUrl,
      });
      setDiagResult(status);
    } finally {
      setDiagLoading(false);
    }
  };

  return (
    <div className="glass-card rounded-[24px] p-5 md:p-6 space-y-5 min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
            ПРРО «Вчасно.Каса» Device Manager
          </h2>
          <p className="text-[13px] text-[#5D6475] dark:text-[#A8B7CE] max-w-[68ch]">
            Пряма взаємодія браузера каси з локальним сервісом Device Manager для двокрокової оплати
            на банківському POS-терміналі, фіскалізації чеків, повернень, внесення/видачі та X/Z-звітів.
          </p>
        </div>
        <div className="text-[12px] text-[#5D6475] dark:text-[#A8B7CE] font-mono tabular-nums whitespace-nowrap">
          {draft.enabled ? (draft.mode === 'emulator' ? 'Емуляція' : 'Робочий ДМ') : 'Вимкнено'} ·{' '}
          {selectedOutlet}
        </div>
      </div>

      {/* Outlet segmented selector */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/8 w-fit">
        {RETAIL_OUTLETS.map((ro) => (
          <button
            key={ro}
            type="button"
            data-testid={`prro-outlet-${ro}`}
            onClick={() => handleSelectOutlet(ro)}
            className={`h-9 px-3.5 rounded-lg text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedOutlet === ro
                ? 'bg-white dark:bg-[#1E2E47] text-[#12141A] dark:text-white shadow-sm'
                : 'text-[#5D6475] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white'
            }`}
          >
            {ro.replace('Точка ', '')}
          </button>
        ))}
      </div>

      {/* Enable & Mode controls */}
      <div className="rounded-[18px] border border-black/8 dark:border-white/12 bg-white/80 dark:bg-white/5 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="prro-enabled-toggle"
              checked={draft.enabled}
              onChange={(e) => updateDraft('enabled', e.target.checked)}
              className="w-4 h-4 accent-[#004B9B] cursor-pointer"
            />
            <span className="text-[13.5px] font-semibold text-[#12141A] dark:text-white">
              Використовувати Вчасно.Каса Device Manager на цій точці
            </span>
          </label>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-black/5 dark:bg-white/10">
            {([
              { id: 'emulator', label: 'Тестова емуляція' },
              { id: 'live', label: 'Реальний Device Manager' },
            ] as Array<{ id: VchasnoDmMode; label: string }>).map((m) => (
              <button
                key={m.id}
                type="button"
                data-testid={`prro-mode-${m.id}`}
                onClick={() => updateDraft('mode', m.id)}
                className={`h-8 px-3 rounded-md text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  draft.mode === m.id
                    ? 'bg-[#004B9B] text-white'
                    : 'text-[#5D6475] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-2 border-t border-black/6 dark:border-white/10">
          <div className="space-y-1.5 md:col-span-2">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
              URL сервісу Device Manager
            </label>
            <input
              type="url"
              data-testid="prro-base-url-input"
              value={draft.baseUrl}
              onChange={(e) => updateDraft('baseUrl', e.target.value)}
              placeholder="http://localhost:3939"
              className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-[#0D1829] border border-black/12 dark:border-white/15 text-[13.5px] font-mono text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#004B9B]/40"
            />
            <div className="text-[11.5px] text-[#6C788C] dark:text-[#9AA8BE]">
              Типовий порт Вчасно.Каса — <span className="font-mono">http://localhost:3939</span>. При роботі з
              HTTPS-домену Chrome може одноразово попросити дозвіл на доступ до локальної мережі.
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9] inline-flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5" />
              Назва пристрою ПРРО (device)
            </label>
            <input
              type="text"
              value={draft.prroDeviceName}
              onChange={(e) => updateDraft('prroDeviceName', e.target.value)}
              placeholder="PRRO_Center"
              className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-[#0D1829] border border-black/12 dark:border-white/15 text-[13.5px] font-mono text-[#12141A] dark:text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9] inline-flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" />
              Назва POS-терміналу (device)
            </label>
            <input
              type="text"
              value={draft.terminalDeviceName}
              onChange={(e) => updateDraft('terminalDeviceName', e.target.value)}
              placeholder="Terminal"
              className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-[#0D1829] border border-black/12 dark:border-white/15 text-[13.5px] font-mono text-[#12141A] dark:text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
              ID мерчанта банку (merch)
            </label>
            <input
              type="text"
              data-testid="prro-merchant-id-input"
              value={draft.merchantId}
              onChange={(e) => updateDraft('merchantId', e.target.value)}
              placeholder="7777778"
              className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-[#0D1829] border border-black/12 dark:border-white/15 text-[13.5px] font-mono text-[#12141A] dark:text-white"
            />
            <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#6C788C] dark:text-[#9AA8BE]">
              <span>Для «Тестового Банку»:</span>
              {(['7777778', 'ACDCSSI10000000'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => updateDraft('merchantId', code)}
                  className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 hover:bg-[#004B9B]/15 dark:hover:bg-[#7CD4F8]/20 font-mono text-[11px] text-[#004B9B] dark:text-[#7CD4F8] cursor-pointer"
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="space-y-1.5">
              <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                Тайм-аут, с
              </label>
              <input
                type="number"
                min={10}
                max={300}
                value={draft.terminalTimeoutSec}
                onChange={(e) => updateDraft('terminalTimeoutSec', Number(e.target.value) || 90)}
                className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-[#0D1829] border border-black/12 dark:border-white/15 text-[13.5px] font-mono tabular-nums text-[#12141A] dark:text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                Податок осн.
              </label>
              <input
                type="number"
                min={0}
                max={20}
                value={draft.defaultTaxGroup}
                onChange={(e) => updateDraft('defaultTaxGroup', Number(e.target.value) || 1)}
                className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-[#0D1829] border border-black/12 dark:border-white/15 text-[13.5px] font-mono tabular-nums text-[#12141A] dark:text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                Податок акц.
              </label>
              <input
                type="number"
                min={0}
                max={20}
                value={draft.exciseTaxGroup}
                onChange={(e) => updateDraft('exciseTaxGroup', Number(e.target.value) || 2)}
                className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-[#0D1829] border border-black/12 dark:border-white/15 text-[13.5px] font-mono tabular-nums text-[#12141A] dark:text-white"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-black/6 dark:border-white/10">
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={draft.useTerminal}
              onChange={(e) => updateDraft('useTerminal', e.target.checked)}
              className="w-4 h-4 accent-[#004B9B] cursor-pointer"
            />
            <span className="text-[13px] font-medium text-[#12141A] dark:text-white">
              Двокроковий режим: спочатку оплата на POS-терміналі, потім фіскалізація
            </span>
          </label>

          {draft.mode === 'emulator' && (
            <div className="flex items-center gap-2">
              <span className="text-[12px] text-[#5D6475] dark:text-[#A8B7CE]">Сценарій тесту:</span>
              <select
                value={draft.emulatorScenario}
                onChange={(e) => updateDraft('emulatorScenario', e.target.value as VchasnoEmulatorScenario)}
                className="h-9 px-3 rounded-[10px] bg-white dark:bg-[#0D1829] border border-black/12 dark:border-white/15 text-[12.5px] font-medium text-[#12141A] dark:text-white cursor-pointer"
              >
                <option value="approve">Успішна оплата</option>
                <option value="decline">Відмова банку</option>
                <option value="timeout">Таймаут терміналу</option>
              </select>
            </div>
          )}
        </div>

        {/* Auto-print through Device Manager (/dm/execute-prn) */}
        <div className="pt-3 border-t border-black/6 dark:border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="prro-autoprint-toggle"
                checked={draft.autoPrintEnabled}
                onChange={(e) => updateDraft('autoPrintEnabled', e.target.checked)}
                className="w-4 h-4 accent-[#004B9B] cursor-pointer"
              />
              <span className="text-[13.5px] font-semibold text-[#12141A] dark:text-white inline-flex items-center gap-1.5">
                <Printer className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8]" />
                Автоматично друкувати документи через Device Manager
              </span>
            </label>

            <button
              type="button"
              data-testid="prro-load-devices-btn"
              disabled={devicesLoading}
              onClick={() => void handleLoadDevices()}
              className="h-8 px-3 rounded-full bg-white dark:bg-white/10 border border-black/12 dark:border-white/15 text-[12px] font-semibold text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${devicesLoading ? 'animate-spin' : ''}`} />
              Завантажити пристрої з ДМ
            </button>
          </div>

          {draft.autoPrintEnabled && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                    Принтер чеків у ДМ (dev_id для /dm/execute-prn)
                  </label>
                  <input
                    type="text"
                    data-testid="prro-printer-name-input"
                    value={draft.printerDeviceName}
                    onChange={(e) => updateDraft('printerDeviceName', e.target.value)}
                    placeholder="Printer (напр. SoftPrinter)"
                    className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-[#0D1829] border border-black/12 dark:border-white/15 text-[13.5px] font-mono text-[#12141A] dark:text-white"
                  />
                  <div className="text-[11.5px] text-[#6C788C] dark:text-[#9AA8BE]">
                    Якщо поле порожнє, Device Manager обере принтер за замовчуванням автоматично.
                  </div>
                </div>

                {dmDevices.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                      Обрати зі знайдених у Device Manager
                    </label>
                    <select
                      data-testid="prro-printer-select"
                      value={dmDevices.some((d) => d.name === draft.printerDeviceName) ? draft.printerDeviceName : ''}
                      onChange={(e) => {
                        if (e.target.value) updateDraft('printerDeviceName', e.target.value);
                      }}
                      className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-[#0D1829] border border-black/12 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white cursor-pointer"
                    >
                      <option value="">— Оберіть принтер —</option>
                      {dmDevices.map((d) => (
                        <option key={`${d.type}-${d.id}-${d.name}`} value={d.name}>
                          {d.name} ({d.type === 'printer' ? 'принтер' : d.type === 'terminal' ? 'термінал' : d.type === 'prro' ? 'ПРРО' : 'пристрій'})
                          {d.active ? '' : ' · неактивний'}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {devicesNote && (
                <div
                  data-testid="prro-devices-note"
                  className={`rounded-[12px] px-3 py-2 text-[12px] font-medium flex items-center gap-2 ${
                    devicesNote.ok
                      ? 'bg-[#E9F7EF] dark:bg-[#16A34A]/15 text-[#15803D] dark:text-[#6EE091]'
                      : 'bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82]'
                  }`}
                >
                  {devicesNote.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{devicesNote.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                {(
                  [
                    { key: 'receipts', label: 'Фіскальний чек продажу і повернення' },
                    { key: 'terminalSlips', label: 'Банківський сліп POS-терміналу' },
                    { key: 'reports', label: 'X-звіт та Z-звіт закриття зміни' },
                    { key: 'cashOps', label: 'Службове внесення та видача готівки' },
                  ] as Array<{ key: keyof VchasnoPrintDocsConfig; label: string }>
                ).map((item) => (
                  <label
                    key={item.key}
                    className="inline-flex items-center gap-2 text-[12.5px] text-[#12141A] dark:text-[#E2E8F0] cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(draft.printDocs?.[item.key])}
                      onChange={(e) => updatePrintDoc(item.key, e.target.checked)}
                      className="w-4 h-4 accent-[#004B9B] cursor-pointer"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Actions & Diagnostics */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="prro-check-connection-btn"
            onClick={() => void handleCheckConnection()}
            disabled={diagLoading}
            className="h-10 px-4 rounded-full bg-white dark:bg-white/10 border border-black/12 dark:border-white/15 text-[13px] font-semibold text-[#004B9B] dark:text-[#7CD4F8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {diagLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Wifi className="w-4 h-4" />}
            Перевірити зв’язок
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="h-10 px-4 rounded-full bg-black/5 dark:bg-white/8 text-[13px] font-medium text-[#5D6475] dark:text-[#B8C5D9] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Скинути до типових
          </button>
        </div>

        <button
          type="button"
          data-testid="prro-save-settings-btn"
          onClick={handleSave}
          className="h-10 px-5 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Save className="w-4 h-4" />
          Зберегти налаштування
        </button>
      </div>

      {saveMessage && (
        <div
          className={`rounded-[14px] px-4 py-2.5 text-[12.5px] font-medium flex items-center gap-2 ${
            saveMessage.ok
              ? 'bg-[#E9F7EF] dark:bg-[#16A34A]/15 text-[#15803D] dark:text-[#6EE091]'
              : 'bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82]'
          }`}
        >
          {saveMessage.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{saveMessage.text}</span>
        </div>
      )}

      {diagResult && (
        <div
          data-testid="prro-diagnostics-result"
          className={`rounded-[16px] border p-4 space-y-1.5 text-[12.5px] ${
            diagResult.ok
              ? 'border-[#16A34A]/30 bg-[#E9F7EF]/80 dark:bg-[#16A34A]/12 text-[#12141A] dark:text-white'
              : 'border-[#D93829]/30 bg-[#FDE8E6]/80 dark:bg-[#D93829]/15 text-[#A82419] dark:text-[#FF8C82]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
            <span className="inline-flex items-center gap-1.5">
              {diagResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
              ) : (
                <AlertTriangle className="w-4 h-4" />
              )}
              {diagResult.ok
                ? diagResult.mode === 'emulator'
                  ? 'Емулятор Device Manager готовий'
                  : 'З’єднання з Device Manager успішне'
                : 'Помилка зв’язку з Device Manager'}
            </span>
            <span className="font-mono text-[11.5px] font-normal tabular-nums opacity-80">
              {new Date(diagResult.checkedAtIso).toLocaleTimeString('uk-UA')}
            </span>
          </div>
          {diagResult.ok ? (
            <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9] font-mono tabular-nums">
              {diagResult.shiftOpen ? 'Зміна відкрита' : 'Зміна закрита'}
              {diagResult.shiftNumber ? ` · Зміна №${diagResult.shiftNumber}` : ''}
              {diagResult.lastDocNumber ? ` · Останній док. №${diagResult.lastDocNumber}` : ''}
            </div>
          ) : (
            <div className="space-y-1">
              <div>{diagResult.errorMessage}</div>
              {diagResult.errorKind === 'cors_or_mixed_content' && (
                <div className="text-[11.5px] opacity-90">
                  Порада: у Chrome/Edge відкрийте параметри сайту → дозвольте «Небезпечний вміст» або «Доступ до
                  локальної мережі», або налаштуйте HTTPS-сертифікат у самому Device Manager.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
