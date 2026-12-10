import type { Company, TimeEntry } from '@/types/database';
import { formatMinutes } from '@/lib/utils';

export type QuotaHealthStatus = 'over' | 'exact' | 'limit' | 'behind' | 'on_pace';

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
 * Evalúa al minuto el consumo de cuota mensual de una empresa (DM-09).
 * Separa horas `cuota` (contra bolsa contratada) de horas `puntual` (extras fuera de bolsa).
 */
export function evaluateCompanyQuota(params: {
  monthlyHoursQuota?: number | null;
  cuotaMinutes: number;
  puntualMinutes?: number;
  expectedPercent: number;
  isMonthInProgress: boolean;
}): CompanyQuotaEvaluation {
  const quotaHours = Number(params.monthlyHoursQuota) || 0;
  const targetMin = Math.max(0, Math.round(quotaHours * 60));
  const cuotaMin = Math.max(0, Math.round(params.cuotaMinutes || 0));
  const puntualMin = Math.max(0, Math.round(params.puntualMinutes || 0));
  const totalMin = cuotaMin + puntualMin;
  const deltaMin = cuotaMin - targetMin;
  const percent = targetMin > 0 ? (cuotaMin / targetMin) * 100 : 0;
  const onPace = params.isMonthInProgress && percent >= params.expectedPercent - 10;
  const absDelta = formatMinutes(Math.abs(deltaMin));

  let status: QuotaHealthStatus;
  let statusLabel: string;
  let deltaLabel: string;

  if (deltaMin > 0) {
    status = 'over';
    statusLabel = 'PASADOS DE CUOTA';
    deltaLabel = `+${absDelta}`;
  } else if (deltaMin === 0) {
    status = 'exact';
    statusLabel = 'CUOTA CUMPLIDA';
    deltaLabel = '0m';
  } else if (!onPace) {
    status = 'behind';
    statusLabel = params.isMonthInProgress ? 'RETRASADA EN RITMO' : 'CUOTA INCOMPLETA';
    deltaLabel = `faltan ${absDelta}`;
  } else if (percent >= 85) {
    status = 'limit';
    statusLabel = 'AL LÍMITE (>=85%)';
    deltaLabel = `quedan ${absDelta}`;
  } else {
    status = 'on_pace';
    statusLabel = 'EN RITMO';
    deltaLabel = `quedan ${absDelta}`;
  }

  return {
    targetMin,
    cuotaMin,
    puntualMin,
    totalMin,
    deltaMin,
    percent,
    onPace,
    status,
    statusLabel,
    deltaLabel,
  };
}

export interface MonthlyQuotaCompanyBreakdown extends CompanyQuotaEvaluation {
  company: Company;
}

export interface MonthlyQuotasSummary {
  totalMinutes: number;
  cuotaMinutes: number;
  puntualMinutes: number;
  faltanCount: number;
  sobranCount: number;
  exactoCount: number;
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

  let faltanCount = 0;
  let sobranCount = 0;
  let exactoCount = 0;

  const cuotaCompanies = params.companies.filter((c) => c.client_type === 'cuota');
  const quotasBreakdown: MonthlyQuotaCompanyBreakdown[] = cuotaCompanies.map((company) => {
    const sums = byCompany.get(company.id) || { cuota: 0, puntual: 0 };
    const evalRes = evaluateCompanyQuota({
      monthlyHoursQuota: company.monthly_hours_quota,
      cuotaMinutes: sums.cuota,
      puntualMinutes: sums.puntual,
      expectedPercent: params.expectedPercent,
      isMonthInProgress: params.isMonthInProgress,
    });

    if (evalRes.deltaMin < 0 && !evalRes.onPace) faltanCount++;
    else if (evalRes.deltaMin > 0) sobranCount++;
    else if (evalRes.deltaMin === 0) exactoCount++;

    return {
      company,
      ...evalRes,
    };
  });

  return {
    totalMinutes,
    cuotaMinutes,
    puntualMinutes,
    faltanCount,
    sobranCount,
    exactoCount,
    quotasBreakdown,
  };
}
