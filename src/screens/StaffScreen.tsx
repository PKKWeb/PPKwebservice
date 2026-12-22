import React, { useMemo, useState } from 'react';
import {
  Menu,
  UserPlus,
  Target,
  Download,
  Pencil,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  Search,
  X,
  Plus,
  Users,
  Wallet,
  MessageCircle,
  ArrowRightLeft,
  TrendingUp,
} from 'lucide-react';
import type {
  EmployeeClassDefinition,
  EmployeeClassId,
  EmployeeMonthlyPayrollRow,
  EmployeeSalaryConfig,
  EmployeeShiftCashRecord,
  MonthlySalesPlan,
  PosReceipt,
  RetailOutlet,
  UserProfile,
  ZReportRecord,
} from '../types/crm';
import {
  buildEmployeeSalaryHistory,
  calculateMonthlyPayrollTable,
  exportPayrollSheetCsv,
  formatMonthIsoLabel,
  getDefaultSalaryConfigForClass,
  PAYROLL_2026_MIN_AVG_2MZP_UAH,
} from '../utils/payrollLogic';
import { useConfirm } from '../components/ConfirmDialog';

interface StaffScreenProps {
  currentUser: UserProfile;
  canSwitchEmployees: boolean;
  employees: UserProfile[];
  classesMap: Record<EmployeeClassId, EmployeeClassDefinition>;
  monthlyPlans: MonthlySalesPlan[];
  shiftRecords: EmployeeShiftCashRecord[];
  zReports: ZReportRecord[];
  posReceipts: PosReceipt[];
  currentMonthIso: string;
  onCreateEmployee: (payload: {
    fullName: string;
    displayName?: string;
    classId: EmployeeClassId;
    position: string;
    department?: string;
    email: string;
    phone: string;
    telegram?: string;
    primaryOutlet: string;
    assignedOutlet?: RetailOutlet;
    workSchedule?: string;
    salaryConfig: EmployeeSalaryConfig;
  }) => Promise<{ ok: boolean; message?: string }>;
  onUpdateEmployee: (
    employeeId: string,
    payload: {
      fullName?: string;
      displayName?: string;
      classId?: EmployeeClassId;
      position?: string;
      department?: string;
      email?: string;
      phone?: string;
      telegram?: string;
      primaryOutlet?: string;
      assignedOutlet?: RetailOutlet | null;
      workSchedule?: string;
      shiftStatus?: 'На зміні' | 'У виїзді' | 'Поза офісом';
      salaryConfig?: EmployeeSalaryConfig;
    }
  ) => Promise<{ ok: boolean; message?: string }>;
  onUpsertMonthlyPlan: (
    monthIso: string,
    payload: {
      outletTargetsUah: Record<RetailOutlet, number>;
      networkTargetCashUah?: number;
      note?: string;
    }
  ) => Promise<{ ok: boolean; message?: string }>;
  onAddShiftRecord: (payload: {
    employeeId: string;
    shiftDateIso: string;
    outlet: RetailOutlet | 'Головний склад' | 'Офіс · Усі точки';
    cashRegisterTotalUah: number;
    receiptsCount: number;
    note?: string;
  }) => Promise<{ ok: boolean; message?: string }>;
  onSwitchEmployee?: (employeeId: string) => void;
  onOpenEmployeeChat?: (employee: UserProfile) => void;
  onNotify: (text: string) => void;
  onOpenMobileMenu: () => void;
}

const RETAIL_OUTLETS: RetailOutlet[] = [
  'Точка «Центр»',
  'Точка «Таїрова»',
  'Точка «Привоз»',
];

const fmtMoney = (val: number): string =>
  `${Math.round(val).toLocaleString('uk-UA')} ₴`;

type StaffTab = 'payroll' | 'profiles';

interface EmployeeFormState {
  employeeId?: string;
  fullName: string;
  displayName: string;
  classId: EmployeeClassId;
  position: string;
  department: string;
  email: string;
  phone: string;
  telegram: string;
  primaryOutlet: string;
  assignedOutlet: RetailOutlet | '';
  workSchedule: string;
  shiftStatus: 'На зміні' | 'У виїзді' | 'Поза офісом';
  baseRateUah: string;
  planBonusRateUah: string;
  shiftCommissionPct: string;
  planScope: 'outlet' | 'network';
}

export const StaffScreen: React.FC<StaffScreenProps> = ({
  currentUser,
  canSwitchEmployees,
  employees,
  classesMap,
  monthlyPlans,
  shiftRecords,
  zReports,
  posReceipts,
  currentMonthIso,
  onCreateEmployee,
  onUpdateEmployee,
  onUpsertMonthlyPlan,
  onAddShiftRecord,
  onSwitchEmployee,
  onOpenEmployeeChat,
  onNotify,
  onOpenMobileMenu,
}) => {
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<StaffTab>('payroll');
  const [selectedMonthIso, setSelectedMonthIso] = useState<string>(currentMonthIso);
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState<EmployeeClassId | 'all'>('all');

  // Modals
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [editorSaving, setEditorSaving] = useState(false);
  const [form, setForm] = useState<EmployeeFormState | null>(null);

  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [planMonthInput, setPlanMonthInput] = useState(selectedMonthIso);
  const [planCenter, setPlanCenter] = useState('240000');
  const [planTairova, setPlanTairova] = useState('190000');
  const [planPrivoz, setPlanPrivoz] = useState('170000');
  const [planNote, setPlanNote] = useState('');
  const [planSaving, setPlanSaving] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  const [inspectedEmployeeId, setInspectedEmployeeId] = useState<string | null>(null);
  const [shiftDateInput, setShiftDateInput] = useState('2026-12-18');
  const [shiftCashInput, setShiftCashInput] = useState('18500');
  const [shiftReceiptsInput, setShiftReceiptsInput] = useState('42');
  const [shiftSaving, setShiftSaving] = useState(false);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      currentMonthIso,
    ]);
    for (const p of monthlyPlans) set.add(p.monthIso);
    for (const s of shiftRecords) set.add(s.monthIso);
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [monthlyPlans, shiftRecords, currentMonthIso]);

  const payrollSummary = useMemo(
    () =>
      calculateMonthlyPayrollTable({
        employees,
        monthIso: selectedMonthIso,
        plans: monthlyPlans,
        shiftRecords,
        zReports,
        posReceipts,
      }),
    [employees, selectedMonthIso, monthlyPlans, shiftRecords, zReports, posReceipts]
  );

  const filteredPayrollRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payrollSummary.rows.filter((row) => {
      if (classFilter !== 'all' && row.classId !== classFilter) return false;
      if (!q) return true;
      return (
        row.fullName.toLowerCase().includes(q) ||
        row.position.toLowerCase().includes(q) ||
        row.outletLabel.toLowerCase().includes(q)
      );
    });
  }, [payrollSummary.rows, searchQuery, classFilter]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (classFilter !== 'all' && emp.classId !== classFilter) return false;
      if (!q) return true;
      return (
        emp.fullName.toLowerCase().includes(q) ||
        emp.position.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q) ||
        emp.primaryOutlet.toLowerCase().includes(q)
      );
    });
  }, [employees, searchQuery, classFilter]);

  const isOwner = currentUser.classId === 'owner';

  const openAddEmployeeModal = () => {
    const defCfg = getDefaultSalaryConfigForClass('cashier');
    setForm({
      fullName: '',
      displayName: '',
      classId: 'cashier',
      position: 'Касир-бармен',
      department: 'Роздрібна точка',
      email: '',
      phone: '+380 67 ',
      telegram: '',
      primaryOutlet: 'Точка «Центр»',
      assignedOutlet: 'Точка «Центр»',
      workSchedule: '2/2 · 09:00–22:00',
      shiftStatus: 'На зміні',
      baseRateUah: String(defCfg.baseRateUah),
      planBonusRateUah: String(defCfg.planBonusRateUah),
      shiftCommissionPct: String(defCfg.shiftCommissionPct),
      planScope: defCfg.planScope,
    });
    setEditorError(null);
    setEditorOpen(true);
  };

  const openEditEmployeeModal = (emp: UserProfile) => {
    if (!isOwner && emp.classId === 'owner') {
      onNotify('Керівник не може редагувати профіль або ставку Власника.');
      return;
    }
    setForm({
      employeeId: emp.employeeId,
      fullName: emp.fullName,
      displayName: emp.displayName,
      classId: emp.classId,
      position: emp.position,
      department: emp.department,
      email: emp.email,
      phone: emp.phone,
      telegram: emp.telegram,
      primaryOutlet: emp.primaryOutlet,
      assignedOutlet: emp.assignedOutlet ?? '',
      workSchedule: emp.workSchedule,
      shiftStatus: emp.shiftStatus,
      baseRateUah: String(emp.salaryConfig.baseRateUah),
      planBonusRateUah: String(emp.salaryConfig.planBonusRateUah),
      shiftCommissionPct: String(emp.salaryConfig.shiftCommissionPct),
      planScope: emp.salaryConfig.planScope,
    });
    setEditorError(null);
    setEditorOpen(true);
  };

  const handleClassChangeInForm = (nextClass: EmployeeClassId) => {
    if (!form) return;
    const isNew = !form.employeeId;
    const defCfg = getDefaultSalaryConfigForClass(nextClass);
    const nextAssigned: RetailOutlet | '' =
      nextClass === 'cashier' ? (form.assignedOutlet || 'Точка «Центр»') : '';
    const nextOutlet =
      nextClass === 'cashier'
        ? nextAssigned || 'Точка «Центр»'
        : nextClass === 'warehouse_keeper'
          ? 'Головний склад'
          : 'Офіс · Усі точки';

    setForm({
      ...form,
      classId: nextClass,
      assignedOutlet: nextAssigned,
      primaryOutlet: nextOutlet,
      planScope: nextClass === 'cashier' ? 'outlet' : 'network',
      ...(isNew
        ? {
            baseRateUah: String(defCfg.baseRateUah),
            planBonusRateUah: String(defCfg.planBonusRateUah),
            shiftCommissionPct: String(defCfg.shiftCommissionPct),
          }
        : {}),
    });
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setEditorError(null);

    const baseRate = Number(form.baseRateUah);
    const bonusRate = Number(form.planBonusRateUah);
    const commPct = Number(form.shiftCommissionPct);

    if (form.fullName.trim().length < 3) {
      setEditorError('Вкажіть повне ім’я та прізвище працівника (мін. 3 символи).');
      return;
    }
    if (!form.email.includes('@')) {
      setEditorError('Вкажіть коректний робочий email.');
      return;
    }
    if (!Number.isFinite(baseRate) || baseRate < 0 || !Number.isFinite(bonusRate) || bonusRate < 0) {
      setEditorError('Ставки мають бути невід’ємними числами.');
      return;
    }
    if (bonusRate < baseRate) {
      setEditorError('Перерахована ставка при виконанні плану не може бути меншою за базову ставку.');
      return;
    }
    if (!Number.isFinite(commPct) || commPct < 0 || commPct > 50) {
      setEditorError('Відсоток від кас має бути в межах 0–50%.');
      return;
    }

    const salaryConfig: EmployeeSalaryConfig = {
      baseRateUah: Math.round(baseRate * 100) / 100,
      planBonusRateUah: Math.round(bonusRate * 100) / 100,
      shiftCommissionPct: Math.round(commPct * 100) / 100,
      planScope:
        form.planScope === 'outlet' && form.assignedOutlet ? 'outlet' : 'network',
    };

    const cleanTelegram =
      form.telegram.trim().length >= 2 ? form.telegram.trim() : undefined;

    const ok = await confirm({
      title: form.employeeId
        ? `Зберегти зміни ролі та ЗП для ${form.fullName.trim()}?`
        : `Додати нового працівника ${form.fullName.trim()}?`,
      message: form.employeeId
        ? 'Оновлені права класу, ставка та відсоток від кас одразу вплинуть на розрахунок зарплати та доступи в системі.'
        : 'Працівник отримає доступ згідно з обраним класом та зазначеними умовами оплати праці.',
      details: [
        `Клас доступу: ${classesMap[form.classId]?.name ?? form.classId}`,
        `Базова ставка: ${fmtMoney(baseRate)} → при плані: ${fmtMoney(bonusRate)}`,
        `Відсоток від кас: ${commPct}%`,
      ],
      confirmLabel: form.employeeId ? 'Зберегти зміни' : 'Створити працівника',
      cancelLabel: 'Скасувати',
      tone: 'warning',
    });
    if (!ok) return;

    setEditorSaving(true);
    try {
      if (form.employeeId) {
        const res = await onUpdateEmployee(form.employeeId, {
          fullName: form.fullName.trim(),
          displayName: form.displayName.trim() || form.fullName.trim().split(/\s+/)[0],
          classId: form.classId,
          position: form.position.trim(),
          department: form.department.trim() || undefined,
          email: form.email.trim(),
          phone: form.phone.trim(),
          telegram: cleanTelegram,
          primaryOutlet:
            form.classId === 'cashier' && form.assignedOutlet
              ? form.assignedOutlet
              : form.primaryOutlet.trim(),
          assignedOutlet: form.assignedOutlet || null,
          workSchedule: form.workSchedule.trim() || undefined,
          shiftStatus: form.shiftStatus,
          salaryConfig,
        });
        if (!res.ok) {
          setEditorError(res.message || 'Не вдалося оновити профіль працівника.');
          return;
        }
        onNotify(`Оновлено профіль та умови ЗП для ${form.fullName.trim()}.`);
      } else {
        const res = await onCreateEmployee({
          fullName: form.fullName.trim(),
          displayName: form.displayName.trim() || form.fullName.trim().split(/\s+/)[0],
          classId: form.classId,
          position: form.position.trim(),
          department: form.department.trim() || undefined,
          email: form.email.trim(),
          phone: form.phone.trim(),
          telegram: cleanTelegram,
          primaryOutlet:
            form.classId === 'cashier' && form.assignedOutlet
              ? form.assignedOutlet
              : form.primaryOutlet.trim(),
          assignedOutlet: form.assignedOutlet || undefined,
          workSchedule: form.workSchedule.trim() || undefined,
          salaryConfig,
        });
        if (!res.ok) {
          setEditorError(res.message || 'Не вдалося додати працівника.');
          return;
        }
        onNotify(`Додано працівника ${form.fullName.trim()} (ставка ${fmtMoney(baseRate)} → ${fmtMoney(bonusRate)}).`);
      }
      setEditorOpen(false);
    } finally {
      setEditorSaving(false);
    }
  };

  const openPlanModal = (monthIsoToEdit = selectedMonthIso) => {
    const existing = monthlyPlans.find((p) => p.monthIso === monthIsoToEdit) ?? payrollSummary.plan;
    setPlanMonthInput(monthIsoToEdit);
    setPlanCenter(String(existing.outletTargetsUah['Точка «Центр»']));
    setPlanTairova(String(existing.outletTargetsUah['Точка «Таїрова»']));
    setPlanPrivoz(String(existing.outletTargetsUah['Точка «Привоз»']));
    setPlanNote(existing.note ?? '');
    setPlanError(null);
    setPlanModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlanError(null);
    const c = Number(planCenter);
    const t = Number(planTairova);
    const p = Number(planPrivoz);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(planMonthInput)) {
      setPlanError('Оберіть коректний місяць у форматі РРРР-ММ.');
      return;
    }
    if (!Number.isFinite(c) || c < 0 || !Number.isFinite(t) || t < 0 || !Number.isFinite(p) || p < 0) {
      setPlanError('Планові суми мають бути невід’ємними числами.');
      return;
    }

    const totalPreview = Math.round((c + t + p) * 100) / 100;
    const ok = await confirm({
      title: `Оновити план продажів на ${formatMonthIsoLabel(planMonthInput).monthLabel}?`,
      message:
        'Зміна місячного плану автоматично перерахує виконання KPI та бонусні ставки зарплат для всього персоналу.',
      details: [
        `Центр: ${fmtMoney(c)} · Таїрова: ${fmtMoney(t)} · Привоз: ${fmtMoney(p)}`,
        `Сумарний план мережі: ${fmtMoney(totalPreview)}`,
      ],
      confirmLabel: 'Зберегти план',
      cancelLabel: 'Скасувати',
      tone: 'warning',
    });
    if (!ok) return;

    setPlanSaving(true);
    try {
      const outletTargetsUah: Record<RetailOutlet, number> = {
        'Точка «Центр»': Math.round(c * 100) / 100,
        'Точка «Таїрова»': Math.round(t * 100) / 100,
        'Точка «Привоз»': Math.round(p * 100) / 100,
      };
      const networkTargetCashUah = Math.round((c + t + p) * 100) / 100;
      const res = await onUpsertMonthlyPlan(planMonthInput, {
        outletTargetsUah,
        networkTargetCashUah,
        note: planNote.trim() || undefined,
      });
      if (!res.ok) {
        setPlanError(res.message || 'Не вдалося зберегти план.');
        return;
      }
      setSelectedMonthIso(planMonthInput);
      setPlanModalOpen(false);
      onNotify(
        `План за ${formatMonthIsoLabel(planMonthInput).monthLabel} оновлено (${fmtMoney(networkTargetCashUah)}) — ставки перераховано.`
      );
    } finally {
      setPlanSaving(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportPayrollSheetCsv(payrollSummary);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `payroll-${selectedMonthIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Експортовано відомість ЗП за ${payrollSummary.monthLabel} (CSV).`);
  };

  const inspectedEmployee = useMemo(
    () => employees.find((e) => e.employeeId === inspectedEmployeeId) ?? null,
    [employees, inspectedEmployeeId]
  );

  const inspectedRow: EmployeeMonthlyPayrollRow | null = useMemo(
    () =>
      inspectedEmployee
        ? payrollSummary.rows.find((r) => r.employeeId === inspectedEmployee.employeeId) ?? null
        : null,
    [inspectedEmployee, payrollSummary.rows]
  );

  const inspectedEmployeeShifts = useMemo(() => {
    if (!inspectedEmployee) return [];
    return shiftRecords
      .filter(
        (s) => s.employeeId === inspectedEmployee.employeeId && s.monthIso === selectedMonthIso
      )
      .sort((a, b) => b.shiftDateIso.localeCompare(a.shiftDateIso));
  }, [inspectedEmployee, shiftRecords, selectedMonthIso]);

  const inspectedEmployeeHistory = useMemo(() => {
    if (!inspectedEmployee) return [];
    const months = [...availableMonths].sort((a, b) => a.localeCompare(b)).slice(-6);
    return buildEmployeeSalaryHistory({
      employee: inspectedEmployee,
      monthsIso: months,
      currentMonthIso,
      plans: monthlyPlans,
      shiftRecords,
      zReports,
      posReceipts,
    });
  }, [
    inspectedEmployee,
    availableMonths,
    currentMonthIso,
    monthlyPlans,
    shiftRecords,
    zReports,
    posReceipts,
  ]);

  const handleQuickAddShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedEmployee) return;
    const cashVal = Number(shiftCashInput);
    const recVal = Number(shiftReceiptsInput);
    if (!Number.isFinite(cashVal) || cashVal <= 0) {
      onNotify('Вкажіть суму каси на зміні (> 0 грн).');
      return;
    }
    const ok = await confirm({
      title: `Записати зміну вручну для ${inspectedEmployee.displayName}?`,
      message:
        'Ручний запис каси вплине на розрахунок комісії та заробітної плати працівника за вибраний місяць.',
      details: [
        `Дата зміни: ${shiftDateInput}`,
        `Каса зміни: ${fmtMoney(cashVal)}`,
        `Кількість чеків: ${Number.isFinite(recVal) ? Math.max(0, Math.trunc(recVal)) : 0}`,
      ],
      confirmLabel: 'Записати зміну',
      cancelLabel: 'Скасувати',
      tone: 'warning',
    });
    if (!ok) return;

    setShiftSaving(true);
    try {
      const outlet: RetailOutlet | 'Головний склад' | 'Офіс · Усі точки' =
        inspectedEmployee.assignedOutlet ??
        (inspectedEmployee.classId === 'warehouse_keeper'
          ? 'Головний склад'
          : 'Офіс · Усі точки');
      const res = await onAddShiftRecord({
        employeeId: inspectedEmployee.employeeId,
        shiftDateIso: shiftDateInput,
        outlet,
        cashRegisterTotalUah: cashVal,
        receiptsCount: Number.isFinite(recVal) ? Math.max(0, Math.trunc(recVal)) : 0,
        note: 'Додано вручну у розділі Персонал',
      });
      if (res.ok) {
        onNotify(
          `Записано зміну ${shiftDateInput} (${fmtMoney(cashVal)}) для ${inspectedEmployee.displayName}.`
        );
      } else {
        onNotify(res.message || 'Не вдалося додати зміну.');
      }
    } finally {
      setShiftSaving(false);
    }
  };

  const networkProgressPct =
    payrollSummary.plan.networkTargetCashUah > 0
      ? Math.round(
          (payrollSummary.outletActuals.networkActualCashUah /
            payrollSummary.plan.networkTargetCashUah) *
            1000
        ) / 10
      : 0;
  const networkPlanAchieved =
    payrollSummary.plan.networkTargetCashUah > 0 &&
    payrollSummary.outletActuals.networkActualCashUah >=
      payrollSummary.plan.networkTargetCashUah;

  const formBaseNum = Number(form?.baseRateUah || 0);
  const formBonusNum = Number(form?.planBonusRateUah || 0);
  const formCommNum = Number(form?.shiftCommissionPct || 0);

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-7 py-5 pb-24">
      <div className="max-w-[1440px] mx-auto space-y-5">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenMobileMenu}
              className="md:hidden p-2 rounded-xl bg-white/80 dark:bg-white/10 border border-[#E4E7EE] dark:border-white/10 text-[#12141A] dark:text-white"
              aria-label="Меню"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-[22px] sm:text-[25px] font-bold tracking-tight text-[#12141A] dark:text-white">
                Персонал
              </h1>
              <p className="text-[13px] text-[#667085] dark:text-[#9AA8BF]">
                Зарплата (Ставка + 5% від загальних кас змін), плани перерахунку та профілі всіх працівників
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Segmented Tab Switcher */}
            <div className="inline-flex p-1 rounded-xl bg-[#EDF1F7] dark:bg-white/10 border border-[#E0E6F0] dark:border-white/10">
              <button
                type="button"
                data-testid="staff-tab-payroll"
                onClick={() => setActiveTab('payroll')}
                className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition-all ${
                  activeTab === 'payroll'
                    ? 'bg-white dark:bg-[#19263D] text-[#12141A] dark:text-white shadow-xs'
                    : 'text-[#5D6475] dark:text-[#A4B3CA] hover:text-[#12141A] dark:hover:text-white'
                }`}
              >
                Зарплата та план
              </button>
              <button
                type="button"
                data-testid="staff-tab-profiles"
                onClick={() => setActiveTab('profiles')}
                className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition-all ${
                  activeTab === 'profiles'
                    ? 'bg-white dark:bg-[#19263D] text-[#12141A] dark:text-white shadow-xs'
                    : 'text-[#5D6475] dark:text-[#A4B3CA] hover:text-[#12141A] dark:hover:text-white'
                }`}
              >
                Співробітники ({employees.length})
              </button>
            </div>

            <button
              type="button"
              data-testid="open-plan-modal-btn"
              onClick={() => openPlanModal(selectedMonthIso)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-[13px] font-semibold bg-white/90 dark:bg-[#142238] text-[#12141A] dark:text-white border border-[#DCE2EC] dark:border-white/15 hover:bg-white dark:hover:bg-[#1A2B46] transition-colors"
            >
              <Target className="w-4 h-4 text-[#0071BE] dark:text-[#65C4F2]" />
              Встановити план
            </button>

            <button
              type="button"
              data-testid="open-add-employee-btn"
              onClick={openAddEmployeeModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[13px] font-semibold bg-[#0071BE] hover:bg-[#005D9E] text-white shadow-xs transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              Додати працівника
            </button>
          </div>
        </header>

        {/* TAB 1: PAYROLL & MONTHLY PLAN */}
        {activeTab === 'payroll' && (
          <div className="space-y-5">
            {/* Month Picker & Monthly Plan Card */}
            <section className="bg-white/80 dark:bg-[#101A2C]/85 backdrop-blur-md border border-[#E4E7EE]/90 dark:border-white/10 rounded-[20px] p-5 shadow-[0_6px_24px_rgba(18,20,26,0.04)]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EEF0F5] dark:border-white/10">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#12141A] dark:text-white mr-1">
                    <Calendar className="w-4 h-4 text-[#0071BE] dark:text-[#65C4F2]" />
                    <span>Розрахунковий місяць:</span>
                  </div>
                  <select
                    data-testid="payroll-month-select"
                    value={selectedMonthIso}
                    onChange={(e) => setSelectedMonthIso(e.target.value)}
                    className="px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[#F4F7FB] dark:bg-[#0C1628] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0071BE]/30"
                  >
                    {availableMonths.map((mIso) => (
                      <option key={mIso} value={mIso}>
                        {formatMonthIsoLabel(mIso).monthLabel}
                        {mIso === currentMonthIso ? ' (Поточний)' : ''}
                      </option>
                    ))}
                  </select>

                  <div className="hidden xl:flex items-center gap-1 ml-1">
                    {availableMonths.slice(0, 6).map((mIso) => (
                      <button
                        key={mIso}
                        type="button"
                        onClick={() => setSelectedMonthIso(mIso)}
                        className={`px-2.5 py-1 rounded-lg text-[12px] font-medium transition-colors ${
                          selectedMonthIso === mIso
                            ? 'bg-[#0071BE] text-white'
                            : 'text-[#5D6475] dark:text-[#A4B3CA] hover:bg-[#EDF1F7] dark:hover:bg-white/10'
                        }`}
                      >
                        {formatMonthIsoLabel(mIso).shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="text-[12px] text-[#667085] dark:text-[#9AA8BF]">
                    План оновив: {payrollSummary.plan.updatedBy}
                  </span>
                  <button
                    type="button"
                    onClick={() => openPlanModal(selectedMonthIso)}
                    className="text-[12.5px] font-semibold text-[#0071BE] dark:text-[#65C4F2] hover:underline"
                  >
                    Змінити план
                  </button>
                </div>
              </div>

              {/* Network Plan + 3 Outlets Progress */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 items-center">
                <div className="lg:col-span-5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[#12141A] dark:text-white">
                      План мережі · {payrollSummary.monthLabel}
                    </span>
                    <span
                      className={`text-[12px] font-semibold tabular-nums ${
                        networkPlanAchieved
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[#0071BE] dark:text-[#65C4F2]'
                      }`}
                    >
                      {networkProgressPct.toFixed(1)}% {networkPlanAchieved ? '· Перерахунок активний' : ''}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 tabular-nums">
                    <span className="text-[22px] font-bold text-[#12141A] dark:text-white">
                      {fmtMoney(payrollSummary.outletActuals.networkActualCashUah)}
                    </span>
                    <span className="text-[13px] text-[#667085] dark:text-[#9AA8BF]">
                      ціль {fmtMoney(payrollSummary.plan.networkTargetCashUah)}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-[#EAF0F7] dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        networkPlanAchieved
                          ? 'bg-emerald-500'
                          : 'bg-gradient-to-r from-[#0071BE] to-[#1FA4DC]'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(3, networkProgressPct))}%` }}
                    />
                  </div>
                  {payrollSummary.plan.note && (
                    <p className="text-[12px] text-[#667085] dark:text-[#9AA8BF]">
                      {payrollSummary.plan.note}
                    </p>
                  )}
                </div>

                {/* 3 Retail Outlets Targets */}
                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {RETAIL_OUTLETS.map((outlet) => {
                    const actual = payrollSummary.outletActuals.outletActualsUah[outlet];
                    const target = payrollSummary.plan.outletTargetsUah[outlet];
                    const pct = target > 0 ? Math.round((actual / target) * 1000) / 10 : 0;
                    const done = target > 0 && actual >= target;

                    return (
                      <div
                        key={outlet}
                        className="rounded-2xl p-3.5 bg-[#F7F9FC] dark:bg-[#0B1322]/75 border border-[#E6EBF3] dark:border-white/10"
                      >
                        <div className="flex items-center justify-between gap-1 mb-1.5">
                          <span className="text-[12.5px] font-semibold text-[#12141A] dark:text-white truncate">
                            {outlet.replace('Точка ', '')}
                          </span>
                          <span
                            className={`text-[11.5px] font-semibold tabular-nums ${
                              done
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-[#5D6475] dark:text-[#9AA8BF]'
                            }`}
                          >
                            {pct.toFixed(0)}%
                          </span>
                        </div>
                        <div className="text-[14px] font-bold tabular-nums text-[#12141A] dark:text-white">
                          {fmtMoney(actual)}
                        </div>
                        <div className="text-[11.5px] tabular-nums text-[#667085] dark:text-[#9AA8BF] mb-2">
                          план {fmtMoney(target)}
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#E3E9F3] dark:bg-white/10 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              done ? 'bg-emerald-500' : 'bg-[#0071BE]'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(4, pct))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 4 KPI Summary Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="bg-white/80 dark:bg-[#101A2C]/85 border border-[#E4E7EE]/90 dark:border-white/10 rounded-[18px] p-4">
                <p className="text-[12px] font-medium text-[#667085] dark:text-[#9AA8BF]">
                  Фонд оплати праці ({payrollSummary.monthLabel})
                </p>
                <p
                  data-testid="payroll-kpi-total"
                  className="text-[24px] font-bold tabular-nums text-[#12141A] dark:text-white mt-1"
                >
                  {fmtMoney(payrollSummary.totalPayrollGrossUah)}
                </p>
                <p className="text-[12px] tabular-nums text-[#667085] dark:text-[#9AA8BF] mt-1">
                  Орієнтовно на руки: {fmtMoney(payrollSummary.totalPayrollGrossUah * 0.77)}
                </p>
              </div>

              <div className="bg-white/80 dark:bg-[#101A2C]/85 border border-[#E4E7EE]/90 dark:border-white/10 rounded-[18px] p-4">
                <p className="text-[12px] font-medium text-[#667085] dark:text-[#9AA8BF]">
                  Перерахунок ставок за план
                </p>
                <p
                  data-testid="payroll-kpi-recalc"
                  className={`text-[24px] font-bold tabular-nums mt-1 ${
                    payrollSummary.totalPlanBonusDeltaUah > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-[#12141A] dark:text-white'
                  }`}
                >
                  +{fmtMoney(payrollSummary.totalPlanBonusDeltaUah)}
                </p>
                <p className="text-[12px] text-[#667085] dark:text-[#9AA8BF] mt-1">
                  План виконано: {payrollSummary.planAchievedCount} з {payrollSummary.rows.length} працівників
                </p>
              </div>

              <div className="bg-white/80 dark:bg-[#101A2C]/85 border border-[#E4E7EE]/90 dark:border-white/10 rounded-[18px] p-4">
                <p className="text-[12px] font-medium text-[#667085] dark:text-[#9AA8BF]">
                  Нараховано % від кас змін
                </p>
                <p className="text-[24px] font-bold tabular-nums text-[#0071BE] dark:text-[#65C4F2] mt-1">
                  {fmtMoney(payrollSummary.totalCommissionUah)}
                </p>
                <p className="text-[12px] tabular-nums text-[#667085] dark:text-[#9AA8BF] mt-1">
                  За {payrollSummary.totalShifts} відпрацьованих змін
                </p>
              </div>

              <div className="bg-white/80 dark:bg-[#101A2C]/85 border border-[#E4E7EE]/90 dark:border-white/10 rounded-[18px] p-4">
                <p className="text-[12px] font-medium text-[#667085] dark:text-[#9AA8BF]">
                  Середня ЗП (контроль 2 МЗП)
                </p>
                <p className="text-[24px] font-bold tabular-nums text-[#12141A] dark:text-white mt-1">
                  {fmtMoney(payrollSummary.averageSalaryUah)}
                </p>
                <p
                  className={`text-[12px] mt-1 inline-flex items-center gap-1 font-medium ${
                    payrollSummary.meets2MzpNetwork
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {payrollSummary.meets2MzpNetwork ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Вище порогу 2 МЗП ({fmtMoney(PAYROLL_2026_MIN_AVG_2MZP_UAH)})
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Нижче 2 МЗП ({fmtMoney(PAYROLL_2026_MIN_AVG_2MZP_UAH)})
                    </>
                  )}
                </p>
              </div>
            </section>

            {/* Payroll Table */}
            <section className="bg-white/80 dark:bg-[#101A2C]/85 backdrop-blur-md border border-[#E4E7EE]/90 dark:border-white/10 rounded-[20px] overflow-hidden shadow-[0_6px_24px_rgba(18,20,26,0.04)]">
              <div className="px-5 py-4 border-b border-[#EEF0F5] dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-[#12141A] dark:text-white">
                    Таблиця розрахунку зарплати · {payrollSummary.monthLabel}
                  </h2>
                  <p className="text-[12px] text-[#667085] dark:text-[#9AA8BF]">
                    Натисніть на співробітника, щоб переглянути його зміни, історію за 6 місяців або змінити індивідуальну ставку
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#8A94A6] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Пошук співробітника..."
                      className="pl-9 pr-3 py-1.5 w-[210px] rounded-xl text-[13px] bg-[#F4F7FB] dark:bg-[#0C1628] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white placeholder:text-[#8A94A6] focus:outline-none focus:ring-2 focus:ring-[#0071BE]/30"
                    />
                  </div>

                  <button
                    type="button"
                    data-testid="export-payroll-csv-btn"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12.5px] font-semibold bg-[#F4F7FB] dark:bg-white/10 text-[#12141A] dark:text-white border border-[#DCE2EC] dark:border-white/15 hover:bg-[#E9EFF7] dark:hover:bg-white/15 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Експорт CSV
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table
                  data-testid="staff-payroll-table"
                  className="w-full text-left border-collapse min-w-[960px]"
                >
                  <thead>
                    <tr className="border-b border-[#EEF0F5] dark:border-white/10 text-[11.5px] uppercase tracking-wider text-[#667085] dark:text-[#9AA8BF] bg-[#F8FAFD] dark:bg-[#0C1525]">
                      <th className="py-3 px-4 font-semibold">Співробітник</th>
                      <th className="py-3 px-3 font-semibold text-right">Зміни</th>
                      <th className="py-3 px-3 font-semibold text-right">Каса на змінах</th>
                      <th className="py-3 px-3 font-semibold text-right">Ставка (базова → план)</th>
                      <th className="py-3 px-3 font-semibold text-right">% від кас</th>
                      <th className="py-3 px-3 font-semibold">Статус плану</th>
                      <th className="py-3 px-4 font-semibold text-right">Нараховано всього</th>
                      <th className="py-3 px-4 font-semibold text-right">Дії</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF0F5] dark:divide-white/10 text-[13px]">
                    {filteredPayrollRows.map((row) => {
                      const empObj = employees.find((e) => e.employeeId === row.employeeId);
                      const canEditThisRow = isOwner || row.classId !== 'owner';
                      return (
                        <tr
                          key={row.employeeId}
                          data-testid={`payroll-row-${row.employeeId}`}
                          className="hover:bg-[#F5F8FC] dark:hover:bg-white/[0.03] transition-colors"
                        >
                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => setInspectedEmployeeId(row.employeeId)}
                              className="flex items-center gap-3 text-left group"
                            >
                              <div className="w-9 h-9 rounded-full bg-[#0071BE]/12 dark:bg-[#1FA4DC]/20 text-[#005A99] dark:text-[#7CD0F7] font-bold text-[13px] flex items-center justify-center shrink-0">
                                {row.initial}
                              </div>
                              <div>
                                <div className="font-semibold text-[#12141A] dark:text-white group-hover:text-[#0071BE] dark:group-hover:text-[#65C4F2] transition-colors">
                                  {row.fullName}
                                </div>
                                <div className="text-[12px] text-[#667085] dark:text-[#9AA8BF]">
                                  {row.position} · {row.outletLabel}
                                </div>
                              </div>
                            </button>
                          </td>

                          <td className="py-3.5 px-3 text-right tabular-nums font-medium text-[#12141A] dark:text-[#E5ECF7]">
                            {row.shiftsWorkedCount}
                          </td>

                          <td className="py-3.5 px-3 text-right tabular-nums font-medium text-[#12141A] dark:text-[#E5ECF7]">
                            {fmtMoney(row.workedShiftsCashUah)}
                            {row.includesLivePos && (
                              <div className="text-[10.5px] text-[#0071BE] dark:text-[#65C4F2]">
                                + жива каса
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-3 text-right tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-[#12141A] dark:text-white">
                              {fmtMoney(row.appliedRateUah)}
                            </div>
                            <div className="text-[11.5px] text-[#667085] dark:text-[#9AA8BF]">
                              {row.planAchieved ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                  {fmtMoney(row.baseRateUah)} → +{fmtMoney(row.planRecalcDeltaUah)}
                                </span>
                              ) : (
                                <>при плані: {fmtMoney(row.planBonusRateUah)}</>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-3 text-right tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-[#0071BE] dark:text-[#65C4F2]">
                              +{fmtMoney(row.commissionAmountUah)}
                            </div>
                            <div className="text-[11px] text-[#667085] dark:text-[#9AA8BF]">
                              {row.shiftCommissionPct}%
                            </div>
                          </td>

                          <td className="py-3.5 px-3 whitespace-nowrap">
                            {row.planAchieved ? (
                              <span
                                data-testid={`payroll-plan-status-${row.employeeId}`}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold whitespace-nowrap bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                Виконано ({row.planProgressPct.toFixed(0)}%)
                              </span>
                            ) : (
                              <span
                                data-testid={`payroll-plan-status-${row.employeeId}`}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-medium whitespace-nowrap bg-slate-500/10 text-[#475467] dark:text-[#A9B8CF] border border-slate-500/20"
                              >
                                {row.planProgressPct.toFixed(0)}% · базова
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">
                            <div
                              data-testid={`payroll-total-${row.employeeId}`}
                              className="text-[15px] font-bold text-[#12141A] dark:text-white"
                            >
                              {fmtMoney(row.totalSalaryUah)}
                            </div>
                            <div className="text-[11px] text-[#667085] dark:text-[#9AA8BF]">
                              ~на руки {fmtMoney(row.estimatedNetUah)}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setInspectedEmployeeId(row.employeeId)}
                                className="px-2.5 py-1 rounded-lg text-[12px] font-medium bg-[#F4F7FB] dark:bg-white/10 text-[#344054] dark:text-[#DCE6F5] hover:bg-[#E7EEF7] dark:hover:bg-white/15"
                              >
                                Деталі
                              </button>
                              {empObj && canEditThisRow && (
                                <button
                                  type="button"
                                  data-testid={`edit-salary-row-btn-${row.employeeId}`}
                                  onClick={() => openEditEmployeeModal(empObj)}
                                  className="p-1.5 rounded-lg text-[#5D6475] dark:text-[#A4B3CA] hover:bg-[#EDF1F7] dark:hover:bg-white/10 hover:text-[#0071BE]"
                                  title="Змінити ставку та профіль"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-[#E4E7EE] dark:border-white/15 bg-[#F8FAFD] dark:bg-[#0C1525] font-semibold text-[13px]">
                      <td className="py-3.5 px-4 text-[#12141A] dark:text-white">
                        Разом по відображеним ({filteredPayrollRows.length})
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-[#12141A] dark:text-white">
                        {filteredPayrollRows.reduce((s, r) => s + r.shiftsWorkedCount, 0)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-[#12141A] dark:text-white">
                        {fmtMoney(filteredPayrollRows.reduce((s, r) => s + r.workedShiftsCashUah, 0))}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-[#12141A] dark:text-white">
                        {fmtMoney(filteredPayrollRows.reduce((s, r) => s + r.appliedRateUah, 0))}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-[#0071BE] dark:text-[#65C4F2]">
                        +{fmtMoney(filteredPayrollRows.reduce((s, r) => s + r.commissionAmountUah, 0))}
                      </td>
                      <td className="py-3.5 px-3 text-[12px] text-[#667085] dark:text-[#9AA8BF]">
                        {filteredPayrollRows.filter((r) => r.planAchieved).length} з виконаним планом
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums text-[15px] font-bold text-[#12141A] dark:text-white">
                        {fmtMoney(filteredPayrollRows.reduce((s, r) => s + r.totalSalaryUah, 0))}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: EMPLOYEES DIRECTORY & PROFILES */}
        {activeTab === 'profiles' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'all', label: 'Усі працівники' },
                    { id: 'owner', label: 'Власник' },
                    { id: 'manager', label: 'Керівники' },
                    { id: 'cashier', label: 'Касири' },
                    { id: 'warehouse_keeper', label: 'Склад' },
                    { id: 'accountant', label: 'Бухгалтерія' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setClassFilter(item.id)}
                    className={`px-3 py-1.5 rounded-xl text-[12.5px] font-medium transition-colors ${
                      classFilter === item.id
                        ? 'bg-[#0071BE] text-white'
                        : 'bg-white/80 dark:bg-white/10 text-[#475467] dark:text-[#B5C3D8] border border-[#E4E7EE] dark:border-white/10 hover:bg-white dark:hover:bg-white/15'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#8A94A6] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ім’я, посада, email, точка..."
                  className="pl-9 pr-3 py-1.5 w-[240px] rounded-xl text-[13px] bg-white/90 dark:bg-[#0C1628] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white placeholder:text-[#8A94A6] focus:outline-none focus:ring-2 focus:ring-[#0071BE]/30"
                />
              </div>
            </div>

            <div
              data-testid="staff-profiles-grid"
              className="grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              {filteredEmployees.map((emp) => {
                const cls = classesMap[emp.classId];
                const canEditThisEmp = isOwner || emp.classId !== 'owner';
                const bonusDelta = Math.max(
                  0,
                  emp.salaryConfig.planBonusRateUah - emp.salaryConfig.baseRateUah
                );

                return (
                  <article
                    key={emp.employeeId}
                    data-testid={`employee-card-${emp.employeeId}`}
                    className="bg-white/85 dark:bg-[#101A2C]/85 backdrop-blur-md border border-[#E4E7EE]/90 dark:border-white/10 rounded-[20px] p-5 flex flex-col justify-between gap-4 shadow-[0_6px_20px_rgba(18,20,26,0.03)]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5">
                        <div className="w-11 h-11 rounded-2xl bg-[#0071BE]/12 dark:bg-[#1FA4DC]/20 text-[#005A99] dark:text-[#7CD0F7] font-bold text-[16px] flex items-center justify-center shrink-0">
                          {emp.initial}
                        </div>
                        <div>
                          <h3 className="text-[15.5px] font-bold text-[#12141A] dark:text-white">
                            {emp.fullName}
                          </h3>
                          <p className="text-[12.5px] text-[#5D6475] dark:text-[#A4B3CA]">
                            {emp.position} · {cls?.shortName ?? emp.accessLevel}
                          </p>
                          <p className="text-[12px] text-[#7B8498] dark:text-[#8FA0BA] mt-0.5">
                            {emp.primaryOutlet} · {emp.workSchedule}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full ${
                          emp.shiftStatus === 'На зміні'
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-500/12 text-[#475467] dark:text-[#A4B3CA]'
                        }`}
                      >
                        {emp.shiftStatus}
                      </span>
                    </div>

                    {/* Contacts line (clean unboxed metadata) */}
                    <div className="text-[12.5px] text-[#5D6475] dark:text-[#A4B3CA] flex flex-wrap gap-x-3 gap-y-1">
                      <span>{emp.email}</span>
                      <span>·</span>
                      <span>{emp.phone}</span>
                      <span>·</span>
                      <span className="text-[#0071BE] dark:text-[#65C4F2]">{emp.telegram}</span>
                    </div>

                    {/* Individual Salary & Plan Recalc Block */}
                    <div className="rounded-2xl bg-[#F6F9FD] dark:bg-[#0B1424] border border-[#E6ECF5] dark:border-white/10 p-3.5 grid grid-cols-3 gap-3">
                      <div>
                        <p className="text-[11px] text-[#667085] dark:text-[#93A3BC]">
                          Базова ставка
                        </p>
                        <p className="text-[14.5px] font-bold tabular-nums text-[#12141A] dark:text-white mt-0.5">
                          {fmtMoney(emp.salaryConfig.baseRateUah)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#667085] dark:text-[#93A3BC]">
                          При виконанні плану
                        </p>
                        <p className="text-[14.5px] font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                          {fmtMoney(emp.salaryConfig.planBonusRateUah)}
                        </p>
                        <p className="text-[10.5px] tabular-nums text-emerald-600/90 dark:text-emerald-400/80">
                          +{fmtMoney(bonusDelta)} перерахунок
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#667085] dark:text-[#93A3BC]">
                          % від кас змін
                        </p>
                        <p className="text-[14.5px] font-bold tabular-nums text-[#0071BE] dark:text-[#65C4F2] mt-0.5">
                          {emp.salaryConfig.shiftCommissionPct}%
                        </p>
                        <p className="text-[10.5px] text-[#667085] dark:text-[#93A3BC] truncate">
                          {emp.salaryConfig.planScope === 'outlet' ? 'План точки' : 'План мережі'}
                        </p>
                      </div>
                    </div>

                    {/* Card Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        {canEditThisEmp && (
                          <button
                            type="button"
                            data-testid={`edit-employee-btn-${emp.employeeId}`}
                            onClick={() => openEditEmployeeModal(emp)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12.5px] font-semibold bg-[#0071BE]/10 text-[#005A99] dark:text-[#7CD0F7] hover:bg-[#0071BE]/18 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Редагувати ставку й профіль
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setInspectedEmployeeId(emp.employeeId)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12.5px] font-medium bg-[#F4F7FB] dark:bg-white/10 text-[#344054] dark:text-[#DCE6F5] hover:bg-[#E7EEF7] dark:hover:bg-white/15"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          ЗП та зміни
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {onOpenEmployeeChat && (
                          <button
                            type="button"
                            onClick={() => onOpenEmployeeChat(emp)}
                            className="p-2 rounded-xl text-[#5D6475] dark:text-[#A4B3CA] hover:bg-[#EDF1F7] dark:hover:bg-white/10 hover:text-[#0071BE]"
                            title="Написати в чат"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </button>
                        )}
                        {canSwitchEmployees &&
                          onSwitchEmployee &&
                          emp.employeeId !== currentUser.employeeId && (
                            <button
                              type="button"
                              onClick={() => onSwitchEmployee(emp.employeeId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-medium text-[#5D6475] dark:text-[#A4B3CA] hover:bg-[#EDF1F7] dark:hover:bg-white/10"
                              title="Перевірити систему від імені цього співробітника"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              Увійти як
                            </button>
                          )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* MODAL 1: ADD / EDIT EMPLOYEE + INDIVIDUAL SALARY CONFIG */}
      {editorOpen && form && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !editorSaving && setEditorOpen(false)}
        >
          <div
            data-testid="employee-editor-modal"
            className="w-full max-w-[680px] max-h-[90vh] overflow-y-auto bg-white dark:bg-[#101A2C] border border-[#E4E7EE] dark:border-white/15 rounded-[22px] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#EEF0F5] dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Users className="w-5 h-5 text-[#0071BE] dark:text-[#65C4F2]" />
                <h2 className="text-[17px] font-bold text-[#12141A] dark:text-white">
                  {form.employeeId
                    ? 'Редагувати дані та ставку працівника'
                    : 'Додати нового працівника'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-1.5 rounded-lg text-[#667085] hover:bg-[#F2F4F8] dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="p-6 space-y-5">
              {editorError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-[13px]">
                  {editorError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block">
                  <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                    Прізвище та ім’я *
                  </span>
                  <input
                    data-testid="emp-input-fullname"
                    type="text"
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="Наприклад, Марія Гончаренко"
                    className="mt-1 w-full px-3 py-2 rounded-xl text-[13.5px] bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                  />
                </label>

                <label className="block">
                  <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                    Коротке ім’я в інтерфейсі
                  </span>
                  <input
                    type="text"
                    value={form.displayName}
                    onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                    placeholder="Марія"
                    className="mt-1 w-full px-3 py-2 rounded-xl text-[13.5px] bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                  />
                </label>

                <label className="block">
                  <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                    Клас доступу *
                  </span>
                  <select
                    data-testid="emp-input-class"
                    value={form.classId}
                    onChange={(e) =>
                      handleClassChangeInForm(e.target.value as EmployeeClassId)
                    }
                    className="mt-1 w-full px-3 py-2 rounded-xl text-[13.5px] bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                  >
                    {isOwner && <option value="owner">Власник</option>}
                    <option value="manager">Керівник</option>
                    <option value="cashier">Касир</option>
                    <option value="warehouse_keeper">Комірник</option>
                    <option value="accountant">Бухгалтер</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                    Посада *
                  </span>
                  <input
                    data-testid="emp-input-position"
                    type="text"
                    required
                    value={form.position}
                    onChange={(e) => setForm({ ...form, position: e.target.value })}
                    placeholder="Касир-бармен (Центр)"
                    className="mt-1 w-full px-3 py-2 rounded-xl text-[13.5px] bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                  />
                </label>

                <label className="block">
                  <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                    Email для входу *
                  </span>
                  <input
                    data-testid="emp-input-email"
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="maria@pinta.ua"
                    className="mt-1 w-full px-3 py-2 rounded-xl text-[13.5px] bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                  />
                </label>

                <label className="block">
                  <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                    Телефон *
                  </span>
                  <input
                    data-testid="emp-input-phone"
                    type="text"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+380 67 123 45 67"
                    className="mt-1 w-full px-3 py-2 rounded-xl text-[13.5px] bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                  />
                </label>

                <label className="block">
                  <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                    Закріплена точка
                  </span>
                  <select
                    data-testid="emp-input-outlet"
                    value={form.assignedOutlet}
                    onChange={(e) => {
                      const val = e.target.value as RetailOutlet | '';
                      setForm({
                        ...form,
                        assignedOutlet: val,
                        primaryOutlet: val || form.primaryOutlet || 'Офіс · Усі точки',
                        planScope: val ? 'outlet' : 'network',
                      });
                    }}
                    className="mt-1 w-full px-3 py-2 rounded-xl text-[13.5px] bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                  >
                    <option value="">Без прив’язки до однієї точки (Офіс / Склад)</option>
                    {RETAIL_OUTLETS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                    Графік роботи
                  </span>
                  <input
                    type="text"
                    value={form.workSchedule}
                    onChange={(e) => setForm({ ...form, workSchedule: e.target.value })}
                    placeholder="2/2 · 09:00–22:00"
                    className="mt-1 w-full px-3 py-2 rounded-xl text-[13.5px] bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                  />
                </label>

                <label className="block sm:col-span-2">
                  <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                    Telegram (необов’язково)
                  </span>
                  <input
                    type="text"
                    value={form.telegram}
                    onChange={(e) => setForm({ ...form, telegram: e.target.value })}
                    placeholder="@username"
                    className="mt-1 w-full px-3 py-2 rounded-xl text-[13.5px] bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                  />
                </label>
              </div>

              {/* Dedicated Individual Salary Config Section */}
              <div className="rounded-2xl bg-[#F4F8FD] dark:bg-[#0B1527] border border-[#D4E4F7] dark:border-[#1FA4DC]/25 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-[#0071BE] dark:text-[#65C4F2]" />
                    <h3 className="text-[14px] font-bold text-[#12141A] dark:text-white">
                      Індивідуальна ставка та перерахунок при виконанні плану
                    </h3>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block">
                    <span className="text-[11.5px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                      Базова ставка (грн) *
                    </span>
                    <input
                      data-testid="emp-input-base-rate"
                      type="number"
                      min={0}
                      step={100}
                      required
                      value={form.baseRateUah}
                      onChange={(e) => setForm({ ...form, baseRateUah: e.target.value })}
                      className="mt-1 w-full px-3 py-2 rounded-xl text-[14px] font-semibold tabular-nums bg-white dark:bg-[#101D33] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                      Ставка при плані (грн) *
                    </span>
                    <input
                      data-testid="emp-input-bonus-rate"
                      type="number"
                      min={0}
                      step={100}
                      required
                      value={form.planBonusRateUah}
                      onChange={(e) => setForm({ ...form, planBonusRateUah: e.target.value })}
                      className="mt-1 w-full px-3 py-2 rounded-xl text-[14px] font-semibold tabular-nums bg-white dark:bg-[#101D33] border border-emerald-500/40 text-[#12141A] dark:text-white"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[11.5px] font-semibold text-[#005A99] dark:text-[#7CD0F7]">
                      % від кас на змінах *
                    </span>
                    <input
                      data-testid="emp-input-commission-pct"
                      type="number"
                      min={0}
                      max={50}
                      step={0.5}
                      required
                      value={form.shiftCommissionPct}
                      onChange={(e) => setForm({ ...form, shiftCommissionPct: e.target.value })}
                      className="mt-1 w-full px-3 py-2 rounded-xl text-[14px] font-semibold tabular-nums bg-white dark:bg-[#101D33] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] pt-1">
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-[#475467] dark:text-[#B5C3D8]">
                      Контур плану:
                    </span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="planScope"
                        checked={form.planScope === 'outlet'}
                        disabled={!form.assignedOutlet}
                        onChange={() => setForm({ ...form, planScope: 'outlet' })}
                      />
                      <span className={!form.assignedOutlet ? 'opacity-50' : ''}>
                        План закріпленої точки
                      </span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="planScope"
                        checked={form.planScope === 'network'}
                        onChange={() => setForm({ ...form, planScope: 'network' })}
                      />
                      <span>Загальний план мережі</span>
                    </label>
                  </div>
                </div>

                {/* Live Formula Preview */}
                <div className="pt-2 border-t border-[#DCE8F8] dark:border-white/10 text-[12px] text-[#475467] dark:text-[#A8B7CE] tabular-nums">
                  Приклад (150 000 ₴ кас на змінах): без плану ={' '}
                  <strong className="text-[#12141A] dark:text-white">
                    {fmtMoney(formBaseNum + 150000 * (formCommNum / 100))}
                  </strong>{' '}
                  · при виконанні плану ={' '}
                  <strong className="text-emerald-700 dark:text-emerald-400">
                    {fmtMoney(formBonusNum + 150000 * (formCommNum / 100))}
                  </strong>{' '}
                  (перерахунок +{fmtMoney(Math.max(0, formBonusNum - formBaseNum))})
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2 rounded-xl text-[13px] font-semibold text-[#475467] dark:text-[#B5C3D8] hover:bg-[#F2F4F8] dark:hover:bg-white/10"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  data-testid="save-employee-btn"
                  disabled={editorSaving}
                  className="px-5 py-2 rounded-xl text-[13px] font-semibold bg-[#0071BE] hover:bg-[#005D9E] disabled:opacity-60 text-white shadow-xs"
                >
                  {editorSaving
                    ? 'Збереження...'
                    : form.employeeId
                      ? 'Зберегти зміни'
                      : 'Додати працівника'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: MONTHLY SALES PLAN EDITOR */}
      {planModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !planSaving && setPlanModalOpen(false)}
        >
          <div
            data-testid="monthly-plan-modal"
            className="w-full max-w-[540px] bg-white dark:bg-[#101A2C] border border-[#E4E7EE] dark:border-white/15 rounded-[22px] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#EEF0F5] dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Target className="w-5 h-5 text-[#0071BE] dark:text-[#65C4F2]" />
                <h2 className="text-[17px] font-bold text-[#12141A] dark:text-white">
                  Місячний план для перерахунку ставок
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="p-1.5 rounded-lg text-[#667085] hover:bg-[#F2F4F8] dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePlan} className="p-6 space-y-4">
              {planError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-[13px]">
                  {planError}
                </div>
              )}

              <p className="text-[12.5px] text-[#5D6475] dark:text-[#A4B3CA]">
                Наприкінці місяця встановіть або оновіть цільовий план по кожній точці. Як тільки фактичні каси досягають плану, ставка кожного співробітника автоматично перераховується за його індивідуальним тарифом.
              </p>

              <label className="block">
                <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                  Календарний місяць (РРРР-ММ)
                </span>
                <input
                  data-testid="plan-input-month"
                  type="month"
                  required
                  value={planMonthInput}
                  onChange={(e) => setPlanMonthInput(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl text-[13.5px] bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                    «Центр» (грн)
                  </span>
                  <input
                    data-testid="plan-input-center"
                    type="number"
                    min={0}
                    step={1000}
                    required
                    value={planCenter}
                    onChange={(e) => setPlanCenter(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl text-[14px] font-semibold tabular-nums bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                  />
                  {planMonthInput === selectedMonthIso && (
                    <span className="text-[11px] tabular-nums text-[#667085] dark:text-[#93A3BC]">
                      Факт: {fmtMoney(payrollSummary.outletActuals.outletActualsUah['Точка «Центр»'])}
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                    «Таїрова» (грн)
                  </span>
                  <input
                    data-testid="plan-input-tairova"
                    type="number"
                    min={0}
                    step={1000}
                    required
                    value={planTairova}
                    onChange={(e) => setPlanTairova(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl text-[14px] font-semibold tabular-nums bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                  />
                  {planMonthInput === selectedMonthIso && (
                    <span className="text-[11px] tabular-nums text-[#667085] dark:text-[#93A3BC]">
                      Факт: {fmtMoney(payrollSummary.outletActuals.outletActualsUah['Точка «Таїрова»'])}
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                    «Привоз» (грн)
                  </span>
                  <input
                    data-testid="plan-input-privoz"
                    type="number"
                    min={0}
                    step={1000}
                    required
                    value={planPrivoz}
                    onChange={(e) => setPlanPrivoz(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl text-[14px] font-semibold tabular-nums bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                  />
                  {planMonthInput === selectedMonthIso && (
                    <span className="text-[11px] tabular-nums text-[#667085] dark:text-[#93A3BC]">
                      Факт: {fmtMoney(payrollSummary.outletActuals.outletActualsUah['Точка «Привоз»'])}
                    </span>
                  )}
                </label>
              </div>

              <div className="rounded-xl bg-[#F4F8FD] dark:bg-[#0B1527] border border-[#D4E4F7] dark:border-[#1FA4DC]/25 px-4 py-3 flex items-center justify-between text-[13px]">
                <span className="font-medium text-[#475467] dark:text-[#B5C3D8]">
                  Загальний план мережі (сума точок):
                </span>
                <span className="text-[16px] font-bold tabular-nums text-[#0071BE] dark:text-[#65C4F2]">
                  {fmtMoney(Number(planCenter || 0) + Number(planTairova || 0) + Number(planPrivoz || 0))}
                </span>
              </div>

              <label className="block">
                <span className="text-[12px] font-semibold text-[#475467] dark:text-[#B5C3D8]">
                  Примітка до плану
                </span>
                <input
                  type="text"
                  value={planNote}
                  onChange={(e) => setPlanNote(e.target.value)}
                  placeholder="Наприклад, святковий сезон або оновлення після інвентаризації"
                  className="mt-1 w-full px-3 py-2 rounded-xl text-[13.5px] bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                />
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-[13px] font-semibold text-[#475467] dark:text-[#B5C3D8] hover:bg-[#F2F4F8] dark:hover:bg-white/10"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  data-testid="save-plan-btn"
                  disabled={planSaving}
                  className="px-5 py-2 rounded-xl text-[13px] font-semibold bg-[#0071BE] hover:bg-[#005D9E] disabled:opacity-60 text-white shadow-xs"
                >
                  {planSaving ? 'Збереження...' : 'Зберегти та перерахувати ЗП'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: EMPLOYEE SHIFTS & 6-MONTH SALARY HISTORY DETAIL */}
      {inspectedEmployee && inspectedRow && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setInspectedEmployeeId(null)}
        >
          <div
            data-testid="employee-payroll-detail-modal"
            className="w-full max-w-[700px] max-h-[90vh] overflow-y-auto bg-white dark:bg-[#101A2C] border border-[#E4E7EE] dark:border-white/15 rounded-[22px] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#EEF0F5] dark:border-white/10 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-bold text-[#12141A] dark:text-white">
                  {inspectedEmployee.fullName} · {payrollSummary.monthLabel}
                </h2>
                <p className="text-[12.5px] text-[#667085] dark:text-[#9AA8BF]">
                  {inspectedEmployee.position} · {inspectedRow.outletLabel}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {(isOwner || inspectedEmployee.classId !== 'owner') && (
                  <button
                    type="button"
                    onClick={() => {
                      const emp = inspectedEmployee;
                      setInspectedEmployeeId(null);
                      openEditEmployeeModal(emp);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12.5px] font-semibold bg-[#0071BE]/10 text-[#005A99] dark:text-[#7CD0F7]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Змінити ставку
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setInspectedEmployeeId(null)}
                  className="p-1.5 rounded-lg text-[#667085] hover:bg-[#F2F4F8] dark:hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5">
              {/* Breakdown cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#E6ECF5] dark:border-white/10 p-3.5">
                  <p className="text-[11.5px] text-[#667085] dark:text-[#93A3BC]">
                    Застосована ставка
                  </p>
                  <p className="text-[18px] font-bold tabular-nums text-[#12141A] dark:text-white mt-0.5">
                    {fmtMoney(inspectedRow.appliedRateUah)}
                  </p>
                  <p className="text-[11px] text-[#667085] dark:text-[#93A3BC]">
                    {inspectedRow.planAchieved
                      ? `Перераховано (+${fmtMoney(inspectedRow.planRecalcDeltaUah)})`
                      : `Базова (при плані ${fmtMoney(inspectedRow.planBonusRateUah)})`}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#E6ECF5] dark:border-white/10 p-3.5">
                  <p className="text-[11.5px] text-[#667085] dark:text-[#93A3BC]">
                    {inspectedRow.shiftCommissionPct}% від кас ({inspectedRow.shiftsWorkedCount} змін)
                  </p>
                  <p className="text-[18px] font-bold tabular-nums text-[#0071BE] dark:text-[#65C4F2] mt-0.5">
                    +{fmtMoney(inspectedRow.commissionAmountUah)}
                  </p>
                  <p className="text-[11px] tabular-nums text-[#667085] dark:text-[#93A3BC]">
                    Каси: {fmtMoney(inspectedRow.workedShiftsCashUah)}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#0071BE]/10 dark:bg-[#1FA4DC]/15 border border-[#0071BE]/25 p-3.5">
                  <p className="text-[11.5px] text-[#005A99] dark:text-[#7CD0F7]">
                    Нараховано всього
                  </p>
                  <p className="text-[20px] font-bold tabular-nums text-[#12141A] dark:text-white mt-0.5">
                    {fmtMoney(inspectedRow.totalSalaryUah)}
                  </p>
                  <p className="text-[11px] tabular-nums text-[#5D6475] dark:text-[#A4B3CA]">
                    ~на руки {fmtMoney(inspectedRow.estimatedNetUah)}
                  </p>
                </div>
              </div>

              {/* 6-month mini history */}
              <div>
                <div className="flex items-center gap-1.5 mb-2.5">
                  <TrendingUp className="w-4 h-4 text-[#0071BE] dark:text-[#65C4F2]" />
                  <h3 className="text-[13.5px] font-semibold text-[#12141A] dark:text-white">
                    Історія нарахувань за 6 місяців
                  </h3>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                  {inspectedEmployeeHistory.map((pt) => (
                    <button
                      key={pt.monthIso}
                      type="button"
                      onClick={() => setSelectedMonthIso(pt.monthIso)}
                      className={`p-2.5 rounded-xl border text-left transition-colors ${
                        pt.monthIso === selectedMonthIso
                          ? 'bg-[#0071BE]/10 border-[#0071BE]/40'
                          : 'bg-[#F7F9FC] dark:bg-[#0B1424] border-[#E6ECF5] dark:border-white/10 hover:border-[#0071BE]/30'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] text-[#667085] dark:text-[#93A3BC]">
                        <span>{pt.shortLabel}</span>
                        {pt.planAchieved && (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        )}
                      </div>
                      <div className="text-[13px] font-bold tabular-nums text-[#12141A] dark:text-white mt-0.5">
                        {fmtMoney(pt.totalSalaryUah)}
                      </div>
                      <div className="text-[10.5px] tabular-nums text-[#667085] dark:text-[#93A3BC]">
                        {pt.shiftsWorkedCount} змін
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Shifts list + Quick Add Shift */}
              <div className="space-y-3">
                <h3 className="text-[13.5px] font-semibold text-[#12141A] dark:text-white">
                  Відпрацьовані зміни за {payrollSummary.monthLabel}
                </h3>

                <form
                  onSubmit={handleQuickAddShift}
                  className="flex flex-wrap items-end gap-2 p-3 rounded-xl bg-[#F7F9FC] dark:bg-[#0B1424] border border-[#E6ECF5] dark:border-white/10"
                >
                  <label className="block">
                    <span className="text-[11px] text-[#667085] dark:text-[#93A3BC]">Дата</span>
                    <input
                      type="date"
                      value={shiftDateInput}
                      onChange={(e) => setShiftDateInput(e.target.value)}
                      className="mt-0.5 block px-2.5 py-1.5 rounded-lg text-[12.5px] bg-white dark:bg-[#101D33] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-[#667085] dark:text-[#93A3BC]">
                      Каса зміни (грн)
                    </span>
                    <input
                      type="number"
                      min={1}
                      step={50}
                      value={shiftCashInput}
                      onChange={(e) => setShiftCashInput(e.target.value)}
                      className="mt-0.5 block w-[130px] px-2.5 py-1.5 rounded-lg text-[12.5px] tabular-nums bg-white dark:bg-[#101D33] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-[#667085] dark:text-[#93A3BC]">Чеків</span>
                    <input
                      type="number"
                      min={0}
                      value={shiftReceiptsInput}
                      onChange={(e) => setShiftReceiptsInput(e.target.value)}
                      className="mt-0.5 block w-[80px] px-2.5 py-1.5 rounded-lg text-[12.5px] tabular-nums bg-white dark:bg-[#101D33] border border-[#DCE2EC] dark:border-white/15 text-[#12141A] dark:text-white"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={shiftSaving}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold bg-[#0071BE] hover:bg-[#005D9E] text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Додати зміну
                  </button>
                </form>

                {inspectedEmployeeShifts.length === 0 ? (
                  <p className="text-[12.5px] text-[#667085] dark:text-[#9AA8BF] py-3">
                    За обраний місяць ще немає записаних змін у журналі (живі продажі ПРРО та нові зміни з’являться тут автоматично).
                  </p>
                ) : (
                  <div className="max-h-[210px] overflow-y-auto divide-y divide-[#EEF0F5] dark:divide-white/10 border border-[#EEF0F5] dark:border-white/10 rounded-xl">
                    {inspectedEmployeeShifts.map((sh) => (
                      <div
                        key={sh.id}
                        className="px-3.5 py-2.5 flex items-center justify-between text-[12.5px]"
                      >
                        <div>
                          <span className="font-semibold tabular-nums text-[#12141A] dark:text-white">
                            {sh.shiftDateIso}
                          </span>
                          <span className="text-[#8A94A6] mx-1.5">·</span>
                          <span className="text-[#5D6475] dark:text-[#A4B3CA]">
                            {sh.outlet} · {sh.receiptsCount} чек.
                          </span>
                        </div>
                        <div className="tabular-nums text-right">
                          <span className="font-semibold text-[#12141A] dark:text-white">
                            {fmtMoney(sh.cashRegisterTotalUah)}
                          </span>
                          <span className="ml-2 text-[#0071BE] dark:text-[#65C4F2] font-medium">
                            (+{fmtMoney(sh.cashRegisterTotalUah * (inspectedRow.shiftCommissionPct / 100))})
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
