import { Company, Profile } from '@/types/database';
import { formatMinutes } from '@/lib/utils';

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

export interface QuotaPhaseInfo {
  label: string;
  detail: string;
  badgeClass: string;
  textClass: string;
  icon: 'perfect' | 'pace' | 'alert' | 'over';
}

export function getQuotaPhaseInfo(
  percent: number,
  deltaMin: number,
  isEndOrClosedMonth: boolean
): QuotaPhaseInfo {
  const absFormatted = formatMinutes(Math.abs(deltaMin));

  if (deltaMin > 0) {
    return {
      label: 'PASADOS',
      detail: `+${absFormatted}`,
      badgeClass: 'bg-red-50 border-red-300 text-red-700',
      textClass: 'text-red-700',
      icon: 'over',
    };
  }

  if (deltaMin === 0) {
    return {
      label: 'Cuota cumplida',
      detail: '100% exacto',
      badgeClass: 'bg-orange-50 border-orange-300 text-orange-800',
      textClass: 'text-orange-700',
      icon: 'alert',
    };
  }

  if (isEndOrClosedMonth) {
    return {
      label: 'Perfecto',
      detail: `ahorro ${absFormatted}`,
      badgeClass: 'bg-emerald-50 border-emerald-300 text-emerald-800',
      textClass: 'text-emerald-700',
      icon: 'perfect',
    };
  }

  if (percent < 20) {
    return {
      label: 'En proceso',
      detail: `quedan ${absFormatted}`,
      badgeClass: 'bg-emerald-50 border-emerald-300 text-emerald-800',
      textClass: 'text-emerald-700',
      icon: 'perfect',
    };
  }

  if (percent < 40) {
    return {
      label: 'En ritmo',
      detail: `quedan ${absFormatted}`,
      badgeClass: 'bg-lime-50 border-lime-300 text-lime-800',
      textClass: 'text-lime-700',
      icon: 'pace',
    };
  }

  if (percent < 70) {
    return {
      label: 'Alerta',
      detail: `quedan ${absFormatted}`,
      badgeClass: 'bg-amber-50 border-amber-300 text-amber-800',
      textClass: 'text-amber-700',
      icon: 'alert',
    };
  }

  return {
    label: 'Al límite',
    detail: `quedan ${absFormatted}`,
    badgeClass: 'bg-red-50 border-red-300 text-red-700',
    textClass: 'text-red-700',
    icon: 'over',
  };
}

export interface QuotaBreakdownItem {
  company: Company;
  targetMin: number;
  cuotaMin: number;
  puntualMin: number;
  totalMin: number;
  deltaMin: number;
  percent: number;
}

export interface GeneralStatsData {
  totalMinutes: number;
  cuotaMinutes: number;
  puntualMinutes: number;
  faltanCount: number;
  sobranCount: number;
  exactoCount: number;
  quotasBreakdown: QuotaBreakdownItem[];
}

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
