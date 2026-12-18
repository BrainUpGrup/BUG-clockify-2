import type { Company, TimeEntry } from '@/types/database';
import { formatMinutes } from '@/lib/utils';

export type QuotaHealthStatus =
  | 'over'
  | 'exact'
  | 'limit'
  | 'alert'
  | 'on_pace'
  | 'in_progress'
  | 'perfect';

export interface QuotaPhaseInfo {
  status: QuotaHealthStatus;
  label: string;
  detail: string;
  badgeClass: string;
  textClass: string;
  barClass: string;
  icon: 'perfect' | 'pace' | 'alert' | 'over';
  pdfBg: readonly [number, number, number];
  pdfFg: readonly [number, number, number];
}

export interface CompanyQuotaEvaluation {
  targetMin: number;
  cuotaMin: number;
  puntualMin: number;
  totalMin: number;
  deltaMin: number;
  percent: number;
  onPace: boolean;
  status: QuotaHealthStatus;
  statusLabel: string;
  deltaLabel: string;
  phase: QuotaPhaseInfo;
}

/**
 * Determina si el mes consultado ya cerró o si hoy es el último día natural del mes.
 */
export function isQuotaMonthClosedOrLastDay(
  year: number,
  month: number,
  now = new Date()
): boolean {
  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth() + 1;
  if (year < nowYear || (year === nowYear && month < nowMonth)) return true;
  if (year > nowYear || (year === nowYear && month > nowMonth)) return false;
  const totalDays = new Date(year, month, 0).getDate();
  return now.getDate() >= totalDays;
}

/**
 * Fuente única de verdad de las 7 fases oficiales de cuota en toda la aplicación:
 * - PASADOS (+Xh Ym)
 * - Cuota cumplida (100% exacto)
 * - Perfecto (ahorro Xh Ym al cierre / último día)
 * - En proceso (<20%, quedan Xh Ym)
 * - En ritmo (20% a <40%, quedan Xh Ym)
 * - Alerta (40% a <70%, quedan Xh Ym)
 * - Al límite (70% a <100%, quedan Xh Ym)
 */
export function getQuotaPhaseInfo(
  percent: number,
  deltaMin: number,
  isEndOrClosedMonth: boolean
): QuotaPhaseInfo {
  const absFormatted = formatMinutes(Math.abs(deltaMin));

  if (deltaMin > 0) {
    return {
      status: 'over',
      label: 'PASADOS',
      detail: `+${absFormatted}`,
      badgeClass: 'bg-red-50 border-red-300 text-red-700',
      textClass: 'text-red-700',
      barClass: 'bg-red-600',
      icon: 'over',
      pdfBg: [254, 242, 242],
      pdfFg: [220, 38, 38],
    };
  }

  if (deltaMin === 0) {
    return {
      status: 'exact',
      label: 'Cuota cumplida',
      detail: '100% exacto',
      badgeClass: 'bg-orange-50 border-orange-300 text-orange-800',
      textClass: 'text-orange-700',
      barClass: 'bg-orange-500',
      icon: 'alert',
      pdfBg: [255, 247, 237],
      pdfFg: [234, 88, 12],
    };
  }

  if (isEndOrClosedMonth) {
    return {
      status: 'perfect',
      label: 'Perfecto',
      detail: `ahorro ${absFormatted}`,
      badgeClass: 'bg-emerald-50 border-emerald-300 text-emerald-800',
      textClass: 'text-emerald-700',
      barClass: 'bg-emerald-500',
      icon: 'perfect',
      pdfBg: [236, 253, 245],
      pdfFg: [5, 150, 105],
    };
  }

  if (percent < 20) {
    return {
      status: 'in_progress',
      label: 'En proceso',
      detail: `quedan ${absFormatted}`,
      badgeClass: 'bg-emerald-50 border-emerald-300 text-emerald-800',
      textClass: 'text-emerald-700',
      barClass: 'bg-emerald-500',
      icon: 'perfect',
      pdfBg: [236, 253, 245],
      pdfFg: [5, 150, 105],
    };
  }

  if (percent < 40) {
    return {
      status: 'on_pace',
      label: 'En ritmo',
      detail: `quedan ${absFormatted}`,
      badgeClass: 'bg-lime-50 border-lime-300 text-lime-800',
      textClass: 'text-lime-700',
      barClass: 'bg-lime-500',
      icon: 'pace',
      pdfBg: [247, 254, 231],
      pdfFg: [101, 163, 13],
    };
  }

  if (percent < 70) {
    return {
      status: 'alert',
      label: 'Alerta',
      detail: `quedan ${absFormatted}`,
      badgeClass: 'bg-amber-50 border-amber-300 text-amber-800',
      textClass: 'text-amber-700',
      barClass: 'bg-amber-500',
      icon: 'alert',
      pdfBg: [255, 251, 235],
      pdfFg: [217, 119, 6],
    };
  }

  return {
    status: 'limit',
    label: 'Al límite',
    detail: `quedan ${absFormatted}`,
    badgeClass: 'bg-red-50 border-red-300 text-red-700',
    textClass: 'text-red-700',
    barClass: 'bg-red-500',
    icon: 'over',
    pdfBg: [254, 242, 242],
    pdfFg: [220, 38, 38],
  };
}

/**
 * Calcula el porcentaje esperado del mes según los días laborables (lunes a viernes) transcurridos.
 */
export function calculateMonthWorkdayPace(
  year: number,
  month: number,
  upToDay: number
): number {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  let total = 0;
  let elapsed = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const wd = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
    if (wd === 0 || wd === 6) continue;
    total++;
    if (d <= upToDay) elapsed++;
  }

  return total > 0 ? (elapsed / total) * 100 : 100;
}

/**
 * Evalúa el consumo de cuota mensual de una empresa aplicando las 7 fases oficiales (DM-09).
 * Separa horas `cuota` (consumidas a cuota) de horas `puntual` (horas puntuales / extras).
 */
export function evaluateCompanyQuota(params: {
  monthlyHoursQuota?: number | null;
  cuotaMinutes: number;
  puntualMinutes?: number;
  expectedPercent?: number;
  isMonthInProgress: boolean;
  isEndOrClosedMonth?: boolean;
}): CompanyQuotaEvaluation {
  const quotaHours = Number(params.monthlyHoursQuota) || 0;
  const targetMin = Math.max(0, Math.round(quotaHours * 60));
  const cuotaMin = Math.max(0, Math.round(params.cuotaMinutes || 0));
  const puntualMin = Math.max(0, Math.round(params.puntualMinutes || 0));
  const totalMin = cuotaMin + puntualMin;
  const deltaMin = cuotaMin - targetMin;
  const percent = targetMin > 0 ? (cuotaMin / targetMin) * 100 : 0;
  const onPace =
    params.isMonthInProgress && percent >= (params.expectedPercent ?? 0) - 10;
  const isEndOrClosedMonth = params.isEndOrClosedMonth ?? !params.isMonthInProgress;
  const phase = getQuotaPhaseInfo(percent, deltaMin, isEndOrClosedMonth);

  return {
    targetMin,
    cuotaMin,
    puntualMin,
    totalMin,
    deltaMin,
    percent,
    onPace,
    status: phase.status,
    statusLabel: phase.label,
    deltaLabel: phase.detail,
    phase,
  };
}

export interface MonthlyQuotaCompanyBreakdown extends CompanyQuotaEvaluation {
  company: Company;
}

export interface MonthlyQuotasSummary {
  totalMinutes: number;
  cuotaMinutes: number;
  puntualMinutes: number;
  overCount: number;
  exactCount: number;
  perfectCount: number;
  inProgressCount: number;
  onPaceCount: number;
  alertCount: number;
  limitCount: number;
  quotasBreakdown: MonthlyQuotaCompanyBreakdown[];
}

/**
 * Calcula los totales globales y el desglose empresa a empresa para clientes de cuota en un mes dado.
 */
export function computeMonthlyQuotasSummary(params: {
  companies: Company[];
  monthEntries: Array<Pick<TimeEntry, 'company_id' | 'duration_minutes' | 'compute_type'>>;
  expectedPercent: number;
  isMonthInProgress: boolean;
  isEndOrClosedMonth?: boolean;
}): MonthlyQuotasSummary {
  let totalMinutes = 0;
  let cuotaMinutes = 0;
  let puntualMinutes = 0;

  const byCompany = new Map<string, { cuota: number; puntual: number }>();
  for (const e of params.monthEntries) {
    const mins = Number(e.duration_minutes) || 0;
    totalMinutes += mins;
    const prev = byCompany.get(e.company_id) || { cuota: 0, puntual: 0 };
    if (e.compute_type === 'cuota') {
      cuotaMinutes += mins;
      prev.cuota += mins;
    } else {
      puntualMinutes += mins;
      prev.puntual += mins;
    }
    byCompany.set(e.company_id, prev);
  }

  let overCount = 0;
  let exactCount = 0;
  let perfectCount = 0;
  let inProgressCount = 0;
  let onPaceCount = 0;
  let alertCount = 0;
  let limitCount = 0;

  const cuotaCompanies = params.companies.filter((c) => c.client_type === 'cuota');
  const quotasBreakdown: MonthlyQuotaCompanyBreakdown[] = cuotaCompanies.map((company) => {
    const sums = byCompany.get(company.id) || { cuota: 0, puntual: 0 };
    const evalRes = evaluateCompanyQuota({
      monthlyHoursQuota: company.monthly_hours_quota,
      cuotaMinutes: sums.cuota,
      puntualMinutes: sums.puntual,
      expectedPercent: params.expectedPercent,
      isMonthInProgress: params.isMonthInProgress,
      isEndOrClosedMonth: params.isEndOrClosedMonth,
    });

    switch (evalRes.status) {
      case 'over':
        overCount++;
        break;
      case 'exact':
        exactCount++;
        break;
      case 'perfect':
        perfectCount++;
        break;
      case 'in_progress':
        inProgressCount++;
        break;
      case 'on_pace':
        onPaceCount++;
        break;
      case 'alert':
        alertCount++;
        break;
      case 'limit':
        limitCount++;
        break;
    }

    return {
      company,
      ...evalRes,
    };
  });

  return {
    totalMinutes,
    cuotaMinutes,
    puntualMinutes,
    overCount,
    exactCount,
    perfectCount,
    inProgressCount,
    onPaceCount,
    alertCount,
    limitCount,
    quotasBreakdown,
  };
}
