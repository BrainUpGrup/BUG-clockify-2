'use client';

import React from 'react';
import { Company, Profile, TimeEntry } from '@/types/database';
import { formatMinutes } from '@/lib/utils';
import { CompanyLogo } from '@/components/ui/company-logo';
import { UserAvatar } from '@/components/ui/user-avatar';
import { EmployeeStatsData } from './report-helpers';

interface EmployeeStatsViewProps {
  currentEmployee: Profile | undefined;
  currentEmployeeStats: EmployeeStatsData | null;
  employeeEntries: TimeEntry[];
  companies: Company[];
  monthName: string;
  selectedYear: number;
}

export function EmployeeStatsView({
  currentEmployee,
  currentEmployeeStats,
  employeeEntries,
  companies,
  monthName,
  selectedYear,
}: EmployeeStatsViewProps) {
  if (!currentEmployee || !currentEmployeeStats) {
    return (
      <div className="w-full p-12 text-center text-xs text-[#4A4A4A] bg-white rounded-2xl border border-[#D8CFF0]">
        No hay empleados registrados para mostrar estadísticas. Comparte el enlace de registro desde la pestaña &quot;Gestión de Usuarios&quot;.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Ficha Individual del Trabajador */}
      <div className="w-full rounded-2xl border-2 border-[#D0C4EB] bg-white p-6 shadow-md shadow-[#191654]/6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-[#EAE4F5] gap-3">
          <div className="flex items-center gap-3">
            <UserAvatar
              src={currentEmployee.avatar_url}
              name={currentEmployee.full_name}
              size="lg"
              className="shadow-sm ring-2 ring-[#8E0E75]/30"
            />
            <div>
              <h3 className="text-lg font-extrabold uppercase tracking-tight text-[#292929]">
                {currentEmployee.full_name}
              </h3>
              <p className="text-xs text-[#4A4A4A] font-mono">{currentEmployee.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-3 py-1 rounded-lg bg-[#F8F6FC] border border-[#D8CFF0] text-[#8E0E75] text-xs font-extrabold uppercase tracking-wider">
              {currentEmployee.role === 'coordinator' ? 'Coordinador' : 'Trabajador'}
            </span>
            <span className="text-xs text-[#4A4A4A]">
              Período:{' '}
              <span className="font-bold text-[#292929]">
                {monthName} {selectedYear}
              </span>
            </span>
          </div>
        </div>

        {/* KPIs del Empleado */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0]">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A] block">
              Total Horas Registradas
            </span>
            <span className="text-2xl font-extrabold font-mono text-[#8E0E75] tabular-nums mt-1 block">
              {formatMinutes(currentEmployeeStats.totalMin)}
            </span>
            <span className="text-[11px] text-[#4A4A4A] mt-0.5 block font-light">
              {(currentEmployeeStats.totalMin / 60).toFixed(1)} hrs en {employeeEntries.length} tareas
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0]">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A] block">
              Dedicación a Clientes Cuota
            </span>
            <span className="text-2xl font-extrabold font-mono text-[#191654] tabular-nums mt-1 block">
              {formatMinutes(currentEmployeeStats.cuotaMin)}
            </span>
            <span className="text-[11px] text-[#4A4A4A] mt-0.5 block font-light">
              {currentEmployeeStats.totalMin > 0
                ? ((currentEmployeeStats.cuotaMin / currentEmployeeStats.totalMin) * 100).toFixed(0)
                : 0}
              % del tiempo del trabajador
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0]">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A] block">
              Dedicación a Trabajos Puntuales
            </span>
            <span className="text-2xl font-extrabold font-mono text-[#8E0E75] tabular-nums mt-1 block">
              {formatMinutes(currentEmployeeStats.puntualMin)}
            </span>
            <span className="text-[11px] text-[#4A4A4A] mt-0.5 block font-light">
              {currentEmployeeStats.totalMin > 0
                ? ((currentEmployeeStats.puntualMin / currentEmployeeStats.totalMin) * 100).toFixed(0)
                : 0}
              % del tiempo del trabajador
            </span>
          </div>
        </div>

        {/* Desglose de Clientes */}
        <div className="pt-2">
          <h4 className="font-extrabold uppercase tracking-tight text-xs text-[#292929] mb-3">
            DISTRIBUCIÓN DEL TIEMPO POR CLIENTE ({currentEmployeeStats.companyBreakdown.length} empresas)
          </h4>
          <div className="space-y-2">
            {currentEmployeeStats.companyBreakdown.map((item, idx) => {
              const percent =
                currentEmployeeStats.totalMin > 0
                  ? (item.minutes / currentEmployeeStats.totalMin) * 100
                  : 0;
              const compObj = companies.find((c) => c.name === item.companyName);

              return (
                <div key={idx} className="p-3.5 rounded-xl border border-[#EAE4F5] bg-white shadow-2xs">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <div className="flex items-center gap-2">
                      <CompanyLogo company={compObj} size="xs" />
                      <span className="font-bold text-[#292929]">{item.companyName}</span>
                      <span className="text-[11px] text-[#4A4A4A]">
                        ({item.isCuota ? 'Cliente Cuota' : 'Puntual'})
                      </span>
                    </div>
                    <span className="font-mono font-bold text-[#8E0E75]">
                      {formatMinutes(item.minutes)} ({percent.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#191654] to-[#8E0E75]"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Listado de Tareas del Empleado */}
      <div className="w-full rounded-2xl border-2 border-[#D0C4EB] bg-white overflow-hidden shadow-md shadow-[#191654]/6">
        <div className="px-6 py-4 bg-[#F8F6FC] border-b border-[#EAE4F5] flex items-center justify-between">
          <div>
            <h4 className="font-extrabold uppercase tracking-tight text-sm text-[#292929]">
              HISTORIAL DE ACTIVIDAD ({employeeEntries.length} registros)
            </h4>
            <p className="text-xs text-[#4A4A4A] font-light">
              Registro detallado de horas trabajadas por {currentEmployee.full_name}
            </p>
          </div>
        </div>

        {employeeEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#4A4A4A]">
            No hay horas registradas para este empleado en el período seleccionado.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8F6FC] text-[#292929] font-extrabold uppercase tracking-wider border-b border-[#D8CFF0]">
                <tr>
                  <th className="px-6 py-3.5">Fecha</th>
                  <th className="px-6 py-3.5">Empresa / Cliente</th>
                  <th className="px-6 py-3.5 text-center">Tipo Imputación</th>
                  <th className="px-6 py-3.5">Descripción de la Tarea</th>
                  <th className="px-6 py-3.5 text-right">Duración</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4F5]">
                {employeeEntries.map((e) => (
                  <tr key={e.id} className="hover:bg-[#F8F6FC]/60 transition-colors">
                    <td className="px-6 py-3.5 font-mono text-[#4A4A4A] whitespace-nowrap">
                      {e.work_date}
                    </td>
                    <td className="px-6 py-3.5 font-bold text-[#292929] whitespace-nowrap">
                      {e.company?.name || 'General'}
                    </td>
                    <td className="px-6 py-3.5 text-center whitespace-nowrap">
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wider border ${
                          e.compute_type === 'cuota'
                            ? 'bg-[#8E0E75]/10 text-[#8E0E75] border-[#8E0E75]/30'
                            : 'bg-[#191654]/10 text-[#191654] border-[#191654]/30'
                        }`}
                      >
                        {e.compute_type === 'cuota' ? 'Horas de Cuota' : 'Puntual'}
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
