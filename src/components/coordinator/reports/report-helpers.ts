import { Profile } from '@/types/database';
import {
  getQuotaPhaseInfo,
  isQuotaMonthClosedOrLastDay,
  type MonthlyQuotaCompanyBreakdown,
  type MonthlyQuotasSummary,
  type QuotaPhaseInfo,
} from '@/lib/quota-math';

export { getQuotaPhaseInfo, isQuotaMonthClosedOrLastDay };
export type { QuotaPhaseInfo };

export function formatDeliverableDate(dateStr: string): {
  label: string;
  relative: string;
  isPast: boolean;
  isToday: boolean;
} {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  target.setHours(0, 0, 0, 0);

  const diffTime = target.getTime() - today.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const monthNamesShort = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const label = `${dayNames[target.getDay()]} ${d} ${monthNamesShort[m - 1]}`;

  if (diffDays < 0) {
    return { label, relative: `Vencida (${Math.abs(diffDays)}d)`, isPast: true, isToday: false };
  } else if (diffDays === 0) {
    return { label, relative: 'Hoy', isPast: false, isToday: true };
  } else if (diffDays === 1) {
    return { label, relative: 'Mañana', isPast: false, isToday: false };
  } else {
    return { label, relative: `En ${diffDays} días`, isPast: false, isToday: false };
  }
}

export type QuotaBreakdownItem = MonthlyQuotaCompanyBreakdown;
export type GeneralStatsData = MonthlyQuotasSummary;

export interface CompanyStatsData {
  cuotaMin: number;
  puntualMin: number;
  totalMin: number;
  targetMin: number;
  deltaMin: number;
  workers: Array<{ employee: Profile; minutes: number; cuotaMin: number; puntualMin: number }>;
}

export interface EmployeeStatsData {
  totalMin: number;
  cuotaMin: number;
  puntualMin: number;
  companyBreakdown: Array<{ companyName: string; isCuota: boolean; minutes: number }>;
}
