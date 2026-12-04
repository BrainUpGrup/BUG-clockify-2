'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { 
  FileSpreadsheet, 
  FileText, 
  Users, 
  Building2, 
  Calendar, 
  Search,
  BarChart3,
  Clock,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  Briefcase,
  Layers,
  ArrowRight,
  CheckSquare,
  ExternalLink,
  Plus
} from 'lucide-react';
import { Company, Profile, TimeEntry } from '@/types/database';
import { formatMinutes } from '@/lib/utils';
import { CompanyLogo } from '@/components/ui/company-logo';
import { UserAvatar } from '@/components/ui/user-avatar';
import { useLogoTheme } from '@/lib/logo-color';
import { AnimatedDownloadIcon } from '@/components/ui/animated-download-icon';
import { AppSelect } from '@/components/ui/app-select';
import { TaskFlowItem } from '@/lib/calendar-export';
import { getStoredTaskFlowItems, getUpcomingDeliverablesForCompany } from '@/lib/taskflow-data';

function formatDeliverableDate(dateStr: string): { label: string; relative: string; isPast: boolean; isToday: boolean } {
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

interface QuotaPhaseInfo {
  label: string;
  detail: string;
  badgeClass: string;
  textClass: string;
  icon: 'perfect' | 'pace' | 'alert' | 'over';
}

function getQuotaPhaseInfo(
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
  const generalStats = useMemo(() => {
    const totalMinutes = monthEntries.reduce((sum, e) => sum + e.duration_minutes, 0);
    const cuotaMinutes = monthEntries
      .filter((e) => e.compute_type === 'cuota')
      .reduce((sum, e) => sum + e.duration_minutes, 0);
    const puntualMinutes = monthEntries
      .filter((e) => e.compute_type === 'puntual')
      .reduce((sum, e) => sum + e.duration_minutes, 0);

    // Estado de cuotas de empresas cliente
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
  const currentCompanyStats = useMemo(() => {
    if (!currentCompany) return null;
    const cuotaMin = companyEntries
      .filter((e) => e.compute_type === 'cuota')
      .reduce((sum, e) => sum + e.duration_minutes, 0);
    const puntualMin = companyEntries
      .filter((e) => e.compute_type === 'puntual')
      .reduce((sum, e) => sum + e.duration_minutes, 0);
    const targetMin = (currentCompany.monthly_hours_quota || 0) * 60;
    const deltaMin = cuotaMin - targetMin;

    // Empleados que han participado en esta empresa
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

  // Suma de horas estimadas en los entregables agendados
  const totalUpcomingEstimatedHours = useMemo(() => {
    return companyUpcomingDeliverables.reduce((acc, it) => acc + (it.estimatedHours || 0), 0);
  }, [companyUpcomingDeliverables]);

  // Empleado seleccionado actualmente
  const currentEmployee = useMemo(() => {
    return employees.find((e) => e.id === selectedEmployeeId) || employees[0];
  }, [employees, selectedEmployeeId]);

  // Entradas del empleado seleccionado
  const employeeEntries = useMemo(() => {
    if (!currentEmployee) return [];
    return monthEntries.filter((e) => e.user_id === currentEmployee.id);
  }, [monthEntries, currentEmployee]);

  // Estadísticas del empleado seleccionado
  const currentEmployeeStats = useMemo(() => {
    if (!currentEmployee) return null;
    const totalMin = employeeEntries.reduce((sum, e) => sum + e.duration_minutes, 0);
    const cuotaMin = employeeEntries
      .filter((e) => e.compute_type === 'cuota')
      .reduce((sum, e) => sum + e.duration_minutes, 0);
    const puntualMin = employeeEntries
      .filter((e) => e.compute_type === 'puntual')
      .reduce((sum, e) => sum + e.duration_minutes, 0);

    // Empresas para las que ha trabajado el empleado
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
        exportGeneralReportToExcel({
          monthName,
          year: selectedYear,
          companies,
          employees,
          entries: monthEntries,
        });
      } else if (statsView === 'company' && currentCompany) {
        exportCompanyReportToExcel(currentCompany, {
          monthName,
          year: selectedYear,
          entries: monthEntries,
        });
      } else if (statsView === 'employee' && currentEmployee) {
        exportEmployeeReportToExcel(currentEmployee, {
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

          {/* Botones de Exportación Personalizados por Vista (Grandes y Visuales) */}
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
          {/* Selector de Mes */}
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

          {/* Selector de Año */}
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

          {/* Selector condicional: Empresa si estamos en 'company', o Empleado si estamos en 'employee' */}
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

      {/* ========================================================================= */}
      {/* VISTA 1: ESTADÍSTICAS GENERALES                                           */}
      {/* ========================================================================= */}
      {statsView === 'general' && (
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
                <span className="text-red-600 font-extrabold">{generalStats.faltanCount} {isMonthInProgress ? 'retrasadas' : 'con faltantes'}</span> |{' '}
                <span className="text-[#8E0E75] font-bold">{generalStats.sobranCount} con sobrantes</span>
              </p>
            </div>
          </div>

          {/* Gráfico y Panel de Seguimiento de Cuotas con Alertas de Horas Faltantes / Sobrantes */}
          <div className="w-full rounded-2xl border-2 border-[#D0C4EB] bg-white p-6 shadow-md shadow-[#191654]/6 space-y-4">
            <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between pb-3 border-b border-[#EAE4F5] gap-3">
              <div>
                <h3 className="font-extrabold uppercase tracking-tight text-sm text-[#292929] flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#8E0E75]" />
                  <span>SEGUIMIENTO DE CUOTAS: <span className="text-[#8E0E75]">HORAS FALTANTES Y SOBRANTES</span></span>
                </h3>
                <p className="text-xs text-[#4A4A4A] font-light">
                  Supervisión al milímetro de clientes cuota en {monthName} {selectedYear}
                </p>
              </div>

              {/* Leyenda de colores: Rojo (Faltante), Amarillo (En Proceso), Verde (Exacto), Lila (Cuota) */}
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
                            Trabajo general total: <span className="font-bold text-[#8E0E75]">{formatMinutes(item.totalMin)}</span>{' '}
                            {item.puntualMin > 0 && `(incluye ${formatMinutes(item.puntualMin)} puntuales fuera de cuota)`}
                          </p>
                        </div>
                      </div>

                      {/* Badge según fase de consumo/rentabilidad (verde = rentable -> rojo = pasados) */}
                      <div className="shrink-0">
                        <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-extrabold uppercase tracking-tight badge-pop ${phase.badgeClass}`}>
                          {phase.icon === 'perfect' && <CheckCircle2 className="h-3.5 w-3.5" />}
                          {phase.icon === 'pace' && <Clock className="h-3.5 w-3.5" />}
                          {phase.icon === 'alert' && <AlertTriangle className="h-3.5 w-3.5" />}
                          {phase.icon === 'over' && <TrendingUp className="h-3.5 w-3.5" />}
                          <span>{phase.label} · {phase.detail}</span>
                        </div>
                      </div>
                    </div>

                    {/* Barra de Progreso Visual de Verde (0%) a Rojo (100%+) */}
                    <div className="space-y-1">
                      <div className="w-full h-3 rounded-full bg-slate-200 overflow-hidden relative flex">
                        {/* Marca del ritmo esperado a fecha de hoy (solo mes en curso) */}
                        {isMonthInProgress && (
                          <div
                            className="absolute top-0 bottom-0 w-0.5 bg-[#191654] z-10"
                            style={{ left: `${expectedPercent}%` }}
                            title={`Ritmo esperado hoy: ${expectedPercent.toFixed(0)}%`}
                          />
                        )}
                        {/* Segmento de cuota consumida con degradado continuo verde -> amarillo -> naranja -> rojo */}
                        <div
                          className="h-full transition-all duration-500 rounded-l-full"
                          style={{
                            width: `${Math.min(item.percent, 100)}%`,
                            background: isSobran
                              ? '#DC2626'
                              : 'linear-gradient(90deg, #10B981 0%, #84CC16 30%, #F59E0B 60%, #EA580C 82%, #DC2626 100%)',
                          }}
                        />
                        {/* Segmento extra en rojo oscuro si se ha superado el 100% */}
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
                          {isMonthInProgress && `Esperado hoy: ${formatMinutes(Math.round((item.targetMin * expectedPercent) / 100))} · `}
                          Objetivo: {targetHours}h 00m
                        </span>
                      </div>
                    </div>
                  </div>
                );
              }))}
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
                  }))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VISTA 2: ESTADÍSTICAS POR EMPRESA / CLIENTE                               */}
      {/* ========================================================================= */}
      {statsView === 'company' && currentCompany && currentCompanyStats && (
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
                  <CompanyLogo company={currentCompany} size="md" interactive welcomeTrigger className="h-full w-full" />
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
                      Período: <span className="font-bold text-[#292929]">{monthName} {selectedYear}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Banner de Estado de Cuota con Horas Faltantes (Rojo) o Al Milímetro (Verde) */}
              {currentCompany.client_type === 'cuota' && (
                <div className="shrink-0">
                  {currentCompanyStats.deltaMin < 0 && (() => {
                    const targetMin = (currentCompany.monthly_hours_quota || 0) * 60;
                    const done = targetMin + currentCompanyStats.deltaMin;
                    const onPace = isMonthInProgress && targetMin > 0 && (done / targetMin) * 100 >= expectedPercent - 10;
                    const pct = targetMin > 0 ? Math.min(100, Math.round((done / targetMin) * 100)) : 0;
                    return (
                      <div className={`p-3.5 rounded-xl border-2 space-y-2 animate-in fade-in duration-200 ${onPace ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-red-50 border-red-300 text-red-800'}`}>
                        <div className={`flex items-center gap-2 font-bold text-sm ${onPace ? 'text-amber-800' : 'text-red-700'}`}>
                          {onPace ? <Clock className="h-4 w-4 text-amber-600" /> : <AlertTriangle className="h-4 w-4 text-red-600" />}
                          <span>
                            {onPace ? 'En ritmo' : isMonthInProgress ? 'Retrasada' : 'Cuota no cumplida'} · faltan {formatMinutes(Math.abs(currentCompanyStats.deltaMin))}
                          </span>
                        </div>
                        <p className={`text-xs mt-0.5 ${onPace ? 'text-amber-800' : 'text-red-600'}`}>
                          Quedan {formatMinutes(Math.abs(currentCompanyStats.deltaMin))} por imputar para cumplir las {currentCompany.monthly_hours_quota}h del mes
                          {isMonthInProgress && ` (lo esperado a hoy es ${formatMinutes(Math.round((targetMin * expectedPercent) / 100))})`}.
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
                        Se ha superado la cuota pactada de {currentCompany.monthly_hours_quota}h en {formatMinutes(currentCompanyStats.deltaMin)}.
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
                        Se han completado exactamente las {currentCompany.monthly_hours_quota}h 00m pactadas para este mes.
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

          {/* ========================================================================= */}
          {/* ENTREGABLES AGENDADOS EN TASKFLOW (Próximos 15 días)                      */}
          {/* ========================================================================= */}
          <div className="w-full rounded-2xl border-2 border-[#D0C4EB] bg-white p-6 shadow-md shadow-[#191654]/6 space-y-4">
            
            {/* Cabecera del Bloque */}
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
                  {companyUpcomingDeliverables.length} {companyUpcomingDeliverables.length === 1 ? 'entregable' : 'entregables'}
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

            {/* Cruce Inteligente de Cuota: Comparar horas de cuota restantes con horas estimadas en agenda */}
            {currentCompany.client_type === 'cuota' && (() => {
              const targetMin = (currentCompany.monthly_hours_quota || 0) * 60;
              const remainingMin = Math.max(0, targetMin - currentCompanyStats.cuotaMin);
              const neededMin = Math.round(totalUpcomingEstimatedHours * 60);
              const isOverQuotaRisk = neededMin > remainingMin;
              const gapMin = neededMin - remainingMin;

              return (
                <div className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isOverQuotaRisk
                    ? 'bg-amber-50/80 border-amber-300 text-amber-950'
                    : 'bg-emerald-50/80 border-emerald-300 text-emerald-950'
                }`}>
                  <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-lg shrink-0 ${isOverQuotaRisk ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                      {isOverQuotaRisk ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                    </div>
                    <div>
                      <p className="text-xs font-bold">
                        {isOverQuotaRisk ? (
                          <span>Riesgo de superar la cuota mensual: <strong className="text-amber-800">Déficit previsto de {formatMinutes(gapMin)}</strong></span>
                        ) : (
                          <span>Cuota bajo control: <strong className="text-emerald-700">Bolsa suficiente</strong> para los entregables previstos</span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#4A4A4A] mt-0.5">
                        Cuota disponible restante: <strong className="text-[#8E0E75]">{formatMinutes(remainingMin)}</strong> | Carga estimada agendada (15 días): <strong className="text-[#292929]">{totalUpcomingEstimatedHours}h</strong> ({companyUpcomingDeliverables.length} entregables).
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
                      {/* Cabecera de la tarjeta: Fecha relativa + Tipo y Horario */}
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

                      {/* Título de la tarea con tira de color */}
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
                              Horario: {task.startTime}{task.endTime ? ` - ${task.endTime}` : ''}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Pie de tarjeta: Responsables + Horas estimadas */}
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
      )}

      {statsView === 'company' && (!currentCompany || !currentCompanyStats) && (
        <div className="w-full p-12 text-center text-xs text-[#4A4A4A] bg-white rounded-2xl border border-[#D8CFF0]">
          No hay empresas registradas para mostrar estadísticas. Puedes dar de alta una empresa desde la pestaña &quot;Gestión de Empresas&quot;.
        </div>
      )}

      {/* ========================================================================= */}
      {/* VISTA 3: ESTADÍSTICAS POR EMPLEADO                                        */}
      {/* ========================================================================= */}
      {statsView === 'employee' && currentEmployee && currentEmployeeStats && (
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
                  Período: <span className="font-bold text-[#292929]">{monthName} {selectedYear}</span>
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
                    : 0}% del tiempo del trabajador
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
                    : 0}% del tiempo del trabajador
                </span>
              </div>
            </div>

            {/* Desglose de Clientes en los que ha trabajado el empleado */}
            <div className="pt-2">
              <h4 className="font-extrabold uppercase tracking-tight text-xs text-[#292929] mb-3">
                DISTRIBUCIÓN DEL TIEMPO POR CLIENTE ({currentEmployeeStats.companyBreakdown.length} empresas)
              </h4>
              <div className="space-y-2">
                {currentEmployeeStats.companyBreakdown.map((item, idx) => {
                  const percent = currentEmployeeStats.totalMin > 0
                    ? (item.minutes / currentEmployeeStats.totalMin) * 100
                    : 0;
                  const compObj = companies.find((c) => c.name === item.companyName);

                  return (
                    <div key={idx} className="p-3.5 rounded-xl border border-[#EAE4F5] bg-white shadow-2xs">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <div className="flex items-center gap-2">
                          <CompanyLogo company={compObj} size="xs" />
                          <span className="font-bold text-[#292929]">{item.companyName}</span>
                          <span className="text-[11px] text-[#4A4A4A]">({item.isCuota ? 'Cliente Cuota' : 'Puntual'})</span>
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
      )}

      {statsView === 'employee' && (!currentEmployee || !currentEmployeeStats) && (
        <div className="w-full p-12 text-center text-xs text-[#4A4A4A] bg-white rounded-2xl border border-[#D8CFF0]">
          No hay empleados registrados para mostrar estadísticas. Comparte el enlace de registro desde la pestaña &quot;Gestión de Usuarios&quot;.
        </div>
      )}
    </div>
  );
}
