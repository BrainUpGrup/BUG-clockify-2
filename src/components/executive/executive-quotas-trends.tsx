'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flag,
  Gauge,
  Send,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { CompanyLogo } from '@/components/ui/company-logo';
import { AppSelect } from '@/components/ui/app-select';
import { AppSlideTabs } from '@/components/ui/app-slide-tabs';
import { getQuotaPhaseInfo } from '@/lib/quota-math';
import { formatMinutes } from '@/lib/utils';
import type {
  ExecutiveChartGranularity,
  ExecutiveDailyPoint,
  ExecutiveMonthlyPoint,
  ExecutiveQuotaItem,
  ExecutiveTrendSummary,
  ExecutiveWeeklyPoint,
} from '@/types/executive';

interface QuotaDonutProps {
  isEndOrClosedMonth: boolean;
  overCount: number;
  limitCount: number;
  alertCount: number;
  exactCount: number;
  onPaceCount: number;
  inProgressCount: number;
  perfectCount: number;
}

/** Gráfico anillo SVG limpio con las 7 fases oficiales de Coordinación */
export function QuotaHealthDonut({
  isEndOrClosedMonth,
  overCount,
  limitCount,
  alertCount,
  exactCount,
  onPaceCount,
  inProgressCount,
  perfectCount,
}: QuotaDonutProps) {
  const segments = isEndOrClosedMonth
    ? [
        { key: 'perfect', count: perfectCount, color: '#10B981', label: 'Perfecto' },
        { key: 'exact', count: exactCount, color: '#EA580C', label: 'Cuota cumplida' },
        { key: 'over', count: overCount, color: '#DC2626', label: 'PASADOS' },
      ]
    : [
        { key: 'in_progress', count: inProgressCount, color: '#10B981', label: 'En proceso' },
        { key: 'on_pace', count: onPaceCount, color: '#84CC16', label: 'En ritmo' },
        { key: 'alert', count: alertCount, color: '#F59E0B', label: 'Alerta' },
        { key: 'limit', count: limitCount, color: '#EF4444', label: 'Al límite' },
        { key: 'exact', count: exactCount, color: '#EA580C', label: 'Cuota cumplida' },
        { key: 'over', count: overCount, color: '#991B1B', label: 'PASADOS' },
      ];

  const total = segments.reduce((sum, s) => sum + s.count, 0);
  const r = 46;
  const circumference = 2 * Math.PI * r;

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            stroke="#EAE4F5"
            strokeWidth="14"
          />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.count <= 0) return null;
              const dash = (seg.count / total) * circumference;
              const offset = cumulativeOffset;
              cumulativeOffset += dash;
              return (
                <circle
                  key={seg.key}
                  cx="60"
                  cy="60"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="14"
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-black text-[#191654] tabular-nums leading-none">
            {total}
          </span>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A] mt-1">
            Cuotas
          </span>
        </div>
      </div>

      <div
        className={`flex-1 w-full grid gap-2 ${
          isEndOrClosedMonth ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'
        }`}
      >
        {segments.map((seg) => (
          <div
            key={seg.key}
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F8F6FC] border border-[#EAE4F5]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-3 w-3 rounded-full shrink-0"
                style={{ backgroundColor: seg.color }}
              />
              <span className="text-xs font-bold text-[#292929] truncate">{seg.label}</span>
            </div>
            <span className="text-sm font-black text-[#191654] tabular-nums shrink-0">
              {seg.count}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const FULL_WEEKDAY_MAP: Record<string, string> = {
  L: 'Lun',
  M: 'Mar',
  X: 'Mié',
  J: 'Jue',
  V: 'Vie',
  S: 'Sáb',
  D: 'Dom',
};

const SHORT_MONTH_NAMES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

function computeNiceScaleHours(maxMinutes: number): number {
  const rawHours = maxMinutes / 60;
  if (rawHours <= 4) return 4;
  if (rawHours <= 10) return Math.ceil(rawHours / 2) * 2;
  if (rawHours <= 24) return Math.ceil(rawHours / 4) * 4;
  if (rawHours <= 100) return Math.ceil(rawHours / 10) * 10;
  if (rawHours <= 250) return Math.ceil(rawHours / 25) * 25;
  return Math.ceil(rawHours / 50) * 50;
}

interface ChartBarBucket {
  key: string;
  label: string;
  subLabel?: string;
  inspectorTitle: string;
  badgeText?: string;
  secondaryBadge?: string;
  cuotaMinutes: number;
  puntualMinutes: number;
  totalMinutes: number;
  previousMinutes: number | null;
  isHighlighted: boolean;
  isMutedBg: boolean;
  isFuture: boolean;
  isKeyTick: boolean;
  showCompactOnSm: boolean;
}

/** Gráfico comparativo con selector Día / Semana / Mes, barras apiladas (Cuota + Puntual) y comparativa mes anterior */
export function WeeklyComparisonChart({
  trends,
  granularity = 'day',
  fillHeight = false,
}: {
  trends: ExecutiveTrendSummary;
  granularity?: ExecutiveChartGranularity;
  fillHeight?: boolean;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const dailySeries: ExecutiveDailyPoint[] = useMemo(
    () => (Array.isArray(trends.dailySeries) ? trends.dailySeries : []),
    [trends.dailySeries]
  );
  const weeklySeries: ExecutiveWeeklyPoint[] = useMemo(
    () => (Array.isArray(trends.weeklySeries) ? trends.weeklySeries : []),
    [trends.weeklySeries]
  );
  const monthlySeries: ExecutiveMonthlyPoint[] = useMemo(
    () => (Array.isArray(trends.monthlySeries) ? trends.monthlySeries : []),
    [trends.monthlySeries]
  );

  const yearStr = trends.monthKey.slice(0, 4) || '2026';
  const monthIndex = Math.max(0, Math.min(11, (Number(trends.monthKey.slice(5, 7)) || 1) - 1));
  const shortMonthName = SHORT_MONTH_NAMES[monthIndex] || trends.monthKey;

  const {
    buckets,
    hasPrevSeries,
    chartHeading,
    avgLegendLabel,
    unitPerPeriod,
    activeSingular,
    activePlural,
    yearTotalMinutes,
  } = useMemo(() => {
    if (granularity === 'week') {
      const items: ChartBarBucket[] = weeklySeries.map((wk) => ({
        key: `w-${wk.weekNumber}`,
        label: wk.weekLabel,
        subLabel: wk.rangeLabel,
        inspectorTitle: `${wk.weekLabel} (${wk.rangeLabel})`,
        badgeText: wk.isCurrentWeek ? 'Actual' : undefined,
        cuotaMinutes: wk.cuotaMinutes ?? wk.currentMinutes,
        puntualMinutes: wk.puntualMinutes ?? 0,
        totalMinutes: wk.currentMinutes,
        previousMinutes: wk.previousMinutes,
        isHighlighted: wk.isCurrentWeek,
        isMutedBg: false,
        isFuture: wk.isFuture,
        isKeyTick: true,
        showCompactOnSm: true,
      }));
      return {
        buckets: items,
        hasPrevSeries: true,
        chartHeading: `Horas trabajadas por semana (${trends.monthKey} vs ${trends.prevMonthKey})`,
        avgLegendLabel: 'Media semanal',
        unitPerPeriod: '/ sem',
        activeSingular: 'semana activa',
        activePlural: 'semanas activas',
        yearTotalMinutes: null as number | null,
      };
    }

    if (granularity === 'month') {
      const items: ChartBarBucket[] = monthlySeries.map((m) => ({
        key: `m-${m.monthKey}`,
        label: m.shortLabel,
        inspectorTitle: `${m.shortLabel} ${yearStr}`,
        badgeText: m.isSelected ? 'Seleccionado' : m.isCurrentMonth ? 'Mes actual' : undefined,
        cuotaMinutes: m.cuotaMinutes,
        puntualMinutes: m.puntualMinutes,
        totalMinutes: m.totalMinutes,
        previousMinutes: null,
        isHighlighted: m.isSelected,
        isMutedBg: false,
        isFuture: m.isFuture,
        isKeyTick: true,
        showCompactOnSm: true,
      }));
      const totalYear = items.reduce((sum, m) => sum + m.totalMinutes, 0);
      return {
        buckets: items,
        hasPrevSeries: false,
        chartHeading: `Horas trabajadas por mes (Año ${yearStr} · 12 meses)`,
        avgLegendLabel: 'Media mensual',
        unitPerPeriod: '/ mes',
        activeSingular: 'mes activo',
        activePlural: 'meses activos',
        yearTotalMinutes: totalYear,
      };
    }

    const totalDays = dailySeries.length || 30;
    const items: ChartBarBucket[] = dailySeries.map((d) => ({
      key: `d-${d.dateIso}`,
      label: String(d.day),
      inspectorTitle: `${FULL_WEEKDAY_MAP[d.weekdayLabel] || d.weekdayLabel} ${d.day} ${shortMonthName}`,
      badgeText: d.isToday ? 'Hoy' : undefined,
      secondaryBadge: d.isWeekend ? 'Fin de semana' : undefined,
      cuotaMinutes: d.cuotaMinutes,
      puntualMinutes: d.puntualMinutes,
      totalMinutes: d.totalMinutes,
      previousMinutes: d.previousMinutes,
      isHighlighted: d.isToday,
      isMutedBg: d.isWeekend,
      isFuture: d.isFuture,
      isKeyTick: d.day === 1 || d.day % 5 === 0 || d.day === totalDays || d.isToday,
      showCompactOnSm: d.day % 2 === 1 || d.day === totalDays || d.isToday,
    }));

    return {
      buckets: items,
      hasPrevSeries: true,
      chartHeading: `Horas trabajadas por día (${trends.monthKey} vs ${trends.prevMonthKey} · ${totalDays} días)`,
      avgLegendLabel: 'Media diaria',
      unitPerPeriod: '/ día',
      activeSingular: 'día trabajado',
      activePlural: 'días trabajados',
      yearTotalMinutes: null as number | null,
    };
  }, [granularity, dailySeries, weeklySeries, monthlySeries, trends.monthKey, trends.prevMonthKey, shortMonthName, yearStr]);

  const {
    maxScaleMinutes,
    ceilMaxHours,
    workedCount,
    avgWorkedMinutes,
    peakBucket,
  } = useMemo(() => {
    let maxScaleMin = 0;
    let peakMin = 0;
    let worked = 0;
    let totalMin = 0;
    let best: ChartBarBucket | null = null;

    for (const b of buckets) {
      if (b.previousMinutes !== null && b.previousMinutes > maxScaleMin) {
        maxScaleMin = b.previousMinutes;
      }
      if (b.totalMinutes > 0) {
        worked += 1;
        totalMin += b.totalMinutes;
        if (b.totalMinutes > maxScaleMin) {
          maxScaleMin = b.totalMinutes;
        }
        if (b.totalMinutes > peakMin) {
          peakMin = b.totalMinutes;
          best = b;
        }
      }
    }

    const niceHours = computeNiceScaleHours(Math.max(60, maxScaleMin));
    return {
      maxScaleMinutes: niceHours * 60,
      ceilMaxHours: niceHours,
      workedCount: worked,
      avgWorkedMinutes: worked > 0 ? Math.round(totalMin / worked) : 0,
      peakBucket: best,
    };
  }, [buckets]);

  const activeBucket = useMemo(
    () => (hoveredKey !== null ? buckets.find((b) => b.key === hoveredKey) || null : null),
    [buckets, hoveredKey]
  );

  const avgLinePercent =
    avgWorkedMinutes > 0
      ? Math.min(96, Math.max(4, Math.round((avgWorkedMinutes / maxScaleMinutes) * 100)))
      : 0;

  const cuotaRatio =
    trends.currentTotalMinutes > 0
      ? Math.round((trends.currentCuotaMinutes / trends.currentTotalMinutes) * 100)
      : 0;
  const puntualRatio = trends.currentTotalMinutes > 0 ? 100 - cuotaRatio : 0;
  const colCount = Math.max(1, buckets.length);

  const isWeekView = granularity === 'week';
  const isMonthView = granularity === 'month';
  const gridGapClass = isWeekView
    ? 'gap-3 sm:gap-5'
    : isMonthView
    ? 'gap-1.5 sm:gap-3'
    : 'gap-[2px] sm:gap-1';
  const prevBarMaxWidth = isWeekView ? 'max-w-[24px]' : 'max-w-[8px]';
  const curBarMaxWidth = isWeekView
    ? 'max-w-[26px]'
    : isMonthView
    ? 'max-w-[28px]'
    : 'max-w-[9px]';

  return (
    <div className={fillHeight ? 'flex-1 flex flex-col gap-4' : 'space-y-5'}>
      {/* KPIs comparativos */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 shrink-0">
        <div className="rounded-2xl bg-[#F8F6FC] border border-[#D8CFF0] p-4">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#4A4A4A]">
            Total {trends.monthKey}
          </span>
          <div className="flex items-baseline gap-2.5 mt-1">
            <span className="text-2xl font-black text-[#191654] tabular-nums">
              {formatMinutes(trends.currentTotalMinutes)}
            </span>
            {trends.deltaPercent !== null && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-extrabold tabular-nums ${
                  trends.deltaPercent >= 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {trends.deltaPercent >= 0 ? (
                  <TrendingUp className="h-3.5 w-3.5" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5" />
                )}
                {trends.deltaPercent >= 0 ? `+${trends.deltaPercent}%` : `${trends.deltaPercent}%`}
              </span>
            )}
          </div>
          <p className="text-xs text-[#4A4A4A] mt-1 tabular-nums">
            Mes anterior ({trends.prevMonthKey}): <strong>{formatMinutes(trends.prevTotalMinutes)}</strong>
          </p>
        </div>

        <div className="rounded-2xl bg-[#F8F6FC] border border-[#D8CFF0] p-4">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#4A4A4A]">
            Consumidas a Cuota
          </span>
          <div className="text-2xl font-black text-[#8E0E75] tabular-nums mt-1">
            {formatMinutes(trends.currentCuotaMinutes)}
          </div>
          <p className="text-xs text-[#4A4A4A] mt-1 tabular-nums">
            {cuotaRatio}% del total · Ant: {formatMinutes(trends.prevCuotaMinutes)}
          </p>
        </div>

        <div className="rounded-2xl bg-[#F8F6FC] border border-[#D8CFF0] p-4">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#4A4A4A]">
            Horas Puntuales / Extras
          </span>
          <div className="text-2xl font-black text-amber-700 tabular-nums mt-1">
            {formatMinutes(trends.currentPuntualMinutes)}
          </div>
          <p className="text-xs text-[#4A4A4A] mt-1 tabular-nums">
            {puntualRatio}% del total · Ant: {formatMinutes(trends.prevPuntualMinutes)}
          </p>
        </div>
      </div>

      {/* Gráfica adaptable Día / Semana / Mes */}
      <div
        className={`rounded-2xl bg-white border border-[#EAE4F5] p-4 sm:p-5 flex flex-col gap-3 ${
          fillHeight ? 'flex-1' : ''
        }`.trim()}
      >
        {/* Cabecera + Leyenda */}
        <div className="flex items-center justify-between flex-wrap gap-2 shrink-0">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#191654]">
            {chartHeading}
          </span>
          <div className="flex items-center gap-3 text-xs font-bold flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-[#8E0E75]">
              <span className="h-2.5 w-2.5 rounded-xs bg-gradient-to-t from-[#191654] to-[#8E0E75]" />
              A cuota
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-700">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
              Puntual / Extra
            </span>
            {hasPrevSeries && (
              <span className="inline-flex items-center gap-1.5 text-[#4A4A4A]">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#D8CFF0] border border-[#C3B3EA]" />
                Mes ant. ({trends.prevMonthKey})
              </span>
            )}
            {avgWorkedMinutes > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[#4A4A4A]">
                <span className="w-3.5 border-t-2 border-dashed border-[#8E0E75]/60" />
                {avgLegendLabel}
              </span>
            )}
          </div>
        </div>

        {/* Franja interactiva in-app (DM-02): muestra media/pico o desglose exacto al pasar por cualquier barra */}
        <div className="min-h-[34px] rounded-xl bg-[#F8F6FC] border border-[#EAE4F5] px-3 py-1.5 flex items-center justify-between flex-wrap gap-2 text-xs shrink-0">
          {activeBucket ? (
            <>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-extrabold text-[#191654] tabular-nums">
                  {activeBucket.inspectorTitle}
                </span>
                {activeBucket.badgeText && (
                  <span className="px-1.5 py-0.5 rounded-md bg-[#8E0E75] text-white text-[10px] font-extrabold uppercase tracking-wider">
                    {activeBucket.badgeText}
                  </span>
                )}
                {activeBucket.secondaryBadge && (
                  <span className="px-1.5 py-0.5 rounded-md bg-slate-200/80 text-slate-600 text-[10px] font-bold uppercase tracking-wider">
                    {activeBucket.secondaryBadge}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 flex-wrap tabular-nums">
                <span className="font-black text-[#191654]">
                  Total: {formatMinutes(activeBucket.totalMinutes)}
                </span>
                <span className="font-bold text-[#8E0E75]">
                  Cuota: {formatMinutes(activeBucket.cuotaMinutes)}
                </span>
                <span className="font-bold text-amber-700">
                  Puntual: {formatMinutes(activeBucket.puntualMinutes)}
                </span>
                {activeBucket.previousMinutes !== null && (
                  <span className="text-[#4A4A4A] font-semibold">
                    Mes ant. ({trends.prevMonthKey}):{' '}
                    <strong>{formatMinutes(activeBucket.previousMinutes)}</strong>
                  </span>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3 flex-wrap tabular-nums">
                <span className="font-bold text-[#191654]">
                  Media:{' '}
                  <strong className="text-[#8E0E75]">
                    {workedCount > 0 ? `${formatMinutes(avgWorkedMinutes)} ${unitPerPeriod}` : '0m'}
                  </strong>
                </span>
                <span className="text-[#4A4A4A] font-medium">
                  ({workedCount} {workedCount === 1 ? activeSingular : activePlural})
                </span>
                {yearTotalMinutes !== null && (
                  <span className="text-[#4A4A4A] font-semibold">
                    Total {yearStr}: <strong className="text-[#191654]">{formatMinutes(yearTotalMinutes)}</strong>
                  </span>
                )}
              </div>
              {peakBucket ? (
                <span className="font-bold text-[#4A4A4A] tabular-nums">
                  Pico:{' '}
                  <strong className="text-[#191654]">
                    {granularity === 'day' ? `Día ${peakBucket.label}` : peakBucket.label}
                  </strong>{' '}
                  (<strong className="text-[#8E0E75]">{formatMinutes(peakBucket.totalMinutes)}</strong>)
                </span>
              ) : (
                <span className="text-[#4A4A4A] font-medium">
                  Pasa el cursor sobre cualquier barra para ver el desglose.
                </span>
              )}
            </>
          )}
        </div>

        {/* Lienzo del gráfico con eje Y, líneas de guía, media y columnas dinámicas */}
        <div
          className={`flex gap-2.5 ${fillHeight ? 'flex-1 min-h-[190px]' : 'h-48'} w-full pt-1`}
          onMouseLeave={() => setHoveredKey(null)}
        >
          {/* Eje Y (horas) */}
          <div
            className={`flex flex-col justify-between ${
              isWeekView ? 'pb-9' : 'pb-6'
            } text-[11px] font-mono font-bold text-slate-400 tabular-nums text-right w-9 shrink-0 select-none`}
          >
            <span>{ceilMaxHours}h</span>
            <span>{ceilMaxHours / 2}h</span>
            <span>0h</span>
          </div>

          {/* Área de columnas */}
          <div className="relative flex-1 flex flex-col min-w-0">
            {/* Zona de barras */}
            <div className="relative flex-1 min-h-0">
              {/* Líneas horizontales de guía */}
              <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                <div className="border-t border-[#EAE4F5] w-full" />
                <div className="border-t border-[#EAE4F5] w-full" />
                <div className="border-t border-[#D8CFF0] w-full" />
              </div>

              {/* Línea punteada de media */}
              {avgWorkedMinutes > 0 && (
                <div
                  className="pointer-events-none absolute left-0 right-0 z-10 border-t-[1.5px] border-dashed border-[#8E0E75]/45"
                  style={{ bottom: `${avgLinePercent}%` }}
                />
              )}

              {/* Columnas */}
              <div
                className={`relative z-20 h-full grid items-end ${gridGapClass}`}
                style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
              >
                {buckets.map((b) => {
                  const isHovered = hoveredKey === b.key;
                  const totalPct =
                    b.totalMinutes > 0
                      ? Math.max(4, Math.min(100, (b.totalMinutes / maxScaleMinutes) * 100))
                      : 0;
                  const prevPct =
                    b.previousMinutes !== null && b.previousMinutes > 0
                      ? Math.max(4, Math.min(100, (b.previousMinutes / maxScaleMinutes) * 100))
                      : 0;
                  const cuotaShare =
                    b.totalMinutes > 0 ? Math.round((b.cuotaMinutes / b.totalMinutes) * 100) : 0;
                  const puntualShare = b.totalMinutes > 0 ? 100 - cuotaShare : 0;
                  const hasAnyBar =
                    b.totalMinutes > 0 || (b.previousMinutes !== null && b.previousMinutes > 0);

                  return (
                    <button
                      key={b.key}
                      type="button"
                      onMouseEnter={() => setHoveredKey(b.key)}
                      onFocus={() => setHoveredKey(b.key)}
                      onClick={() => setHoveredKey(isHovered ? null : b.key)}
                      aria-label={`${b.inspectorTitle}: ${formatMinutes(b.totalMinutes)}`}
                      className={`group relative h-full flex flex-col justify-end items-center px-[1px] rounded-t-md transition-colors cursor-pointer focus:outline-hidden ${
                        isHovered
                          ? 'bg-[#8E0E75]/10'
                          : b.isMutedBg
                          ? 'bg-[#F8F6FC]/90'
                          : 'hover:bg-[#F8F6FC]'
                      }`}
                    >
                      {hasAnyBar ? (
                        hasPrevSeries ? (
                          <div
                            className={`w-full h-full flex items-end justify-center ${
                              isWeekView ? 'gap-1 sm:gap-1.5' : 'gap-[1px] sm:gap-[2px]'
                            }`}
                          >
                            {/* Barra izquierda: periodo equivalente del mes anterior */}
                            <div className={`flex-1 ${prevBarMaxWidth} h-full flex items-end`}>
                              {b.previousMinutes !== null && b.previousMinutes > 0 && (
                                <div
                                  className={`w-full ${
                                    isWeekView ? 'rounded-t-md' : 'rounded-t-xs sm:rounded-t-sm'
                                  } transition-all duration-150 ${
                                    isHovered
                                      ? 'bg-[#BFAEE8] ring-1 ring-[#8E0E75]/35'
                                      : 'bg-[#D8CFF0] group-hover:bg-[#C6B6EC]'
                                  }`}
                                  style={{ height: `${prevPct}%` }}
                                />
                              )}
                            </div>

                            {/* Barra derecha: periodo actual (apilado A cuota + Puntual/Extra) */}
                            <div className={`flex-1 ${curBarMaxWidth} h-full flex items-end`}>
                              {b.totalMinutes > 0 && (
                                <div
                                  className={`w-full ${
                                    isWeekView ? 'rounded-t-md' : 'rounded-t-xs sm:rounded-t-sm'
                                  } overflow-hidden flex flex-col-reverse transition-all duration-150 ${
                                    isHovered
                                      ? 'ring-2 ring-[#8E0E75]/50 brightness-110'
                                      : b.isHighlighted
                                      ? 'ring-1 ring-[#8E0E75]/60'
                                      : ''
                                  }`}
                                  style={{ height: `${totalPct}%` }}
                                >
                                  {b.cuotaMinutes > 0 && (
                                    <div
                                      className="w-full bg-gradient-to-t from-[#191654] to-[#8E0E75]"
                                      style={{ height: `${cuotaShare}%` }}
                                    />
                                  )}
                                  {b.puntualMinutes > 0 && (
                                    <div
                                      className="w-full bg-amber-500"
                                      style={{ height: `${puntualShare}%` }}
                                    />
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (
                          /* Vista Mensual (Ene..Dic): barra apilada centrada por mes */
                          <div
                            className={`w-full ${curBarMaxWidth} rounded-t-md overflow-hidden flex flex-col-reverse transition-all duration-150 ${
                              isHovered
                                ? 'ring-2 ring-[#8E0E75]/50 brightness-110'
                                : b.isHighlighted
                                ? 'ring-2 ring-[#8E0E75]/60'
                                : ''
                            }`}
                            style={{ height: `${totalPct}%` }}
                          >
                            {b.cuotaMinutes > 0 && (
                              <div
                                className="w-full bg-gradient-to-t from-[#191654] to-[#8E0E75]"
                                style={{ height: `${cuotaShare}%` }}
                              />
                            )}
                            {b.puntualMinutes > 0 && (
                              <div
                                className="w-full bg-amber-500"
                                style={{ height: `${puntualShare}%` }}
                              />
                            )}
                          </div>
                        )
                      ) : (
                        <div
                          className={`w-full max-w-[14px] h-[2px] rounded-full ${
                            b.isFuture
                              ? 'bg-slate-200/70'
                              : b.isMutedBg
                              ? 'bg-transparent'
                              : 'bg-[#D8CFF0]/70'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Eje X */}
            <div
              className={`grid ${gridGapClass} pt-1.5 ${
                isWeekView ? 'h-9' : 'h-6'
              } shrink-0 select-none`}
              style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
            >
              {buckets.map((b) => {
                const isHovered = hoveredKey === b.key;

                return (
                  <div
                    key={b.key}
                    className="flex flex-col items-center justify-center text-[10px] font-mono tabular-nums leading-tight"
                  >
                    {b.isHighlighted ? (
                      <span className="px-1.5 py-0.5 rounded bg-[#8E0E75] text-white font-black text-[9px]">
                        {b.label}
                      </span>
                    ) : isHovered ? (
                      <span className="font-black text-[#8E0E75]">{b.label}</span>
                    ) : (
                      <span
                        className={`${
                          b.isKeyTick
                            ? 'inline'
                            : b.showCompactOnSm
                            ? 'hidden sm:inline'
                            : 'hidden 2xl:inline'
                        } ${
                          b.isFuture
                            ? 'text-slate-300 font-medium'
                            : b.isMutedBg
                            ? 'text-slate-400 font-medium'
                            : 'text-[#4A4A4A] font-bold'
                        }`}
                      >
                        {b.label}
                      </span>
                    )}
                    {b.subLabel && (
                      <span className="text-[9px] text-slate-400 font-semibold truncate max-w-full mt-0.5">
                        {b.subLabel}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ExecutiveQuotasTrendsProps {
  quotaTrafficLight: {
    isEndOrClosedMonth: boolean;
    expectedPacePercent: number;
    overCount: number;
    limitCount: number;
    alertCount: number;
    exactCount: number;
    onPaceCount: number;
    inProgressCount: number;
    perfectCount: number;
    items: ExecutiveQuotaItem[];
  };
  trends: ExecutiveTrendSummary;
  onOpenWatchlistModal: (company: {
    companyId: string;
    name: string;
    isWatchlisted: boolean;
    note: string | null;
    priority: 'normal' | 'alta' | null;
  }) => void;
  onAlertCompany: (opts: {
    companyId?: string | null;
    companyName?: string | null;
    title?: string;
    message?: string;
  }) => void;
}

export function ExecutiveQuotasTrends({
  quotaTrafficLight,
  trends,
  onOpenWatchlistModal,
  onAlertCompany,
}: ExecutiveQuotasTrendsProps) {
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'over' | 'limit' | 'alert' | 'exact' | 'healthy'
  >('all');
  const [topSegment, setTopSegment] = useState<'all' | 'cuota' | 'puntual'>('all');
  const [chartGranularity, setChartGranularity] = useState<ExecutiveChartGranularity>('day');

  const filteredItems = useMemo(() => {
    return quotaTrafficLight.items.filter((item) => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'healthy') {
        return (
          item.status === 'perfect' ||
          item.status === 'in_progress' ||
          item.status === 'on_pace'
        );
      }
      return item.status === statusFilter;
    });
  }, [quotaTrafficLight.items, statusFilter]);

  const allTopClients = useMemo(
    () => (Array.isArray(trends.topClients) ? trends.topClients : []),
    [trends.topClients]
  );

  const cuotaClientsCount = useMemo(
    () => allTopClients.filter((c) => c.clientType === 'cuota').length,
    [allTopClients]
  );
  const puntualClientsCount = useMemo(
    () => allTopClients.filter((c) => c.clientType === 'puntual').length,
    [allTopClients]
  );

  const segmentClients = useMemo(() => {
    if (topSegment === 'cuota') {
      return allTopClients.filter((c) => c.clientType === 'cuota');
    }
    if (topSegment === 'puntual') {
      return allTopClients.filter((c) => c.clientType === 'puntual');
    }
    return allTopClients;
  }, [allTopClients, topSegment]);

  const visibleTopClients = useMemo(() => segmentClients.slice(0, 10), [segmentClients]);
  const maxTopMinutes = Math.max(1, ...visibleTopClients.map((c) => c.totalMinutes));
  const segmentTotalMinutes = useMemo(
    () => segmentClients.reduce((sum, c) => sum + c.totalMinutes, 0),
    [segmentClients]
  );

  const healthyTotal =
    quotaTrafficLight.perfectCount +
    quotaTrafficLight.inProgressCount +
    quotaTrafficLight.onPaceCount;

  return (
    <div className="space-y-6">
      {/* Bloque superior: Tendencia Ejecutiva + Ranking Clientes con Más Horas */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section className="xl:col-span-7 bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EAE4F5]">
            <div className="flex items-center gap-3.5">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#191654] to-[#8E0E75] text-white flex items-center justify-center shrink-0">
                <TrendingUp className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-[#292929]">
                  TENDENCIA <span className="text-[#8E0E75]">EJECUTIVA</span>
                </h2>
                <p className="text-xs sm:text-sm text-[#4A4A4A]">
                  Evolución por día, semana o mes y reparto Cuota vs Puntual.
                </p>
              </div>
            </div>
            <AppSlideTabs<ExecutiveChartGranularity>
              value={chartGranularity}
              onChange={setChartGranularity}
              size="sm"
              variant="plum"
              surface="lilac"
              options={[
                { value: 'day', label: 'Día' },
                { value: 'week', label: 'Semana' },
                { value: 'month', label: 'Mes' },
              ]}
            />
          </div>

          <WeeklyComparisonChart
            trends={trends}
            granularity={chartGranularity}
            fillHeight={true}
          />
        </section>

        {/* Ranking real de clientes con más horas a nivel general, segmentable en Cuota / Puntual */}
        <section className="xl:col-span-5 bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EAE4F5]">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="h-12 w-12 rounded-2xl bg-[#F8F6FC] border-2 border-[#D8CFF0] text-[#8E0E75] flex items-center justify-center shrink-0">
                <Trophy className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-[#292929]">
                  CLIENTES CON MÁS <span className="text-[#8E0E75]">HORAS</span>
                </h2>
                <p className="text-xs sm:text-sm text-[#4A4A4A]">
                  {topSegment === 'cuota'
                    ? `Clientes de cuota trabajados en ${trends.monthKey} (máx. Top 10).`
                    : topSegment === 'puntual'
                    ? `Clientes puntuales trabajados en ${trends.monthKey} (máx. Top 10).`
                    : `Trabajo general total por cliente en ${trends.monthKey} (máx. Top 10).`}
                </p>
              </div>
            </div>

            <div className="w-44 shrink-0">
              <AppSelect
                value={topSegment}
                onChange={(v) => setTopSegment(v as 'all' | 'cuota' | 'puntual')}
                searchable={false}
                ariaLabel="Segmentar clientes con más horas"
                options={[
                  { value: 'all', label: 'General', badge: String(allTopClients.length) },
                  { value: 'cuota', label: 'Cuota', badge: String(cuotaClientsCount) },
                  { value: 'puntual', label: 'Puntual', badge: String(puntualClientsCount) },
                ]}
              />
            </div>
          </div>

          {visibleTopClients.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-2xl bg-[#F8F6FC] border border-dashed border-[#D8CFF0] p-8 text-center text-sm text-[#4A4A4A]">
              {topSegment === 'cuota'
                ? `No se han registrado horas en clientes de cuota durante ${trends.monthKey}.`
                : topSegment === 'puntual'
                ? `No se han registrado horas en clientes puntuales durante ${trends.monthKey}.`
                : `No se han registrado horas de clientes durante ${trends.monthKey}.`}
            </div>
          ) : (
            <>
              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1 flex-1">
                {visibleTopClients.map((client, idx) => {
                  const widthPct = Math.max(8, Math.round((client.totalMinutes / maxTopMinutes) * 100));
                  const breakdownTitle =
                    client.clientType === 'cuota' && client.extraMinutes > 0
                      ? `${client.name} · Consumidas a cuota: ${formatMinutes(client.cuotaMinutes)} · Puntuales / Extras: ${formatMinutes(client.extraMinutes)}`
                      : `${client.name} · Trabajo general total: ${formatMinutes(client.totalMinutes)}`;

                  return (
                    <div key={client.companyId} className="space-y-1.5" title={breakdownTitle}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`min-w-[48px] text-center px-1.5 py-0.5 rounded-md text-[11px] font-black uppercase tracking-tight tabular-nums shrink-0 ${
                              idx === 0
                                ? 'bg-[#8E0E75] text-white'
                                : idx < 3
                                ? 'bg-[#8E0E75]/15 text-[#8E0E75] border border-[#8E0E75]/30'
                                : 'bg-[#F8F6FC] text-[#191654] border border-[#D8CFF0]'
                            }`}
                          >
                            Top {idx + 1}
                          </span>
                          <div className="h-7 w-7 rounded-lg bg-[#F8F6FC] border border-[#EAE4F5] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                            <CompanyLogo
                              logoUrl={client.logoUrl}
                              name={client.name}
                              size="lg"
                              iconClassName="text-[#8E0E75] !h-3.5 !w-3.5"
                            />
                          </div>
                          <span className="text-sm font-extrabold text-[#292929] truncate">
                            {client.name}
                          </span>
                          <span
                            className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded border shrink-0 ${
                              client.clientType === 'cuota'
                                ? 'bg-[#8E0E75]/10 border-[#8E0E75]/30 text-[#8E0E75]'
                                : 'bg-[#191654]/10 border-[#191654]/25 text-[#191654]'
                            }`}
                          >
                            {client.clientType}
                          </span>
                        </div>
                        <span className="text-sm font-black font-mono text-[#191654] tabular-nums shrink-0">
                          {formatMinutes(client.totalMinutes)}
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-[#F8F6FC] overflow-hidden border border-[#EAE4F5]">
                        <div
                          className={`h-full rounded-full transition-all ${
                            client.clientType === 'cuota'
                              ? 'bg-gradient-to-r from-[#191654] to-[#8E0E75]'
                              : 'bg-gradient-to-r from-[#8E0E75] to-amber-500'
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2.5 border-t border-[#EAE4F5] flex items-center justify-between gap-2 text-xs font-bold text-[#4A4A4A] tabular-nums shrink-0">
                <span>
                  {visibleTopClients.length === 1
                    ? 'Top 1 · 1 empresa real trabajada'
                    : `Top 1 - Top ${visibleTopClients.length} · ${segmentClients.length} empresas reales`}
                </span>
                <span className="font-mono font-extrabold text-[#191654]">
                  Total: {formatMinutes(segmentTotalMinutes)}
                </span>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Bloque inferior: Semáforo de Cuotas completo */}
      <section className="bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#EAE4F5]">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-[#F8F6FC] border-2 border-[#D8CFF0] text-[#8E0E75] flex items-center justify-center shrink-0">
              <Gauge className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-[#292929]">
                  SEMÁFORO DE <span className="text-[#8E0E75]">CUOTAS Y CONSUMO</span>
                </h2>
                <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-[#F8F6FC] text-[#191654] border border-[#D8CFF0] tabular-nums">
                  Ritmo laboral esperado hoy: {quotaTrafficLight.expectedPacePercent}%
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#4A4A4A] mt-0.5">
                Fases oficiales de consumo y ahorro sobre cuota pactada (En proceso, En ritmo, Alerta, Al límite, Cuota cumplida, Perfecto y PASADOS).
              </p>
            </div>
          </div>

          <AppSlideTabs
            value={statusFilter}
            onChange={(v) => setStatusFilter(v as typeof statusFilter)}
            size="sm"
            variant="gradient"
            options={
              quotaTrafficLight.isEndOrClosedMonth
                ? [
                    { value: 'all', label: 'Todas', badge: quotaTrafficLight.items.length, badgeTone: 'neutral' },
                    { value: 'over', label: 'PASADOS', badge: quotaTrafficLight.overCount, badgeTone: 'rose' },
                    { value: 'exact', label: 'Cuota cumplida', badge: quotaTrafficLight.exactCount, badgeTone: 'plum' },
                    { value: 'healthy', label: 'Perfecto', badge: healthyTotal, badgeTone: 'green' },
                  ]
                : [
                    { value: 'all', label: 'Todas', badge: quotaTrafficLight.items.length, badgeTone: 'neutral' },
                    { value: 'over', label: 'PASADOS', badge: quotaTrafficLight.overCount, badgeTone: 'rose' },
                    { value: 'limit', label: 'Al límite', badge: quotaTrafficLight.limitCount, badgeTone: 'rose' },
                    { value: 'alert', label: 'Alerta', badge: quotaTrafficLight.alertCount, badgeTone: 'neutral' },
                    { value: 'exact', label: 'Cuota cumplida', badge: quotaTrafficLight.exactCount, badgeTone: 'plum' },
                    { value: 'healthy', label: 'En proceso / En ritmo', badge: healthyTotal, badgeTone: 'green' },
                  ]
            }
          />
        </div>

        {/* Anillo visual resumen */}
        <div className="rounded-2xl bg-[#FAF8FD] border border-[#EAE4F5] p-4 sm:p-5">
          <QuotaHealthDonut
            isEndOrClosedMonth={quotaTrafficLight.isEndOrClosedMonth}
            overCount={quotaTrafficLight.overCount}
            limitCount={quotaTrafficLight.limitCount}
            alertCount={quotaTrafficLight.alertCount}
            exactCount={quotaTrafficLight.exactCount}
            onPaceCount={quotaTrafficLight.onPaceCount}
            inProgressCount={quotaTrafficLight.inProgressCount}
            perfectCount={quotaTrafficLight.perfectCount}
          />
        </div>

        {/* Lista visual de empresas con barra + marcador de ritmo esperado */}
        {filteredItems.length === 0 ? (
          <div className="rounded-2xl bg-[#F8F6FC] border border-dashed border-[#D8CFF0] p-8 text-center text-sm text-[#4A4A4A]">
            No hay clientes de cuota en esta categoría para {trends.monthKey}.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredItems.map((item) => {
              const barPct = Math.min(100, Math.round(item.percent));
              const paceMarkerPct = Math.min(100, Math.max(0, quotaTrafficLight.expectedPacePercent));
              const phase = getQuotaPhaseInfo(
                item.percent,
                item.deltaMin,
                quotaTrafficLight.isEndOrClosedMonth
              );
              const isOver = item.deltaMin > 0;

              return (
                <div
                  key={item.companyId}
                  className="rounded-2xl bg-[#F8F6FC] hover:bg-white border-2 border-[#D8CFF0] hover:border-[#8E0E75] p-4 sm:p-5 transition-all space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-white border border-[#EAE4F5] p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                        <CompanyLogo
                          logoUrl={item.logoUrl}
                          name={item.name}
                          size="lg"
                          iconClassName="text-[#8E0E75] !h-5 !w-5"
                        />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-extrabold text-[#292929] truncate">
                          {item.name}
                        </h3>
                        <p className="text-xs text-[#4A4A4A] tabular-nums">
                          Cuota pactada: <strong>{formatMinutes(item.targetMin)}</strong> · Consumidas a cuota:{' '}
                          <strong className={phase.textClass}>{formatMinutes(item.cuotaMin)}</strong>
                          {item.puntualMin > 0 && (
                            <span className="text-amber-700 font-bold">
                              {' '}· +{formatMinutes(item.puntualMin)} puntuales / extras
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-extrabold uppercase tracking-tight border shrink-0 tabular-nums ${phase.badgeClass}`}
                    >
                      {phase.icon === 'perfect' && <CheckCircle2 className="h-3.5 w-3.5" />}
                      {phase.icon === 'pace' && <Clock className="h-3.5 w-3.5" />}
                      {phase.icon === 'alert' && <AlertTriangle className="h-3.5 w-3.5" />}
                      {phase.icon === 'over' && <TrendingUp className="h-3.5 w-3.5" />}
                      <span>
                        {phase.label} · {phase.detail}
                      </span>
                    </span>
                  </div>

                  {/* Barra de progreso con marcador de ritmo esperado */}
                  <div className="space-y-1.5">
                    <div className="relative h-3.5 w-full rounded-full bg-white border border-[#D8CFF0] overflow-visible">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${barPct}%`,
                          background: isOver
                            ? '#DC2626'
                            : 'linear-gradient(90deg, #10B981 0%, #84CC16 30%, #F59E0B 60%, #EA580C 82%, #DC2626 100%)',
                        }}
                      />
                      <div
                        className="absolute -top-1 -bottom-1 w-0.5 bg-[#191654] rounded-full"
                        style={{ left: `${paceMarkerPct}%` }}
                        title={`Ritmo esperado hoy: ${paceMarkerPct}%`}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs font-bold text-[#4A4A4A] tabular-nums">
                      <span>{item.percent.toFixed(1)}% consumido</span>
                      <span>Ritmo hoy: {paceMarkerPct}%</span>
                    </div>
                  </div>

                  {/* Acciones rápidas */}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenWatchlistModal({
                          companyId: item.companyId,
                          name: item.name,
                          isWatchlisted: item.isWatchlisted,
                          note: item.watchlistNote,
                          priority: 'alta',
                        })
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        item.isWatchlisted
                          ? 'bg-[#191654] text-white border-[#191654]'
                          : 'bg-white text-[#191654] border-[#D8CFF0] hover:border-[#191654]'
                      }`}
                    >
                      <Flag className="h-3.5 w-3.5" />
                      <span>{item.isWatchlisted ? 'En Seguimiento' : 'Seguir'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAlertCompany({
                          companyId: item.companyId,
                          companyName: item.name,
                          title:
                            item.status === 'over'
                              ? `Cliente PASADOS de cuota en ${item.name}`
                              : `Revisar cuota (${phase.label}) en ${item.name}`,
                          message:
                            item.status === 'over'
                              ? `${item.name} está en estado PASADOS (${phase.detail}, consumidas a cuota ${formatMinutes(item.cuotaMin)} sobre ${formatMinutes(item.targetMin)} de cuota pactada). Por favor revisad la imputación y previsión de cierre.`
                              : `${item.name} está en estado ${phase.label} (${phase.detail}, ${item.percent.toFixed(1)}% consumido de ${formatMinutes(item.targetMin)} de cuota pactada). Por favor revisad prioridades del mes.`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-[#8E0E75] hover:bg-[#700B5C] text-white transition-colors cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Avisar a Coordinación</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
