'use client';

import React, { useState, useMemo, useEffect } from 'react';
import dynamic from 'next/dynamic';
import {
  Users,
  Building2,
  Calendar,
  Search,
  BarChart3,
} from 'lucide-react';
import { Company, Profile, TimeEntry } from '@/types/database';
import { CompanyLogo } from '@/components/ui/company-logo';
import { useLogoTheme } from '@/lib/logo-color';
import { AnimatedDownloadIcon } from '@/components/ui/animated-download-icon';
import { AppSelect } from '@/components/ui/app-select';
import { TaskFlowItem } from '@/lib/calendar-export';
import { getStoredTaskFlowItems, getUpcomingDeliverablesForCompany } from '@/lib/taskflow-data';
import {
  CompanyStatsData,
  EmployeeStatsData,
  GeneralStatsData,
} from './reports/report-helpers';

const ReportViewFallback = () => (
  <div className="w-full p-10 text-center text-xs font-bold uppercase tracking-wider text-[#8E0E75] bg-white rounded-2xl border-2 border-[#D8CFF0]">
    Cargando vista de estadísticas...
  </div>
);

const GeneralStatsView = dynamic(
  () => import('./reports/general-stats-view').then((m) => m.GeneralStatsView),
  { loading: ReportViewFallback }
);

const CompanyStatsView = dynamic(
  () => import('./reports/company-stats-view').then((m) => m.CompanyStatsView),
  { loading: ReportViewFallback }
);

const EmployeeStatsView = dynamic(
  () => import('./reports/employee-stats-view').then((m) => m.EmployeeStatsView),
  { loading: ReportViewFallback }
);

interface MonthlyReportsProps {
  entries: TimeEntry[];
  companies: Company[];
  employees: Profile[];
}

const MONTHS = [
  { value: 1, name: 'Enero' },
  { value: 2, name: 'Febrero' },
  { value: 3, name: 'Marzo' },
  { value: 4, name: 'Abril' },
  { value: 5, name: 'Mayo' },
  { value: 6, name: 'Junio' },
  { value: 7, name: 'Julio' },
  { value: 8, name: 'Agosto' },
  { value: 9, name: 'Septiembre' },
  { value: 10, name: 'Octubre' },
  { value: 11, name: 'Noviembre' },
  { value: 12, name: 'Diciembre' },
];

export function MonthlyReports({
  entries,
  companies,
  employees,
}: MonthlyReportsProps) {
  // Pestaña de perspectiva estadística: 'general' | 'company' | 'employee'
  const [statsView, setStatsView] = useState<'general' | 'company' | 'employee'>('general');

  // Sincronización en tiempo real de TaskFlow para interconexión de entregables
  const [taskflowItems, setTaskflowItems] = useState<TaskFlowItem[]>([]);

  useEffect(() => {
    const loadItems = () => {
      setTaskflowItems(getStoredTaskFlowItems());
    };
    loadItems();
    window.addEventListener('storage', loadItems);
    window.addEventListener('bug_taskflow_updated', loadItems);
    return () => {
      window.removeEventListener('storage', loadItems);
      window.removeEventListener('bug_taskflow_updated', loadItems);
    };
  }, []);

  // Estados de carga para Code-Splitting dinámico de exportaciones
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);

  // Filtros temporales
  const currentDate = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(currentDate.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(currentDate.getFullYear());

  // Filtro de empresa específica para la vista por empresa
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>(companies[0]?.id || 'all');

  // Filtro de empleado específico para la vista por empleado
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(employees[0]?.id || 'all');

  // Buscador de tareas / texto
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Nombre del mes para etiquetas y exportaciones
  const monthName = useMemo(() => {
    return MONTHS.find((m) => m.value === selectedMonth)?.name || `Mes ${selectedMonth}`;
  }, [selectedMonth]);

  // Ritmo esperado de consumo de cuota: % de días laborables (L-V) del mes ya transcurridos
  const { isMonthInProgress, expectedPercent } = useMemo(() => {
    const today = new Date();
    const inProgress = today.getFullYear() === selectedYear && today.getMonth() + 1 === selectedMonth;
    if (!inProgress) return { isMonthInProgress: false, expectedPercent: 100 };
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    let total = 0;
    let elapsed = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const wd = new Date(selectedYear, selectedMonth - 1, d).getDay();
      if (wd === 0 || wd === 6) continue;
      total++;
      if (d <= today.getDate()) elapsed++;
    }
    return { isMonthInProgress: true, expectedPercent: total ? (elapsed / total) * 100 : 100 };
  }, [selectedMonth, selectedYear]);

  // Entradas de tiempo filtradas por el mes y año seleccionados
  const monthEntries = useMemo(() => {
    const monthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
    return entries.filter((e) => e.work_date.startsWith(monthPrefix));
  }, [entries, selectedMonth, selectedYear]);

  // Cálculos globales de la agencia para el mes
  const generalStats = useMemo<GeneralStatsData>(() => {
    const totalMinutes = monthEntries.reduce((sum, e) => sum + e.duration_minutes, 0);
    const cuotaMinutes = monthEntries
      .filter((e) => e.compute_type === 'cuota')
      .reduce((sum, e) => sum + e.duration_minutes, 0);
    const puntualMinutes = monthEntries
      .filter((e) => e.compute_type === 'puntual')
      .reduce((sum, e) => sum + e.duration_minutes, 0);

    const cuotaCompanies = companies.filter((c) => c.client_type === 'cuota');
    let faltanCount = 0;
    let sobranCount = 0;
    let exactoCount = 0;

    const quotasBreakdown = cuotaCompanies.map((company) => {
      const compEntries = monthEntries.filter((e) => e.company_id === company.id);
      const compCuotaMin = compEntries
        .filter((e) => e.compute_type === 'cuota')
        .reduce((sum, e) => sum + e.duration_minutes, 0);
      const compPuntualMin = compEntries
        .filter((e) => e.compute_type === 'puntual')
        .reduce((sum, e) => sum + e.duration_minutes, 0);
      const targetMin = (company.monthly_hours_quota || 0) * 60;
      const deltaMin = compCuotaMin - targetMin;

      const percentDone = targetMin > 0 ? (compCuotaMin / targetMin) * 100 : 0;
      const onPace = isMonthInProgress && percentDone >= expectedPercent - 10;

      if (deltaMin < 0 && !onPace) faltanCount++;
      else if (deltaMin > 0) sobranCount++;
      else if (deltaMin === 0) exactoCount++;

      return {
        company,
        targetMin,
        cuotaMin: compCuotaMin,
        puntualMin: compPuntualMin,
        totalMin: compCuotaMin + compPuntualMin,
        deltaMin,
        percent: targetMin > 0 ? (compCuotaMin / targetMin) * 100 : 0,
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
  }, [monthEntries, companies, isMonthInProgress, expectedPercent]);

  // Empresa seleccionada actualmente
  const currentCompany = useMemo(() => {
    return companies.find((c) => c.id === selectedCompanyId) || companies[0];
  }, [companies, selectedCompanyId]);
  const selectedCompanyTheme = useLogoTheme(currentCompany?.logo_url);

  // Entradas de la empresa seleccionada
  const companyEntries = useMemo(() => {
    if (!currentCompany) return [];
    return monthEntries.filter((e) => e.company_id === currentCompany.id);
  }, [monthEntries, currentCompany]);

  // Estadísticas de la empresa seleccionada
  const currentCompanyStats = useMemo<CompanyStatsData | null>(() => {
    if (!currentCompany) return null;
    const cuotaMin = companyEntries
      .filter((e) => e.compute_type === 'cuota')
      .reduce((sum, e) => sum + e.duration_minutes, 0);
    const puntualMin = companyEntries
      .filter((e) => e.compute_type === 'puntual')
      .reduce((sum, e) => sum + e.duration_minutes, 0);
    const targetMin = (currentCompany.monthly_hours_quota || 0) * 60;
    const deltaMin = cuotaMin - targetMin;

    const empMap = new Map<string, { employee: Profile; minutes: number; cuotaMin: number; puntualMin: number }>();
    companyEntries.forEach((e) => {
      const emp = e.profile || employees.find((p) => p.id === e.user_id);
      if (!emp) return;
      if (!empMap.has(emp.id)) {
        empMap.set(emp.id, { employee: emp, minutes: 0, cuotaMin: 0, puntualMin: 0 });
      }
      const item = empMap.get(emp.id)!;
      item.minutes += e.duration_minutes;
      if (e.compute_type === 'cuota') item.cuotaMin += e.duration_minutes;
      else item.puntualMin += e.duration_minutes;
    });

    return {
      cuotaMin,
      puntualMin,
      totalMin: cuotaMin + puntualMin,
      targetMin,
      deltaMin,
      workers: Array.from(empMap.values()),
    };
  }, [currentCompany, companyEntries, employees]);

  // Entregables agendados en TaskFlow para este cliente en los próximos 15 días
  const companyUpcomingDeliverables = useMemo(() => {
    if (!currentCompany || !taskflowItems.length) return [];
    return getUpcomingDeliverablesForCompany(
      taskflowItems,
      currentCompany.id,
      currentCompany.name,
      15
    );
  }, [currentCompany, taskflowItems]);

  const totalUpcomingEstimatedHours = useMemo(() => {
    return companyUpcomingDeliverables.reduce((acc, it) => acc + (it.estimatedHours || 0), 0);
  }, [companyUpcomingDeliverables]);

  // Empleado seleccionado actualmente
  const currentEmployee = useMemo(() => {
    return employees.find((e) => e.id === selectedEmployeeId) || employees[0];
  }, [employees, selectedEmployeeId]);

  const employeeEntries = useMemo(() => {
    if (!currentEmployee) return [];
    return monthEntries.filter((e) => e.user_id === currentEmployee.id);
  }, [monthEntries, currentEmployee]);

  const currentEmployeeStats = useMemo<EmployeeStatsData | null>(() => {
    if (!currentEmployee) return null;
    const totalMin = employeeEntries.reduce((sum, e) => sum + e.duration_minutes, 0);
    const cuotaMin = employeeEntries
      .filter((e) => e.compute_type === 'cuota')
      .reduce((sum, e) => sum + e.duration_minutes, 0);
    const puntualMin = employeeEntries
      .filter((e) => e.compute_type === 'puntual')
      .reduce((sum, e) => sum + e.duration_minutes, 0);

    const compMap = new Map<string, { companyName: string; isCuota: boolean; minutes: number }>();
    employeeEntries.forEach((e) => {
      const comp = e.company || companies.find((c) => c.id === e.company_id);
      const name = comp?.name || 'General';
      const isCuota = comp?.client_type === 'cuota';
      if (!compMap.has(name)) {
        compMap.set(name, { companyName: name, isCuota, minutes: 0 });
      }
      compMap.get(name)!.minutes += e.duration_minutes;
    });

    return {
      totalMin,
      cuotaMin,
      puntualMin,
      companyBreakdown: Array.from(compMap.values()).sort((a, b) => b.minutes - a.minutes),
    };
  }, [currentEmployee, employeeEntries, companies]);

  // Handlers de exportación con Code-Splitting dinámico (0 KB de jsPDF/XLSX en la carga inicial)
  const handleExportPDF = async () => {
    setIsExportingPdf(true);
    try {
      const {
        exportGeneralReportToPDF,
        exportCompanyReportToPDF,
        exportEmployeeReportToPDF,
      } = await import('@/lib/export-reports');

      if (statsView === 'general') {
        await exportGeneralReportToPDF({
          monthName,
          year: selectedYear,
          companies,
          employees,
          entries: monthEntries,
        });
      } else if (statsView === 'company' && currentCompany) {
        await exportCompanyReportToPDF(currentCompany, {
          monthName,
          year: selectedYear,
          entries: monthEntries,
        });
      } else if (statsView === 'employee' && currentEmployee) {
        await exportEmployeeReportToPDF(currentEmployee, {
          monthName,
          year: selectedYear,
          entries: monthEntries,
          companies,
        });
      }
    } catch (err) {
      console.error('Error generando PDF:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    try {
      const {
        exportGeneralReportToExcel,
        exportCompanyReportToExcel,
        exportEmployeeReportToExcel,
      } = await import('@/lib/export-reports');

      if (statsView === 'general') {
        await exportGeneralReportToExcel({
          monthName,
          year: selectedYear,
          companies,
          employees,
          entries: monthEntries,
        });
      } else if (statsView === 'company' && currentCompany) {
        await exportCompanyReportToExcel(currentCompany, {
          monthName,
          year: selectedYear,
          entries: monthEntries,
        });
      } else if (statsView === 'employee' && currentEmployee) {
        await exportEmployeeReportToExcel(currentEmployee, {
          monthName,
          year: selectedYear,
          entries: monthEntries,
        });
      }
    } catch (err) {
      console.error('Error generando Excel:', err);
    } finally {
      setIsExportingExcel(false);
    }
  };

  return (
    <div className="w-full space-y-6">
      {/* Panel Superior: Selector de Perspectiva Estadística y Filtros de Fecha */}
      <div className="w-full rounded-2xl border-2 border-[#D0C4EB] bg-white p-5 shadow-md shadow-[#191654]/6">
        <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between pb-4 mb-4 border-b border-[#EAE4F5] gap-4">
          {/* Pestañas de las 3 Perspectivas de Estadísticas */}
          <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-[#F8F6FC] border-2 border-[#D8CFF0] shadow-2xs">
            <button
              type="button"
              onClick={() => setStatsView('general')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm uppercase tracking-tight font-extrabold transition-all cursor-pointer ${
                statsView === 'general'
                  ? 'bg-[#8E0E75] text-white shadow-sm'
                  : 'text-[#4A4A4A] hover:text-[#8E0E75]'
              }`}
            >
              <BarChart3 className="h-4 w-4" />
              <span>Estadísticas Generales</span>
            </button>
            <button
              type="button"
              onClick={() => setStatsView('company')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm uppercase tracking-tight font-extrabold transition-all cursor-pointer ${
                statsView === 'company'
                  ? 'bg-[#8E0E75] text-white shadow-sm'
                  : 'text-[#4A4A4A] hover:text-[#8E0E75]'
              }`}
            >
              <Building2 className="h-4 w-4" />
              <span>Por Empresa / Cliente</span>
            </button>
            <button
              type="button"
              onClick={() => setStatsView('employee')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm uppercase tracking-tight font-extrabold transition-all cursor-pointer ${
                statsView === 'employee'
                  ? 'bg-[#8E0E75] text-white shadow-sm'
                  : 'text-[#4A4A4A] hover:text-[#8E0E75]'
              }`}
            >
              <Users className="h-4 w-4" />
              <span>Por Empleado</span>
            </button>
          </div>

          {/* Botones de Exportación Personalizados por Vista */}
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap shrink-0">
            <button
              type="button"
              onClick={handleExportPDF}
              disabled={isExportingPdf}
              className="group/download flex items-center gap-2 px-5 py-2.5 rounded-xl border-2 border-[#8E0E75] bg-white text-[#8E0E75] text-xs sm:text-sm font-extrabold uppercase tracking-tight hover:bg-[#8E0E75] hover:text-white active:scale-95 shadow-sm hover:shadow-md hover:scale-105 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              title="Descargar informe en plantilla PDF nativa con gráficos"
            >
              {isExportingPdf ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#8E0E75] border-t-transparent" />
              ) : (
                <AnimatedDownloadIcon className="h-4 w-4" />
              )}
              <span>
                {isExportingPdf
                  ? 'Generando...'
                  : statsView === 'general'
                  ? 'PDF General'
                  : statsView === 'company'
                  ? 'PDF Cliente'
                  : 'PDF Empleado'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExportingExcel}
              className="group/download flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3BB54A] text-white text-xs sm:text-sm font-extrabold uppercase tracking-tight hover:bg-[#32993E] active:scale-95 shadow-md shadow-[#3BB54A]/30 hover:shadow-lg hover:scale-105 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              title="Descargar plantilla Excel estructurada con sentido humano"
            >
              {isExportingExcel ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                <AnimatedDownloadIcon className="h-4 w-4" />
              )}
              <span>
                {isExportingExcel
                  ? 'Generando...'
                  : statsView === 'general'
                  ? 'Excel General'
                  : statsView === 'company'
                  ? 'Excel Cliente'
                  : 'Excel Empleado'}
              </span>
            </button>
          </div>
        </div>

        {/* Fila de Filtros Dinámicos con AppSelect Nativo */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-tight text-[#292929] mb-1.5">
              Mes
            </label>
            <AppSelect
              value={String(selectedMonth)}
              onChange={(val) => setSelectedMonth(Number(val))}
              options={MONTHS.map((m) => ({
                value: String(m.value),
                label: m.name,
              }))}
              icon={<Calendar className="h-4 w-4" />}
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-tight text-[#292929] mb-1.5">
              Año
            </label>
            <AppSelect
              value={String(selectedYear)}
              onChange={(val) => setSelectedYear(Number(val))}
              options={[2024, 2025, 2026, 2027, 2028].map((y) => ({
                value: String(y),
                label: String(y),
              }))}
              icon={<Calendar className="h-4 w-4" />}
            />
          </div>

          {statsView === 'company' && (
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-tight text-[#292929] mb-1.5">
                Seleccionar Empresa / Cliente
              </label>
              <AppSelect
                value={selectedCompanyId}
                onChange={(val) => setSelectedCompanyId(val)}
                options={companies.map((c) => ({
                  value: c.id,
                  label: `${c.name} (${c.client_type === 'cuota' ? `Cuota ${c.monthly_hours_quota}h` : 'Puntual'})`,
                  icon: <CompanyLogo company={c} size="sm" />,
                }))}
                icon={!selectedCompanyId ? <Building2 className="h-4 w-4" /> : undefined}
              />
            </div>
          )}

          {statsView === 'employee' && (
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-tight text-[#292929] mb-1.5">
                Seleccionar Empleado
              </label>
              <AppSelect
                value={selectedEmployeeId}
                onChange={(val) => setSelectedEmployeeId(val)}
                options={employees.map((emp) => ({
                  value: emp.id,
                  label: `${emp.full_name} (${emp.role === 'coordinator' ? 'Coordinador' : 'Trabajador'})`,
                }))}
                icon={<Users className="h-4 w-4" />}
              />
            </div>
          )}

          {statsView === 'general' && (
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-tight text-[#292929] mb-1.5">
                Búsqueda Rápida en Tareas
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar texto en descripciones..."
                  className="w-full px-4 py-2.5 pl-9 rounded-xl border border-[#D8CFF0] bg-white text-xs text-[#292929] placeholder:text-slate-400 focus:border-[#8E0E75] outline-none"
                />
                <Search className="h-4 w-4 text-[#8E0E75] absolute left-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Subvistas cargadas bajo demanda */}
      {statsView === 'general' && (
        <GeneralStatsView
          generalStats={generalStats}
          monthEntries={monthEntries}
          companies={companies}
          monthName={monthName}
          selectedMonth={selectedMonth}
          selectedYear={selectedYear}
          isMonthInProgress={isMonthInProgress}
          expectedPercent={expectedPercent}
        />
      )}

      {statsView === 'company' && (
        <CompanyStatsView
          currentCompany={currentCompany}
          currentCompanyStats={currentCompanyStats}
          selectedCompanyTheme={selectedCompanyTheme}
          companyEntries={companyEntries}
          companyUpcomingDeliverables={companyUpcomingDeliverables}
          totalUpcomingEstimatedHours={totalUpcomingEstimatedHours}
          monthName={monthName}
          selectedYear={selectedYear}
          isMonthInProgress={isMonthInProgress}
          expectedPercent={expectedPercent}
        />
      )}

      {statsView === 'employee' && (
        <EmployeeStatsView
          currentEmployee={currentEmployee}
          currentEmployeeStats={currentEmployeeStats}
          employeeEntries={employeeEntries}
          companies={companies}
          monthName={monthName}
          selectedYear={selectedYear}
        />
      )}
    </div>
  );
}
