'use client';

import React from 'react';
import {
  Clock,
  Briefcase,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { Company, TimeEntry } from '@/types/database';
import { formatMinutes } from '@/lib/utils';
import { CompanyLogo } from '@/components/ui/company-logo';
import { GeneralStatsData, getQuotaPhaseInfo } from './report-helpers';

interface GeneralStatsViewProps {
  generalStats: GeneralStatsData;
  monthEntries: TimeEntry[];
  companies: Company[];
  monthName: string;
  selectedMonth: number;
  selectedYear: number;
  isMonthInProgress: boolean;
  expectedPercent: number;
}

export function GeneralStatsView({
  generalStats,
  monthEntries,
  companies,
  monthName,
  selectedMonth,
  selectedYear,
  isMonthInProgress,
  expectedPercent,
}: GeneralStatsViewProps) {
  return (
    <div className="space-y-6">
      {/* Tarjetas KPI de Resumen General */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Horas Totales */}
        <div className="rounded-xl border border-[#D8CFF0] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-tight text-[#4A4A4A]">
              Horas Totales Agencia
            </span>
            <Clock className="h-4 w-4 text-[#8E0E75]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-kpi text-[#8E0E75] tabular-nums">
            {formatMinutes(generalStats.totalMinutes)}
          </p>
          <p className="text-[11px] text-[#4A4A4A] mt-0.5 font-light">
            {(generalStats.totalMinutes / 60).toFixed(1)} horas en {monthEntries.length} tareas
          </p>
        </div>

        {/* KPI 2: Horas en Cuotas */}
        <div className="rounded-xl border border-[#D8CFF0] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-tight text-[#4A4A4A]">
              Horas en Cuotas
            </span>
            <Briefcase className="h-4 w-4 text-[#191654]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-kpi text-[#191654] tabular-nums">
            {formatMinutes(generalStats.cuotaMinutes)}
          </p>
          <p className="text-[11px] text-[#4A4A4A] mt-0.5 font-light">
            {generalStats.totalMinutes > 0
              ? ((generalStats.cuotaMinutes / generalStats.totalMinutes) * 100).toFixed(0)
              : 0}% del volumen general
          </p>
        </div>

        {/* KPI 3: Horas Puntuales */}
        <div className="rounded-xl border border-[#D8CFF0] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-tight text-[#4A4A4A]">
              Horas Puntuales / Extras
            </span>
            <TrendingUp className="h-4 w-4 text-[#8E0E75]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-kpi text-[#8E0E75] tabular-nums">
            {formatMinutes(generalStats.puntualMinutes)}
          </p>
          <p className="text-[11px] text-[#4A4A4A] mt-0.5 font-light">
            {generalStats.totalMinutes > 0
              ? ((generalStats.puntualMinutes / generalStats.totalMinutes) * 100).toFixed(0)
              : 0}% del volumen general
          </p>
        </div>

        {/* KPI 4: Salud de Cuotas */}
        <div className="rounded-xl border border-[#D8CFF0] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-tight text-[#4A4A4A]">
              Salud de Cuotas
            </span>
            <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-kpi text-[#292929] tabular-nums">
              {generalStats.exactoCount}
            </span>
            <span className="text-xs text-[#10B981] font-bold">al milímetro</span>
          </div>
          <p className="text-[11px] text-[#4A4A4A] mt-0.5">
            <span className="text-red-600 font-extrabold">
              {generalStats.faltanCount} {isMonthInProgress ? 'retrasadas' : 'con faltantes'}
            </span>{' '}
            | <span className="text-[#8E0E75] font-bold">{generalStats.sobranCount} con sobrantes</span>
          </p>
        </div>
      </div>

      {/* Gráfico y Panel de Seguimiento de Cuotas con Alertas de Horas Faltantes / Sobrantes */}
      <div className="w-full rounded-2xl border-2 border-[#D0C4EB] bg-white p-6 shadow-md shadow-[#191654]/6 space-y-4">
        <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between pb-3 border-b border-[#EAE4F5] gap-3">
          <div>
            <h3 className="font-extrabold uppercase tracking-tight text-sm text-[#292929] flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#8E0E75]" />
              <span>
                SEGUIMIENTO DE CUOTAS: <span className="text-[#8E0E75]">HORAS FALTANTES Y SOBRANTES</span>
              </span>
            </h3>
            <p className="text-xs text-[#4A4A4A] font-light">
              Supervisión al milímetro de clientes cuota en {monthName} {selectedYear}
            </p>
          </div>

          {/* Leyenda de colores */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#4A4A4A] font-medium">
            <div className="flex items-center gap-1.5">
              <div className="h-3 w-3 rounded-xs bg-[#8E0E75]" />
              <span>Horas Cuota</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="h-3 w-3 rounded-xs bg-red-500" />
              <span className="font-bold text-red-700">Retrasada</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="h-3 w-3 rounded-xs bg-amber-400" />
              <span className="font-bold text-amber-700">En ritmo</span>
            </div>
            {isMonthInProgress && (
              <div className="flex items-center gap-1.5">
                <div className="h-3 w-0.5 bg-[#191654]" />
                <span>Ritmo esperado hoy ({expectedPercent.toFixed(0)}%)</span>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <div className="h-3 w-3 rounded-xs bg-[#10B981]" />
              <span className="font-bold text-emerald-700">Al Milímetro (100%)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="h-3 w-3 rounded-xs bg-[#191654]" />
              <span>Horas Sobrantes</span>
            </div>
          </div>
        </div>

        {/* Listado interactivo de Clientes Cuota */}
        <div className="space-y-4">
          {generalStats.quotasBreakdown.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#4A4A4A] bg-[#F8F6FC] rounded-xl border border-[#D8CFF0]">
              No hay clientes con cuota pactada registrados para este período.
            </div>
          ) : (
            generalStats.quotasBreakdown.map((item) => {
              const targetHours = item.company.monthly_hours_quota || 0;
              const isSobran = item.deltaMin > 0;
              const todayRef = new Date();
              const totalDaysSelectedMonth = new Date(selectedYear, selectedMonth, 0).getDate();
              const isLastDayToday =
                isMonthInProgress && todayRef.getDate() === totalDaysSelectedMonth;
              const isEndOrClosedMonth = !isMonthInProgress || isLastDayToday;
              const phase = getQuotaPhaseInfo(item.percent, item.deltaMin, isEndOrClosedMonth);

              return (
                <div
                  key={item.company.id}
                  className="p-4 rounded-xl border-2 border-[#EAE4F5] bg-[#F8F6FC]/60 hover:bg-[#F8F6FC] transition-colors"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-lg bg-white border border-[#D8CFF0] text-[#8E0E75] flex items-center justify-center shrink-0 overflow-hidden p-1">
                        <CompanyLogo company={item.company} size="sm" className="h-full w-full" />
                      </div>
                      <div>
                        <h4 className="font-extrabold text-sm text-[#292929]">{item.company.name}</h4>
                        <p className="text-xs text-[#4A4A4A]">
                          Cuota pactada: <span className="font-bold text-[#292929]">{targetHours}h / mes</span> |{' '}
                          Trabajo general total:{' '}
                          <span className="font-bold text-[#8E0E75]">{formatMinutes(item.totalMin)}</span>{' '}
                          {item.puntualMin > 0 &&
                            `(incluye ${formatMinutes(item.puntualMin)} puntuales fuera de cuota)`}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0">
                      <div
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-extrabold uppercase tracking-tight badge-pop ${phase.badgeClass}`}
                      >
                        {phase.icon === 'perfect' && <CheckCircle2 className="h-3.5 w-3.5" />}
                        {phase.icon === 'pace' && <Clock className="h-3.5 w-3.5" />}
                        {phase.icon === 'alert' && <AlertTriangle className="h-3.5 w-3.5" />}
                        {phase.icon === 'over' && <TrendingUp className="h-3.5 w-3.5" />}
                        <span>
                          {phase.label} · {phase.detail}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Barra de Progreso Visual */}
                  <div className="space-y-1">
                    <div className="w-full h-3 rounded-full bg-slate-200 overflow-hidden relative flex">
                      {isMonthInProgress && (
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-[#191654] z-10"
                          style={{ left: `${expectedPercent}%` }}
                          title={`Ritmo esperado hoy: ${expectedPercent.toFixed(0)}%`}
                        />
                      )}
                      <div
                        className="h-full transition-all duration-500 rounded-l-full"
                        style={{
                          width: `${Math.min(item.percent, 100)}%`,
                          background: isSobran
                            ? '#DC2626'
                            : 'linear-gradient(90deg, #10B981 0%, #84CC16 30%, #F59E0B 60%, #EA580C 82%, #DC2626 100%)',
                        }}
                      />
                      {isSobran && (
                        <div
                          className="h-full bg-red-800 transition-all"
                          style={{
                            width: `${Math.min((item.deltaMin / Math.max(item.targetMin, 1)) * 100, 50)}%`,
                          }}
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#4A4A4A] font-mono tabular-nums">
                      <span>
                        Consumidas a cuota:{' '}
                        <strong className={phase.textClass}>
                          {formatMinutes(item.cuotaMin)} ({item.percent.toFixed(1)}%)
                        </strong>
                      </span>
                      <span className="font-bold">
                        {isMonthInProgress &&
                          `Esperado hoy: ${formatMinutes(Math.round((item.targetMin * expectedPercent) / 100))} · `}
                        Objetivo: {targetHours}h 00m
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Tabla Resumen de Dedicación General por Empresa */}
      <div className="w-full rounded-2xl border-2 border-[#D0C4EB] bg-white overflow-hidden shadow-md shadow-[#191654]/6">
        <div className="px-6 py-4 bg-[#F8F6FC] border-b border-[#EAE4F5] flex items-center justify-between">
          <div>
            <h4 className="font-extrabold uppercase tracking-tight text-sm text-[#292929]">
              MATRIZ GENERAL DE TODAS LAS EMPRESAS ({monthName} {selectedYear})
            </h4>
            <p className="text-xs text-[#4A4A4A] font-light">
              Desglose de clientes cuota y clientes con contratación puntual
            </p>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8F6FC] text-[#292929] font-extrabold uppercase tracking-tight border-b border-[#D8CFF0]">
              <tr>
                <th className="px-6 py-3.5">Empresa / Cliente</th>
                <th className="px-6 py-3.5 text-center">Tipo</th>
                <th className="px-6 py-3.5 text-center">Cuota Mensual</th>
                <th className="px-6 py-3.5 text-right">Horas Cuota</th>
                <th className="px-6 py-3.5 text-right">Horas Puntuales</th>
                <th className="px-6 py-3.5 text-right">Total Horas</th>
                <th className="px-6 py-3.5 text-center">Estado del Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE4F5]">
              {companies.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-xs text-[#4A4A4A]">
                    No hay empresas registradas todavía. Puedes añadir clientes desde la pestaña &quot;Gestión de Empresas&quot;.
                  </td>
                </tr>
              ) : (
                companies.map((c) => {
                  const cEntries = monthEntries.filter((e) => e.company_id === c.id);
                  const cuotaMin = cEntries
                    .filter((e) => e.compute_type === 'cuota')
                    .reduce((sum, e) => sum + e.duration_minutes, 0);
                  const puntualMin = cEntries
                    .filter((e) => e.compute_type === 'puntual')
                    .reduce((sum, e) => sum + e.duration_minutes, 0);
                  const totalMin = cuotaMin + puntualMin;

                  return (
                    <tr key={c.id} className="group/company-row hover:bg-[#F8F6FC]/60 transition-colors">
                      <td className="px-6 py-3.5 font-bold text-[#292929]">
                        <div className="flex items-center gap-2.5">
                          <div className="h-7 w-7 rounded-lg bg-white border border-[#D8CFF0] flex items-center justify-center shrink-0 overflow-hidden p-0.5">
                            <CompanyLogo company={c} size="sm" interactive className="h-full w-full" />
                          </div>
                          <span>{c.name}</span>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-center">
                        <span
                          className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-tight border ${
                            c.client_type === 'cuota'
                              ? 'bg-[#8E0E75]/10 text-[#8E0E75] border-[#8E0E75]/30'
                              : 'bg-[#191654]/10 text-[#191654] border-[#191654]/30'
                          }`}
                        >
                          {c.client_type === 'cuota' ? 'Cuota' : 'Puntual'}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-center font-mono tabular-nums font-bold">
                        {c.client_type === 'cuota' && c.monthly_hours_quota
                          ? `${c.monthly_hours_quota}h / mes`
                          : '-'}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums font-bold text-[#8E0E75]">
                        {c.client_type === 'cuota' ? formatMinutes(cuotaMin) : '-'}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums font-bold text-[#191654]">
                        {formatMinutes(puntualMin)}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums font-extrabold text-[#292929] text-sm">
                        {formatMinutes(totalMin)}
                      </td>
                      <td className="px-6 py-3.5 text-center">
                        {c.client_type === 'cuota' ? (
                          (() => {
                            const targetM = (c.monthly_hours_quota || 0) * 60;
                            const diff = cuotaMin - targetM;
                            if (diff < 0) {
                              return (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-300 font-extrabold text-[11px]">
                                  Faltan {formatMinutes(Math.abs(diff))}
                                </span>
                              );
                            } else if (diff > 0) {
                              return (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#8E0E75]/10 text-[#8E0E75] border border-[#8E0E75]/40 font-extrabold text-[11px]">
                                  Sobran {formatMinutes(diff)}
                                </span>
                              );
                            } else {
                              return (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-300 font-extrabold text-[11px]">
                                  Al milímetro
                                </span>
                              );
                            }
                          })()
                        ) : (
                          <span className="text-[11px] text-[#4A4A4A] italic">Puntual</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
