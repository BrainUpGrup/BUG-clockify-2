'use client';

import React from 'react';
import Link from 'next/link';
import {
  Clock,
  AlertTriangle,
  TrendingUp,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  Plus,
  Users,
} from 'lucide-react';
import { Company, TimeEntry } from '@/types/database';
import { formatMinutes } from '@/lib/utils';
import { CompanyLogo } from '@/components/ui/company-logo';
import { UserAvatar } from '@/components/ui/user-avatar';
import { LogoThemePalette } from '@/lib/logo-color';
import { TaskFlowItem } from '@/lib/calendar-export';
import { CompanyStatsData, formatDeliverableDate } from './report-helpers';

interface CompanyStatsViewProps {
  currentCompany: Company | undefined;
  currentCompanyStats: CompanyStatsData | null;
  selectedCompanyTheme: LogoThemePalette | null;
  companyEntries: TimeEntry[];
  companyUpcomingDeliverables: TaskFlowItem[];
  totalUpcomingEstimatedHours: number;
  monthName: string;
  selectedYear: number;
  isMonthInProgress: boolean;
  expectedPercent: number;
}

export function CompanyStatsView({
  currentCompany,
  currentCompanyStats,
  selectedCompanyTheme,
  companyEntries,
  companyUpcomingDeliverables,
  totalUpcomingEstimatedHours,
  monthName,
  selectedYear,
  isMonthInProgress,
  expectedPercent,
}: CompanyStatsViewProps) {
  if (!currentCompany || !currentCompanyStats) {
    return (
      <div className="w-full p-12 text-center text-xs text-[#4A4A4A] bg-white rounded-2xl border border-[#D8CFF0]">
        No hay empresas registradas para mostrar estadísticas. Puedes dar de alta una empresa desde la pestaña &quot;Gestión de Empresas&quot;.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Ficha Principal de la Empresa */}
      <div
        style={
          selectedCompanyTheme
            ? {
                background: selectedCompanyTheme.bannerGradient,
                borderColor: selectedCompanyTheme.borderColor,
              }
            : undefined
        }
        className={`w-full rounded-2xl border-2 p-6 shadow-md shadow-[#191654]/6 space-y-5 transition-colors ${
          selectedCompanyTheme ? '' : 'border-[#D0C4EB] bg-white'
        }`}
      >
        <div
          style={selectedCompanyTheme ? { borderColor: selectedCompanyTheme.dividerColor } : undefined}
          className={`flex flex-col md:flex-row md:items-center justify-between pb-4 border-b gap-3 ${
            selectedCompanyTheme ? '' : 'border-[#EAE4F5]'
          }`}
        >
          <div className="group/company-row flex items-center gap-3">
            <div
              style={selectedCompanyTheme ? { borderColor: selectedCompanyTheme.borderColor } : undefined}
              className={`h-12 w-12 rounded-xl bg-white text-[#8E0E75] border-2 flex items-center justify-center shrink-0 overflow-hidden p-1.5 ${
                selectedCompanyTheme ? '' : 'border-[#D8CFF0]'
              }`}
            >
              <CompanyLogo
                company={currentCompany}
                size="md"
                interactive
                welcomeTrigger
                className="h-full w-full"
              />
            </div>
            <div>
              <h3
                style={selectedCompanyTheme ? { color: selectedCompanyTheme.titleColor } : undefined}
                className={`text-lg font-extrabold uppercase tracking-tight ${
                  selectedCompanyTheme ? '' : 'text-[#292929]'
                }`}
              >
                {currentCompany.name}
              </h3>
              <div className="flex items-center gap-2 mt-0.5">
                <span
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wider border bg-white/90 ${
                    currentCompany.client_type === 'cuota'
                      ? 'text-[#8E0E75] border-[#8E0E75]/30'
                      : 'text-[#191654] border-[#191654]/30'
                  }`}
                >
                  {currentCompany.client_type === 'cuota' ? 'Cliente Cuota' : 'Cliente Puntual'}
                </span>
                <span className="text-xs text-[#4A4A4A]">
                  Período:{' '}
                  <span className="font-bold text-[#292929]">
                    {monthName} {selectedYear}
                  </span>
                </span>
              </div>
            </div>
          </div>

          {/* Banner de Estado de Cuota */}
          {currentCompany.client_type === 'cuota' && (
            <div className="shrink-0">
              {currentCompanyStats.deltaMin < 0 &&
                (() => {
                  const targetMin = (currentCompany.monthly_hours_quota || 0) * 60;
                  const done = targetMin + currentCompanyStats.deltaMin;
                  const onPace =
                    isMonthInProgress &&
                    targetMin > 0 &&
                    (done / targetMin) * 100 >= expectedPercent - 10;
                  return (
                    <div
                      className={`p-3.5 rounded-xl border-2 space-y-2 animate-in fade-in duration-200 ${
                        onPace
                          ? 'bg-amber-50 border-amber-300 text-amber-900'
                          : 'bg-red-50 border-red-300 text-red-800'
                      }`}
                    >
                      <div
                        className={`flex items-center gap-2 font-bold text-sm ${
                          onPace ? 'text-amber-800' : 'text-red-700'
                        }`}
                      >
                        {onPace ? (
                          <Clock className="h-4 w-4 text-amber-600" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 text-red-600" />
                        )}
                        <span>
                          {onPace ? 'En ritmo' : isMonthInProgress ? 'Retrasada' : 'Cuota no cumplida'} ·
                          faltan {formatMinutes(Math.abs(currentCompanyStats.deltaMin))}
                        </span>
                      </div>
                      <p className={`text-xs mt-0.5 ${onPace ? 'text-amber-800' : 'text-red-600'}`}>
                        Quedan {formatMinutes(Math.abs(currentCompanyStats.deltaMin))} por imputar para
                        cumplir las {currentCompany.monthly_hours_quota}h del mes
                        {isMonthInProgress &&
                          ` (lo esperado a hoy es ${formatMinutes(Math.round((targetMin * expectedPercent) / 100))})`}
                        .
                      </p>
                    </div>
                  );
                })()}

              {currentCompanyStats.deltaMin > 0 && (
                <div className="p-3.5 rounded-xl bg-[#8E0E75]/10 border border-[#8E0E75]/40 text-[#8E0E75] animate-in fade-in duration-200">
                  <div className="flex items-center gap-2 font-extrabold text-sm uppercase tracking-wider">
                    <TrendingUp className="h-4 w-4 text-[#8E0E75]" />
                    <span>HORAS SOBRANTES: {formatMinutes(currentCompanyStats.deltaMin)}</span>
                  </div>
                  <p className="text-[11px] text-[#700B5C] mt-0.5 font-light">
                    Se ha superado la cuota pactada de {currentCompany.monthly_hours_quota}h en{' '}
                    {formatMinutes(currentCompanyStats.deltaMin)}.
                  </p>
                </div>
              )}

              {currentCompanyStats.deltaMin === 0 && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-800 animate-in fade-in duration-200">
                  <div className="flex items-center gap-2 font-extrabold text-sm uppercase tracking-wider text-emerald-700">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>CUOTA CUMPLIDA AL MILÍMETRO</span>
                  </div>
                  <p className="text-[11px] text-emerald-600 mt-0.5 font-light">
                    Se han completado exactamente las {currentCompany.monthly_hours_quota}h 00m pactadas
                    para este mes.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Fila de Métricas Clave de la Empresa */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {currentCompany.client_type === 'cuota' ? (
            <>
              <div className="p-4 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0]">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A] block">
                  Cuota Mensual Pactada
                </span>
                <span className="text-xl font-extrabold font-mono text-[#292929] tabular-nums mt-1 block">
                  {currentCompany.monthly_hours_quota}h 00m
                </span>
              </div>
              <div className="p-4 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0]">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A] block">
                  Horas Imputadas a Cuota
                </span>
                <span className="text-xl font-extrabold font-mono text-[#8E0E75] tabular-nums mt-1 block">
                  {formatMinutes(currentCompanyStats.cuotaMin)}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0]">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A] block">
                  Horas Puntuales / Extras
                </span>
                <span className="text-xl font-extrabold font-mono text-[#191654] tabular-nums mt-1 block">
                  {formatMinutes(currentCompanyStats.puntualMin)}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0]">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A] block">
                  Total Trabajo General
                </span>
                <span className="text-xl font-extrabold font-mono text-[#292929] tabular-nums mt-1 block">
                  {formatMinutes(currentCompanyStats.totalMin)}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="p-4 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] sm:col-span-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A] block">
                  Total Horas Puntuales Imputadas
                </span>
                <span className="text-xl font-extrabold font-mono text-[#8E0E75] tabular-nums mt-1 block">
                  {formatMinutes(currentCompanyStats.totalMin)} ({(currentCompanyStats.totalMin / 60).toFixed(2)} hrs)
                </span>
              </div>
              <div className="p-4 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] sm:col-span-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A] block">
                  Nº de Tareas Registradas
                </span>
                <span className="text-xl font-extrabold font-mono text-[#292929] tabular-nums mt-1 block">
                  {companyEntries.length} registros
                </span>
              </div>
            </>
          )}
        </div>

        {/* Equipo Involucrado */}
        <div className="pt-2">
          <h4 className="font-extrabold uppercase tracking-tight text-xs text-[#292929] mb-3">
            EQUIPO ASIGNADO A ESTE CLIENTE ({currentCompanyStats.workers.length} trabajadores)
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {currentCompanyStats.workers.map((w) => (
              <div
                key={w.employee.id}
                className="p-3.5 rounded-xl border border-[#EAE4F5] bg-white shadow-2xs flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <UserAvatar
                    src={w.employee.avatar_url}
                    name={w.employee.full_name}
                    size="sm"
                    className="ring-1 ring-[#D8CFF0]"
                  />
                  <div>
                    <p className="text-xs font-bold text-[#292929]">{w.employee.full_name}</p>
                    <p className="text-[11px] text-[#4A4A4A] font-light">
                      Cuota: {formatMinutes(w.cuotaMin)} | Puntual: {formatMinutes(w.puntualMin)}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs font-extrabold text-[#8E0E75] tabular-nums">
                  {formatMinutes(w.minutes)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Entregables Agendados en TaskFlow */}
      <div className="w-full rounded-2xl border-2 border-[#D0C4EB] bg-white p-6 shadow-md shadow-[#191654]/6 space-y-4">
        <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between pb-3 border-b border-[#EAE4F5] gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-[#F8F6FC] text-[#8E0E75] border border-[#D8CFF0]">
              <CheckSquare className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-extrabold uppercase tracking-tight text-sm text-[#292929] flex items-center gap-2">
                <span>ENTREGABLES AGENDADOS (TASKFLOW):</span>
                <span className="text-[#8E0E75]">PRÓXIMOS 15 DÍAS</span>
              </h4>
              <p className="text-xs text-[#4A4A4A] font-light">
                Tareas y reuniones planificadas para <strong className="text-[#292929]">{currentCompany.name}</strong> con fecha y responsables asignados
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-[#F8F6FC] text-[#8E0E75] border border-[#D8CFF0]">
              {companyUpcomingDeliverables.length}{' '}
              {companyUpcomingDeliverables.length === 1 ? 'entregable' : 'entregables'}
            </span>
            <Link
              href="/apps/taskflow"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-[#D8CFF0] bg-white hover:border-[#8E0E75] text-[#8E0E75] text-xs font-bold transition-all shadow-2xs hover:scale-105"
              title="Abrir la Agenda completa en TaskFlow"
            >
              <span>Abrir Agenda</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Cruce Inteligente de Cuota */}
        {currentCompany.client_type === 'cuota' &&
          (() => {
            const targetMin = (currentCompany.monthly_hours_quota || 0) * 60;
            const remainingMin = Math.max(0, targetMin - currentCompanyStats.cuotaMin);
            const neededMin = Math.round(totalUpcomingEstimatedHours * 60);
            const isOverQuotaRisk = neededMin > remainingMin;
            const gapMin = neededMin - remainingMin;

            return (
              <div
                className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isOverQuotaRisk
                    ? 'bg-amber-50/80 border-amber-300 text-amber-950'
                    : 'bg-emerald-50/80 border-emerald-300 text-emerald-950'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`p-2 rounded-lg shrink-0 ${
                      isOverQuotaRisk ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {isOverQuotaRisk ? (
                      <AlertTriangle className="h-4 w-4" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-bold">
                      {isOverQuotaRisk ? (
                        <span>
                          Riesgo de superar la cuota mensual:{' '}
                          <strong className="text-amber-800">Déficit previsto de {formatMinutes(gapMin)}</strong>
                        </span>
                      ) : (
                        <span>
                          Cuota bajo control:{' '}
                          <strong className="text-emerald-700">Bolsa suficiente</strong> para los entregables previstos
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-[#4A4A4A] mt-0.5">
                      Cuota disponible restante:{' '}
                      <strong className="text-[#8E0E75]">{formatMinutes(remainingMin)}</strong> | Carga
                      estimada agendada (15 días):{' '}
                      <strong className="text-[#292929]">{totalUpcomingEstimatedHours}h</strong> (
                      {companyUpcomingDeliverables.length} entregables).
                    </p>
                  </div>
                </div>

                {isOverQuotaRisk && (
                  <span className="shrink-0 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-md bg-amber-200 text-amber-900 border border-amber-300">
                    Revisar ampliación
                  </span>
                )}
              </div>
            );
          })()}

        {/* Listado de Entregables */}
        {companyUpcomingDeliverables.length === 0 ? (
          <div className="p-8 text-center rounded-xl bg-[#F8F6FC] border border-dashed border-[#D8CFF0] space-y-2">
            <p className="text-xs font-bold text-[#4A4A4A]">
              No hay entregables ni reuniones pendientes agendadas para {currentCompany.name} en los próximos 15 días.
            </p>
            <p className="text-[11px] text-slate-500">
              Planifica nuevas tareas en la Agenda para asignar responsables y estimar tiempos.
            </p>
            <div className="pt-1">
              <Link
                href="/apps/taskflow"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8E0E75] text-white text-xs font-bold hover:bg-[#700B5C] transition-all shadow-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Crear Tarea en TaskFlow</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {companyUpcomingDeliverables.map((task) => {
              const dateInfo = formatDeliverableDate(task.date);
              return (
                <div
                  key={task.id}
                  className="p-3.5 rounded-xl border border-[#D8CFF0] bg-white hover:border-[#8E0E75] hover:shadow-xs transition-all flex flex-col justify-between space-y-3 group"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${
                        dateInfo.isPast
                          ? 'bg-rose-50 text-rose-700 border-rose-300'
                          : dateInfo.isToday
                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                            : 'bg-[#F8F6FC] text-[#8E0E75] border-[#D8CFF0]'
                      }`}
                    >
                      {dateInfo.relative} · {dateInfo.label}
                    </span>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                        task.type === 'meeting'
                          ? 'bg-purple-100 text-[#8E0E75] border border-purple-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                      }`}
                    >
                      {task.type === 'meeting' ? 'Reunión' : 'Entregable'}
                    </span>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <div
                      className="w-1.5 self-stretch rounded-full shrink-0 min-h-[1.5rem]"
                      style={{ backgroundColor: task.customColor || '#8E0E75' }}
                    />
                    <div className="min-w-0 flex-1">
                      <h5 className="font-bold text-xs text-[#292929] group-hover:text-[#8E0E75] transition-colors leading-snug">
                        {task.title}
                      </h5>
                      {task.description && (
                        <p className="text-[11px] text-[#4A4A4A] line-clamp-1 mt-0.5">
                          {task.description}
                        </p>
                      )}
                      {task.startTime && (
                        <p className="text-[10px] text-[#8E0E75] font-bold mt-1">
                          Horario: {task.startTime}
                          {task.endTime ? ` - ${task.endTime}` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#F0EBF8] text-[11px]">
                    <div className="flex items-center gap-1.5 text-[#4A4A4A] truncate max-w-[65%]">
                      <Users className="h-3.5 w-3.5 text-[#8E0E75] shrink-0" />
                      <span className="truncate font-semibold text-[#292929]">
                        {task.assignees && task.assignees.length > 0
                          ? task.assignees.join(', ')
                          : 'Sin asignar'}
                      </span>
                    </div>

                    {task.estimatedHours ? (
                      <span className="font-mono font-bold text-[#8E0E75] bg-[#F8F6FC] px-1.5 py-0.5 rounded-md border border-[#D8CFF0] text-[10px]">
                        {task.estimatedHours}h est.
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400">Sin estimación</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Listado Cronológico de Tareas para este Cliente */}
      <div className="w-full rounded-2xl border-2 border-[#D0C4EB] bg-white overflow-hidden shadow-md shadow-[#191654]/6">
        <div className="px-6 py-4 bg-[#F8F6FC] border-b border-[#EAE4F5] flex items-center justify-between">
          <div>
            <h4 className="font-extrabold uppercase tracking-tight text-sm text-[#292929]">
              REGISTRO DETALLADO DE ACTIVIDADES ({companyEntries.length} tareas)
            </h4>
            <p className="text-xs text-[#4A4A4A] font-light">
              Tareas imputadas por los empleados para {currentCompany.name}
            </p>
          </div>
        </div>

        {companyEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#4A4A4A]">
            No hay actividades registradas para esta empresa en el período seleccionado.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8F6FC] text-[#292929] font-extrabold uppercase tracking-wider border-b border-[#D8CFF0]">
                <tr>
                  <th className="px-6 py-3.5">Fecha</th>
                  <th className="px-6 py-3.5">Responsable</th>
                  <th className="px-6 py-3.5 text-center">Tipo Imputación</th>
                  <th className="px-6 py-3.5">Descripción de la Tarea</th>
                  <th className="px-6 py-3.5 text-right">Duración</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4F5]">
                {companyEntries.map((e) => (
                  <tr key={e.id} className="hover:bg-[#F8F6FC]/60 transition-colors">
                    <td className="px-6 py-3.5 font-mono text-[#4A4A4A] whitespace-nowrap">
                      {e.work_date}
                    </td>
                    <td className="px-6 py-3.5 font-bold text-[#292929] whitespace-nowrap">
                      {e.profile?.full_name || 'Desconocido'}
                    </td>
                    <td className="px-6 py-3.5 text-center whitespace-nowrap">
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wider border ${
                          e.compute_type === 'cuota'
                            ? 'bg-[#8E0E75]/10 text-[#8E0E75] border-[#8E0E75]/30'
                            : 'bg-[#191654]/10 text-[#191654] border-[#191654]/30'
                        }`}
                      >
                        {e.compute_type === 'cuota' ? 'Horas de Cuota' : 'Puntual / Extra'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-[#4A4A4A]">
                      {e.description || <span className="text-slate-400 italic">Sin descripción</span>}
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono font-extrabold text-[#8E0E75] whitespace-nowrap text-sm">
                      {formatMinutes(e.duration_minutes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
