'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Flag,
  Search,
  Send,
  Sparkles,
} from 'lucide-react';
import { CompanyLogo } from '@/components/ui/company-logo';
import { AppSlideTabs } from '@/components/ui/app-slide-tabs';
import { formatDateSpanish, formatMinutes } from '@/lib/utils';
import type { ExecutiveInactiveCompany } from '@/types/executive';

interface ExecutiveInactivePanelProps {
  companies: ExecutiveInactiveCompany[];
  thresholdDays: number;
  onChangeThresholdDays: (days: number) => void;
  compact?: boolean;
  className?: string;
  onViewAll?: () => void;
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

export function ExecutiveInactivePanel({
  companies,
  thresholdDays,
  onChangeThresholdDays,
  compact = false,
  className = '',
  onViewAll,
  onOpenWatchlistModal,
  onAlertCompany,
}: ExecutiveInactivePanelProps) {
  const [segment, setSegment] = useState<'all' | 'cuota' | 'watchlist'>('all');
  const [search, setSearch] = useState('');

  const cuotaCount = useMemo(
    () => companies.filter((c) => c.clientType === 'cuota').length,
    [companies]
  );
  const watchCount = useMemo(
    () => companies.filter((c) => c.isWatchlisted).length,
    [companies]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies.filter((c) => {
      if (segment === 'cuota' && c.clientType !== 'cuota') return false;
      if (segment === 'watchlist' && !c.isWatchlisted) return false;
      if (q && !c.name.toLowerCase().includes(q) && !(c.accountManager || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [companies, segment, search]);

  const displayed = compact ? filtered.slice(0, 4) : filtered;

  return (
    <section
      className={`bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col gap-5 ${className}`.trim()}
    >
      {/* Cabecera + selector rápido 7 / 15 / 30 días */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EAE4F5]">
        <div className="flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
            <CalendarClock className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-[#292929]">
                EMPRESAS <span className="text-[#8E0E75]">DESATENDIDAS</span>
              </h2>
              <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-900 border border-amber-300 tabular-nums">
                {companies.length} sin actividad (&gt;= {thresholdDays}d)
              </span>
              {cuotaCount > 0 && (
                <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-red-50 text-red-700 border border-red-200 tabular-nums">
                  {cuotaCount} de Cuota prioritaria
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#4A4A4A] mt-0.5">
              Ordenadas priorizando clientes en seguimiento y con cuota mensual activa.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <AppSlideTabs
            value={String(thresholdDays)}
            onChange={(val) => onChangeThresholdDays(Number(val))}
            size="sm"
            variant="gradient"
            options={[
              { value: '7', label: '7 días' },
              { value: '15', label: '15 días' },
              { value: '30', label: '30 días' },
            ]}
          />
          {compact && onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="px-4 py-2 rounded-xl border-[1.5px] border-[#8E0E75] bg-white hover:bg-[#8E0E75] text-[#8E0E75] hover:text-white text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer"
            >
              Ver todas ({companies.length})
            </button>
          )}
        </div>
      </div>

      {/* Filtros adicionales en vista completa */}
      {!compact && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <AppSlideTabs
            value={segment}
            onChange={(val) => setSegment(val as 'all' | 'cuota' | 'watchlist')}
            size="sm"
            variant="plum"
            options={[
              { value: 'all', label: 'Todas', badge: companies.length, badgeTone: 'neutral' },
              { value: 'cuota', label: 'Solo Cuota Activa', badge: cuotaCount, badgeTone: 'rose' },
              { value: 'watchlist', label: 'En Seguimiento', badge: watchCount, badgeTone: 'plum' },
            ]}
          />

          <div className="relative w-full md:w-80">
            <Search className="h-4 w-4 text-[#4A4A4A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar empresa o responsable..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] focus:border-[#8E0E75] focus:bg-white text-sm text-[#292929] outline-none transition-colors"
            />
          </div>
        </div>
      )}

      {/* Listado / Cuadrícula generosa DM-17 */}
      {displayed.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center rounded-2xl bg-emerald-50/60 border-2 border-emerald-200 px-6 py-10 text-center space-y-2">
          <Sparkles className="h-8 w-8 text-[#3BB54A] mx-auto" />
          <h3 className="text-base font-extrabold text-[#292929]">
            Cartera atendida dentro del umbral de {thresholdDays} días
          </h3>
          <p className="text-sm text-[#4A4A4A]">
            No hay empresas que coincidan con este filtro de inactividad.
          </p>
        </div>
      ) : (
        <div
          className={`grid ${
            compact
              ? 'grid-cols-1 sm:grid-cols-2 gap-3.5 flex-1 auto-rows-fr'
              : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4'
          }`}
        >
          {displayed.map((comp) => {
            const isSevere =
              comp.daysSinceLastActivity === null ||
              (comp.clientType === 'cuota' && comp.daysSinceLastActivity >= 15) ||
              comp.daysSinceLastActivity >= 30;

            return (
              <div
                key={comp.companyId}
                className={`rounded-2xl ${compact ? 'p-4 gap-3' : 'p-5 gap-4'} border-2 transition-all flex flex-col justify-between ${
                  comp.isWatchlisted
                    ? 'bg-[#FAF6FD] border-[#8E0E75] shadow-sm'
                    : isSevere
                    ? 'bg-white border-red-200 hover:border-red-400 shadow-2xs'
                    : 'bg-[#F8F6FC] hover:bg-white border-[#D8CFF0] hover:border-[#8E0E75]'
                }`}
              >
                {/* Fila superior: Logo proporcionado + Nombre + Días */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className={`${
                        compact ? 'h-10 w-10 rounded-xl p-1.5' : 'h-11 w-11 rounded-xl p-1.5'
                      } bg-white border border-[#EAE4F5] flex items-center justify-center shrink-0 shadow-2xs overflow-hidden`}
                    >
                      <CompanyLogo
                        logoUrl={comp.logoUrl}
                        name={comp.name}
                        size="lg"
                        iconClassName="text-[#8E0E75] !h-5 !w-5"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3
                        className={`${compact ? 'text-sm sm:text-base' : 'text-base'} font-extrabold text-[#292929] truncate`}
                        title={comp.name}
                      >
                        {comp.name}
                      </h3>
                      <div className="flex items-center gap-1.5 flex-wrap mt-1">
                        <span
                          className={`px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold uppercase tracking-wider border ${
                            comp.clientType === 'cuota'
                              ? 'bg-[#8E0E75] text-white border-[#8E0E75]'
                              : 'bg-white text-[#4A4A4A] border-[#D8CFF0]'
                          }`}
                        >
                          {comp.clientType === 'cuota'
                            ? `Cuota ${comp.monthlyHoursQuota || 0}h`
                            : 'Puntual'}
                        </span>
                        {comp.isWatchlisted && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-extrabold uppercase bg-[#191654] text-white">
                            <Flag className="h-3 w-3" />
                            Seguimiento
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Contador destacado de días */}
                  <div
                    className={`px-3 py-1.5 rounded-xl border-2 text-center shrink-0 tabular-nums ${
                      isSevere
                        ? 'bg-red-50 border-red-300 text-red-700'
                        : 'bg-amber-50 border-amber-300 text-amber-800'
                    }`}
                  >
                    <div className="text-lg font-black leading-none">
                      {comp.daysSinceLastActivity === null ? 'Sin' : `${comp.daysSinceLastActivity}d`}
                    </div>
                    <div className="text-[10px] font-extrabold uppercase tracking-wider mt-0.5">
                      {comp.daysSinceLastActivity === null ? 'registros' : 'sin obra'}
                    </div>
                  </div>
                </div>

                {/* Detalle última actividad + nota de seguimiento */}
                <div className="space-y-2 text-xs sm:text-sm text-[#4A4A4A] bg-white/90 rounded-xl p-3 border border-[#EAE4F5]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-500">Última imputación:</span>
                    <span className="font-bold text-[#292929] tabular-nums">
                      {comp.lastActivityDate ? formatDateSpanish(comp.lastActivityDate) : 'Sin historial (180d)'}
                    </span>
                  </div>
                  {comp.lastWorkerName && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-500">Último miembro:</span>
                      <span className="font-bold text-[#191654] truncate">{comp.lastWorkerName}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-500">Este mes:</span>
                    <span className="font-extrabold text-[#8E0E75] tabular-nums">
                      {comp.currentMonthMinutes > 0 ? formatMinutes(comp.currentMonthMinutes) : '0m'}
                    </span>
                  </div>
                  {comp.watchlistNote && (
                    <div className="pt-2 mt-1 border-t border-[#EAE4F5] flex items-start gap-1.5 text-xs text-[#8E0E75] font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{comp.watchlistNote}</span>
                    </div>
                  )}
                </div>

                {/* Acciones rápidas de dirección */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenWatchlistModal({
                        companyId: comp.companyId,
                        name: comp.name,
                        isWatchlisted: comp.isWatchlisted,
                        note: comp.watchlistNote,
                        priority: comp.watchlistPriority,
                      })
                    }
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider border-2 transition-all cursor-pointer ${
                      comp.isWatchlisted
                        ? 'bg-[#191654] text-white border-[#191654] hover:opacity-90'
                        : 'bg-white text-[#191654] border-[#D8CFF0] hover:border-[#191654]'
                    }`}
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>{comp.isWatchlisted ? 'En Seguimiento' : 'Seguir'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onAlertCompany({
                        companyId: comp.companyId,
                        companyName: comp.name,
                        title: `Revisar inactividad en ${comp.name}`,
                        message:
                          comp.daysSinceLastActivity === null
                            ? `${comp.name} no tiene horas registradas en los últimos meses. Por favor revisad su estado y planificación.`
                            : `${comp.name} lleva ${comp.daysSinceLastActivity} días sin registros de trabajo${comp.clientType === 'cuota' ? ` (cliente de cuota ${comp.monthlyHoursQuota || 0}h/mes)` : ''}. Por favor revisad la planificación con el equipo.`,
                      })
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider bg-[#8E0E75] hover:bg-[#700B5C] text-white transition-all cursor-pointer shadow-xs"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Avisar</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
