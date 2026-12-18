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
import type { ExecutiveQuotaItem, ExecutiveTrendSummary } from '@/types/executive';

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

/** Gráfico de barras agrupadas SVG comparando mes actual vs mes anterior por semanas */
export function WeeklyComparisonChart({
  trends,
  fillHeight = false,
}: {
  trends: ExecutiveTrendSummary;
  fillHeight?: boolean;
}) {
  const maxMinutes = Math.max(
    60,
    ...trends.weeklySeries.flatMap((w) => [w.currentMinutes, w.previousMinutes])
  );

  const cuotaRatio =
    trends.currentTotalMinutes > 0
      ? Math.round((trends.currentCuotaMinutes / trends.currentTotalMinutes) * 100)
      : 0;
  const puntualRatio = trends.currentTotalMinutes > 0 ? 100 - cuotaRatio : 0;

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

      {/* Barras semanales visuales */}
      <div
        className={`rounded-2xl bg-white border border-[#EAE4F5] p-4 sm:p-5 flex flex-col gap-3 ${
          fillHeight ? 'flex-1' : ''
        }`.trim()}
      >
        <div className="flex items-center justify-between flex-wrap gap-2 shrink-0">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#191654]">
            Evolución Semanal ({trends.monthKey} vs {trends.prevMonthKey})
          </span>
          <div className="flex items-center gap-4 text-xs font-bold">
            <span className="inline-flex items-center gap-1.5 text-[#8E0E75]">
              <span className="h-3 w-3 rounded-sm bg-gradient-to-t from-[#191654] to-[#8E0E75]" />
              Mes actual
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#4A4A4A]">
              <span className="h-3 w-3 rounded-sm bg-[#D8CFF0]" />
              Mes anterior
            </span>
          </div>
        </div>

        <div className={fillHeight ? 'relative flex-1 min-h-[176px] w-full' : 'relative h-44 w-full'}>
          <div className="absolute inset-0 grid grid-cols-5 gap-3 sm:gap-5 items-end pt-4">
            {trends.weeklySeries.map((wk) => {
              const curH = Math.max(4, Math.round((wk.currentMinutes / maxMinutes) * 100));
              const prevH = Math.max(4, Math.round((wk.previousMinutes / maxMinutes) * 100));
              return (
                <div key={wk.weekLabel} className="flex flex-col items-center h-full justify-end gap-2">
                  <div className="w-full flex items-end justify-center gap-1.5 sm:gap-2 flex-1 min-h-0">
                    <div
                      className="w-5 sm:w-8 rounded-t-lg bg-[#D8CFF0] transition-all"
                      style={{ height: `${prevH}%` }}
                      title={`${wk.weekLabel} (${trends.prevMonthKey}): ${formatMinutes(wk.previousMinutes)}`}
                    />
                    <div
                      className="w-5 sm:w-8 rounded-t-lg bg-gradient-to-t from-[#191654] to-[#8E0E75] shadow-xs transition-all"
                      style={{ height: `${curH}%` }}
                      title={`${wk.weekLabel} (${trends.monthKey}): ${formatMinutes(wk.currentMinutes)}`}
                    />
                  </div>
                  <div className="text-center shrink-0">
                    <div className="text-xs font-extrabold text-[#292929]">{wk.weekLabel}</div>
                    <div className="text-[11px] font-mono font-bold text-[#8E0E75] tabular-nums">
                      {formatMinutes(wk.currentMinutes)}
                    </div>
                  </div>
                </div>
              );
            })}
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
          <div className="flex items-center gap-3.5 pb-4 border-b border-[#EAE4F5]">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#191654] to-[#8E0E75] text-white flex items-center justify-center shrink-0">
              <TrendingUp className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-[#292929]">
                TENDENCIA <span className="text-[#8E0E75]">EJECUTIVA</span>
              </h2>
              <p className="text-xs sm:text-sm text-[#4A4A4A]">
                Comparativa mes actual ({trends.monthKey}) frente al mes anterior ({trends.prevMonthKey}) y reparto Cuota vs Puntual.
              </p>
            </div>
          </div>

          <WeeklyComparisonChart trends={trends} fillHeight={true} />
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
