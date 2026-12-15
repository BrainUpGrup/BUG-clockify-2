'use client';

import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  Calendar, 
  Clock, 
  Building2, 
  FileQuestion, 
  Check, 
  Edit2,
  ChevronDown,
  ChevronRight,
  Play,
  Trash2,
  Sparkles,
  X,
  AlertCircle,
  ArrowRight
} from 'lucide-react';
import { TimeEntry, Company } from '@/types/database';
import { formatMinutes, formatDateSpanish, parseDurationToMinutes, getDailyWorkdayProgress } from '@/lib/utils';
import { AppSelect } from '@/components/ui/app-select';
import { AppCalendar } from '@/components/ui/app-calendar';
import { CompanyLogo } from '@/components/ui/company-logo';
import { DurationPreview } from '@/components/ui/duration-preview';
import { AnimatedTrashIcon } from '@/components/ui/animated-trash-icon';
import { AnimatedClockIcon } from '@/components/ui/animated-clock-icon';
import { useTimer } from '@/context/timer-context';
import { useLogoTheme } from '@/lib/logo-color';
import { TaskAutocompleteInput } from '@/components/employee/task-autocomplete-input';
import { useSmartTaskSuggestions } from '@/components/employee/use-smart-task-suggestions';

const EMPTY_ENTRIES: TimeEntry[] = [];

interface CompanyEntryBadgeProps {
  company?: Company;
  fallbackName: string;
  onClick: () => void;
}

function CompanyEntryBadge({ company, fallbackName, onClick }: CompanyEntryBadgeProps) {
  const theme = useLogoTheme(company?.logo_url);

  return (
    <button
      type="button"
      onClick={onClick}
      style={
        theme
          ? {
              background: theme.bannerGradient,
              borderColor: theme.borderColor,
            }
          : undefined
      }
      className={`h-12 sm:h-[54px] inline-flex items-center gap-2.5 px-3 rounded-xl border-2 transition-all cursor-pointer shadow-2xs group/comp max-w-full ${
        theme
          ? 'hover:brightness-95'
          : 'bg-[#F8F6FC] hover:bg-[#EAE4F5] border-[#D8CFF0] hover:border-[#8E0E75]'
      }`}
      title="Haz clic para cambiar el cliente"
    >
      <span
        style={theme ? { borderColor: theme.borderColor } : undefined}
        className={`h-8 w-8 sm:h-10 sm:w-10 rounded-lg bg-white border flex items-center justify-center shrink-0 overflow-hidden p-1 shadow-2xs ${
          theme ? '' : 'border-[#D8CFF0]'
        }`}
      >
        <CompanyLogo company={company} size="md" interactive className="h-full w-full" />
      </span>
      <span
        style={theme ? { color: theme.titleColor } : undefined}
        className={`text-base sm:text-lg lg:text-xl font-black uppercase tracking-tight truncate transition-colors ${
          theme ? '' : 'text-[#191654] group-hover/comp:text-[#8E0E75]'
        }`}
      >
        {fallbackName}
      </span>
    </button>
  );
}

interface TimeEntriesListProps {
  entries: TimeEntry[];
  companies: Company[];
  onUpdateEntry: (id: string, updated: Partial<TimeEntry>) => Promise<void>;
  onDeleteEntry?: (id: string) => Promise<void>;
  onRepeatEntry?: (entry: TimeEntry) => void;
}

export function TimeEntriesList({
  entries,
  companies,
  onUpdateEntry,
  onDeleteEntry,
  onRepeatEntry,
}: TimeEntriesListProps) {
  const { startTimerWithEntry } = useTimer();

  // Estado para edición inline del tiempo directamente encima
  const [editingDurationId, setEditingDurationId] = useState<string | null>(null);
  const [durationInputValue, setDurationInputValue] = useState<string>('');
  const durationInputRef = useRef<HTMLInputElement>(null);

  // Estado para edición inline de descripción
  const [editingDescId, setEditingDescId] = useState<string | null>(null);
  const [descInputValue, setDescInputValue] = useState<string>('');
  const descInputRef = useRef<HTMLInputElement>(null);

  // Estado para edición inline de empresa
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);

  // Estado para plegar / desplegar días (solicitado: días desplegables)
  const todayStr = new Date().toISOString().split('T')[0];
  const [collapsedDays, setCollapsedDays] = useState<Record<string, boolean>>({});

  // Sugerencias inteligentes para el registro en edición inline
  const editingEntry = editingDescId
    ? entries.find((e) => e.id === editingDescId)
    : undefined;
  const editingCompany = editingEntry
    ? companies.find((c) => c.id === editingEntry.company_id) || editingEntry.company
    : null;
  const inlineSuggestions = useSmartTaskSuggestions({
    selectedCompany: editingCompany,
    entries: editingDescId ? entries : EMPTY_ENTRIES,
    query: descInputValue,
    todayStr,
    maxQuickChips: 0,
    maxAutocomplete: 6,
  });

  const toggleDayCollapse = (dateStr: string) => {
    setCollapsedDays((prev) => {
      const current = prev[dateStr] ?? (dateStr !== todayStr);
      return {
        ...prev,
        [dateStr]: !current,
      };
    });
  };

  // Estado para modal de edición de día de inicio, hora de inicio, día de fin y hora de fin
  const [scheduleModalEntry, setScheduleModalEntry] = useState<TimeEntry | null>(null);
  const [scheduleClickY, setScheduleClickY] = useState<number | null>(null);
  const [scheduleModalTop, setScheduleModalTop] = useState<number>(16);
  const scheduleModalRef = useRef<HTMLDivElement>(null);
  const [scheduleStartDate, setScheduleStartDate] = useState<string>('');
  const [scheduleStartTime, setScheduleStartTime] = useState<string>('');
  const [scheduleEndDate, setScheduleEndDate] = useState<string>('');
  const [scheduleEndTime, setScheduleEndTime] = useState<string>('');
  const [scheduleAutoDuration, setScheduleAutoDuration] = useState<boolean>(true);
  const [scheduleDurationMinutes, setScheduleDurationMinutes] = useState<number>(1);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [isSavingSchedule, setIsSavingSchedule] = useState<boolean>(false);

  // Helper para calcular minutos exactos entre fecha+hora inicio y fecha+hora fin
  const calculateIntervalMinutes = (
    sDate: string,
    sTime: string,
    eDate: string,
    eTime: string
  ): number | null => {
    if (!sDate || !sTime.trim() || !eDate || !eTime.trim()) return null;
    const startDt = new Date(`${sDate}T${sTime}:00`);
    const endDt = new Date(`${eDate}T${eTime}:00`);
    if (isNaN(startDt.getTime()) || isNaN(endDt.getTime())) return null;

    const diffMs = endDt.getTime() - startDt.getTime();
    return Math.round(diffMs / (1000 * 60));
  };

  // Abrir modal de horario y fechas (inicio y fin) fijado en el viewport a la altura del clic
  const handleOpenScheduleModal = (entry: TimeEntry, triggerEl?: HTMLElement | null) => {
    if (typeof window !== 'undefined' && triggerEl) {
      setScheduleClickY(triggerEl.getBoundingClientRect().top);
    } else {
      setScheduleClickY(null);
    }
    setScheduleModalEntry(entry);
    
    // 1. Resolver fecha y hora de inicio
    let startD = entry.work_date;
    let startT = '';
    if (entry.start_time) {
      const d = new Date(entry.start_time);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      startD = `${y}-${m}-${day}`;
      const h = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      startT = `${h}:${min}`;
    }
    setScheduleStartDate(startD);
    setScheduleStartTime(startT);

    // 2. Resolver fecha y hora de fin
    let endD = startD;
    let endT = '';
    if (entry.end_time) {
      const d = new Date(entry.end_time);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      endD = `${y}-${m}-${day}`;
      const h = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      endT = `${h}:${min}`;
    }
    setScheduleEndDate(endD);
    setScheduleEndTime(endT);

    setScheduleDurationMinutes(entry.duration_minutes || 1);
    setScheduleAutoDuration(true);
    setScheduleError(null);
  };

  // Aplicar duración rápida sumando a la fecha y hora de inicio (con soporte para cambio de día)
  const applyQuickDuration = (addMinutes: number) => {
    const baseDate = scheduleStartDate || todayStr;
    let baseStart = scheduleStartTime;
    if (!baseStart) {
      const now = new Date();
      baseStart = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setScheduleStartTime(baseStart);
    }

    const sDt = new Date(`${baseDate}T${baseStart}:00`);
    const eDt = new Date(sDt.getTime() + addMinutes * 60 * 1000);

    const ey = eDt.getFullYear();
    const em = String(eDt.getMonth() + 1).padStart(2, '0');
    const ed = String(eDt.getDate()).padStart(2, '0');
    const eh = String(eDt.getHours()).padStart(2, '0');
    const emin = String(eDt.getMinutes()).padStart(2, '0');

    setScheduleEndDate(`${ey}-${em}-${ed}`);
    setScheduleEndTime(`${eh}:${emin}`);
    if (scheduleAutoDuration) {
      setScheduleDurationMinutes(addMinutes);
    }
    setScheduleError(null);
  };

  // Limpiar franja horaria
  const handleClearFranja = () => {
    setScheduleStartTime('');
    setScheduleEndTime('');
    setScheduleError(null);
  };

  // Guardar día y franja horaria completa (inicio y fin)
  const handleSaveSchedule = async () => {
    if (!scheduleModalEntry) return;

    const hasStart = !!scheduleStartTime.trim();
    const hasEnd = !!scheduleEndTime.trim();
    if ((hasStart && !hasEnd) || (!hasStart && hasEnd)) {
      setScheduleError('Debes indicar tanto la hora de inicio como la de fin para definir la franja horaria.');
      return;
    }

    if (hasStart && hasEnd) {
      const calculatedMin = calculateIntervalMinutes(
        scheduleStartDate,
        scheduleStartTime,
        scheduleEndDate,
        scheduleEndTime
      );

      if (calculatedMin === null || calculatedMin <= 0) {
        setScheduleError('La fecha y hora de fin debe ser posterior a la fecha y hora de inicio.');
        return;
      }
    }

    setIsSavingSchedule(true);
    try {
      let newStartIso: string | null = null;
      let newEndIso: string | null = null;
      let finalDuration = scheduleDurationMinutes;

      if (hasStart && hasEnd) {
        const sDate = new Date(`${scheduleStartDate}T${scheduleStartTime}:00`);
        newStartIso = sDate.toISOString();

        const eDate = new Date(`${scheduleEndDate}T${scheduleEndTime}:00`);
        newEndIso = eDate.toISOString();

        if (scheduleAutoDuration) {
          const intervalMin = calculateIntervalMinutes(
            scheduleStartDate,
            scheduleStartTime,
            scheduleEndDate,
            scheduleEndTime
          );
          if (intervalMin && intervalMin > 0) {
            finalDuration = intervalMin;
          }
        }
      }

      await onUpdateEntry(scheduleModalEntry.id, {
        work_date: scheduleStartDate,
        start_time: newStartIso,
        end_time: newEndIso,
        duration_minutes: Math.max(1, finalDuration),
      });

      // Desplegar automáticamente el día de inicio para visualizar la tarea
      setCollapsedDays((prev) => ({
        ...prev,
        [scheduleStartDate]: false,
      }));

      setScheduleModalEntry(null);
    } catch (err) {
      console.error(err);
      setScheduleError('Error al guardar los cambios en el servidor.');
    } finally {
      setIsSavingSchedule(false);
    }
  };

  // Formato de texto para el botón de día y franja horaria
  const formatEntryDayBadge = (workDate: string) => {
    const today = new Date().toISOString().split('T')[0];
    const y = new Date();
    y.setDate(y.getDate() - 1);
    const yesterday = y.toISOString().split('T')[0];

    if (workDate === today) return 'Hoy';
    if (workDate === yesterday) return 'Ayer';

    try {
      const [year, month, day] = workDate.split('-').map(Number);
      const d = new Date(year, month - 1, day);
      return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
    } catch {
      return workDate;
    }
  };

  const formatEntryTimeRange = (startTime: string | null, endTime: string | null) => {
    if (startTime && endTime) {
      const sDate = new Date(startTime);
      const eDate = new Date(endTime);
      const s = sDate.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
      const e = eDate.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

      // Si la fecha de inicio y de fin abarcan días distintos (ej. temporizador olvidado)
      const sDateStr = `${sDate.getFullYear()}-${sDate.getMonth()}-${sDate.getDate()}`;
      const eDateStr = `${eDate.getFullYear()}-${eDate.getMonth()}-${eDate.getDate()}`;
      if (sDateStr !== eDateStr) {
        const endDayBadge = eDate.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
        return `${s} - ${e} (+1d • ${endDayBadge})`;
      }

      return `${s} - ${e}`;
    }
    if (startTime) {
      const s = new Date(startTime).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
      return `Desde ${s}`;
    }
    return 'Sin franja horaria';
  };

  // Foco automático al abrir edición
  useLayoutEffect(() => {
    if (!scheduleModalEntry || typeof window === 'undefined') return;
    const modalH = scheduleModalRef.current?.getBoundingClientRect().height || 560;
    const minTop = 16;
    const maxTop = Math.max(minTop, window.innerHeight - modalH - 16);
    if (scheduleClickY !== null) {
      const idealTop = scheduleClickY - modalH / 3;
      setScheduleModalTop(Math.round(Math.min(maxTop, Math.max(minTop, idealTop))));
    } else {
      setScheduleModalTop(Math.round(Math.max(minTop, (window.innerHeight - modalH) / 2)));
    }
  }, [scheduleModalEntry, scheduleClickY]);

  useEffect(() => {
    if (!scheduleModalEntry || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setScheduleModalEntry(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [scheduleModalEntry]);

  useLayoutEffect(() => {
    if (!scheduleModalEntry || typeof window === 'undefined') return;
    const modalH = scheduleModalRef.current?.getBoundingClientRect().height || 560;
    const minTop = 16;
    const maxTop = Math.max(minTop, window.innerHeight - modalH - 16);
    if (scheduleClickY !== null) {
      const idealTop = scheduleClickY - modalH / 3;
      setScheduleModalTop(Math.round(Math.min(maxTop, Math.max(minTop, idealTop))));
    } else {
      setScheduleModalTop(Math.round(Math.max(minTop, (window.innerHeight - modalH) / 2)));
    }
  }, [scheduleModalEntry, scheduleClickY]);

  useEffect(() => {
    if (editingDurationId && durationInputRef.current) {
      durationInputRef.current.focus();
      durationInputRef.current.select();
    }
  }, [editingDurationId]);

  useLayoutEffect(() => {
    if (!scheduleModalEntry || typeof window === 'undefined') return;
    const modalH = scheduleModalRef.current?.getBoundingClientRect().height || 560;
    const minTop = 16;
    const maxTop = Math.max(minTop, window.innerHeight - modalH - 16);
    if (scheduleClickY !== null) {
      const idealTop = scheduleClickY - modalH / 3;
      setScheduleModalTop(Math.round(Math.min(maxTop, Math.max(minTop, idealTop))));
    } else {
      setScheduleModalTop(Math.round(Math.max(minTop, (window.innerHeight - modalH) / 2)));
    }
  }, [scheduleModalEntry, scheduleClickY]);

  useEffect(() => {
    if (editingDescId && descInputRef.current) {
      descInputRef.current.focus();
      descInputRef.current.select();
    }
  }, [editingDescId]);

  // Guardar cambio de duración
  const handleSaveDuration = async (id: string, currentMinutes: number) => {
    const parsed = parseDurationToMinutes(durationInputValue);
    if (parsed > 0 && parsed !== currentMinutes) {
      await onUpdateEntry(id, { duration_minutes: parsed });
    }
    setEditingDurationId(null);
  };

  // Guardar cambio de descripción
  const handleSaveDescription = async (id: string, currentDesc: string | null) => {
    const trimmed = descInputValue.trim();
    if (trimmed !== (currentDesc || '')) {
      await onUpdateEntry(id, { description: trimmed || 'Sin descripción' });
    }
    setEditingDescId(null);
  };

  // Guardar cambio de empresa
  const handleSaveCompany = async (id: string, newCompanyId: string) => {
    if (newCompanyId) {
      await onUpdateEntry(id, { company_id: newCompanyId });
    }
    setEditingCompanyId(null);
  };

  // Manejar repetición de tarea iniciando un temporizador nuevo
  const handleRepeatClick = (entry: TimeEntry) => {
    if (onRepeatEntry) {
      onRepeatEntry(entry);
    } else {
      startTimerWithEntry(entry.company_id, entry.description || '');
    }
  };

  // Agrupar entradas por fecha (YYYY-MM-DD)
  const groupedEntries = entries.reduce<Record<string, TimeEntry[]>>((acc, entry) => {
    const dateKey = entry.work_date;
    if (!acc[dateKey]) {
      acc[dateKey] = [];
    }
    acc[dateKey].push(entry);
    return acc;
  }, {});

  const sortedDates = Object.keys(groupedEntries).sort((a, b) => b.localeCompare(a));

  if (entries.length === 0) {
    return (
      <div className="w-full rounded-2xl border-2 border-dashed border-[#D8CFF0] bg-white p-12 text-center shadow-xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F8F6FC] text-[#8E0E75] mb-3 border-2 border-[#D8CFF0]">
          <FileQuestion className="h-7 w-7" />
        </div>
        <h3 className="text-base sm:text-lg font-black text-[#292929] uppercase tracking-tight">
          No hay registros de tiempo todavía
        </h3>
        <p className="mt-1.5 text-xs sm:text-sm text-[#4A4A4A] max-w-lg mx-auto">
          Utiliza la barra superior para iniciar el cronómetro o añadir tus horas trabajadas para este cliente.
        </p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4 sm:space-y-5">
      {/* Microayuda y atajo visual de edición directa */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 rounded-2xl bg-[#F8F6FC] border-2 border-[#D8CFF0] text-xs text-[#4A4A4A] shadow-2xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-lg bg-white border border-[#D8CFF0] text-[#8E0E75] shrink-0">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="truncate">
            <strong className="text-[#191654]">Truco de edición rápida:</strong> Haz clic directo sobre cualquier <u>descripción</u> o <u>duración</u> para editarla al instante. Pulsa <strong>Repetir</strong> para arrancar el cronómetro con una tarea anterior.
          </span>
        </div>
        <button
          type="button"
          onClick={(e) => {
            if (typeof window !== 'undefined') {
              const rect = e.currentTarget.getBoundingClientRect();
              window.dispatchEvent(
                new CustomEvent('bug_open_shortcuts', {
                  detail: {
                    originEl: e.currentTarget,
                    originRect: {
                      cx: rect.left + rect.width / 2,
                      cy: rect.top + rect.height / 2,
                      width: rect.width,
                      height: rect.height,
                    },
                  },
                })
              );
            }
          }}
          className="shrink-0 font-bold text-[#8E0E75] hover:text-[#700B5C] underline cursor-pointer text-xs"
        >
          Ver todos los atajos [ ? ]
        </button>
      </div>

      {sortedDates.map((dateStr) => {
        const dayEntries = groupedEntries[dateStr];
        const dayTotalMinutes = dayEntries.reduce((sum, e) => sum + e.duration_minutes, 0);
        const dayProgress = getDailyWorkdayProgress(dayTotalMinutes, dateStr);
        const isToday = dateStr === todayStr;
        // Por defecto: Hoy desplegado, días anteriores plegados para ahorrar espacio
        const isCollapsed = collapsedDays[dateStr] ?? !isToday;

        return (
          <div key={dateStr} className="w-full rounded-2xl border-2 border-[#D8CFF0] bg-white shadow-sm transition-all hover:border-[#8E0E75]/50">
            
            {/* Cabecera del día DESPLEGABLE / CLICABLE */}
            <div 
              onClick={() => toggleDayCollapse(dateStr)}
              className={`flex items-center justify-between px-5 sm:px-7 py-3.5 sm:py-4.5 bg-[#F8F6FC] ${isCollapsed ? 'rounded-[14px]' : 'rounded-t-[14px]'} border-b-2 border-[#EAE4F5] cursor-pointer hover:bg-[#F1EAF8] select-none transition-colors`}
              title={isCollapsed ? 'Haz clic para desplegar este día' : 'Haz clic para plegar este día'}
            >
              <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
                <button 
                  type="button" 
                  className="p-1 text-[#8E0E75] hover:bg-white rounded-lg transition-transform"
                >
                  {isCollapsed ? <ChevronRight className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                </button>
                <Calendar className="h-5 w-5 text-[#8E0E75]" />
                <span className="font-black text-sm sm:text-base lg:text-lg text-[#292929] uppercase tracking-tight">
                  {formatDateSpanish(dateStr)}
                </span>
                <span className="text-xs sm:text-sm text-[#4A4A4A] font-mono tabular-nums font-bold">
                  ({dayEntries.length} {dayEntries.length === 1 ? 'tarea' : 'tareas'})
                </span>
                {isToday && (
                  <span className="bg-[#8E0E75] text-white text-xs font-black uppercase px-2.5 py-0.5 rounded-lg shadow-2xs">
                    Hoy
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                {/* Barra fina de progreso diario (L-J: 8h 30m, V: 6h) */}
                <div
                  className="hidden md:flex flex-col items-end gap-1 min-w-[96px]"
                  title={
                    dayProgress.isWeekend
                      ? 'Fin de semana (jornada L-J: 8h 30m, V: 6h)'
                      : `Progreso diario: ${dayProgress.percent}% de ${formatMinutes(dayProgress.goalMinutes)} (${dayProgress.scheduleLabel})`
                  }
                >
                  <span className="text-[10px] font-bold text-[#4A4A4A] tabular-nums leading-none">
                    {dayProgress.isWeekend ? 'Extra fin de sem.' : `${dayProgress.percent}% jornada`}
                  </span>
                  <div className="w-24 h-1.5 rounded-full bg-[#EAE4F5] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        dayProgress.isCompleted ? 'bg-[#3BB54A]' : 'bg-[#8E0E75]'
                      }`}
                      style={{ width: `${dayProgress.percent}%` }}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 rounded-xl bg-white border-2 border-[#8E0E75] text-xs sm:text-sm font-black text-[#8E0E75] uppercase tracking-tight tabular-nums shadow-xs">
                  <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  <span>Total: {formatMinutes(dayTotalMinutes)}</span>
                </div>
                <span className="text-xs sm:text-sm text-slate-500 font-extrabold uppercase tracking-tight hidden sm:inline">
                  {isCollapsed ? 'Desplegar ▼' : 'Plegar ▲'}
                </span>
              </div>
            </div>

            {/* Listado de tareas (solo visible si NO está plegado) */}
            {!isCollapsed && (
              <div className="divide-y-2 divide-[#EAE4F5]">
                {dayEntries.map((entry) => {
                  const companyObj = companies.find((c) => c.id === entry.company_id) || entry.company;
                  const companyName = companyObj?.name || 'Cliente';
                  const isEditingTime = editingDurationId === entry.id;
                  const isEditingDesc = editingDescId === entry.id;
                  const isEditingComp = editingCompanyId === entry.id;

                  return (
                    <div
                      key={entry.id}
                      className="flex flex-col lg:flex-row lg:items-center justify-between p-4 sm:px-7 sm:py-4 hover:bg-[#F8F6FC]/70 transition-colors gap-3 sm:gap-4 group"
                    >
                      {/* Detalles principales: bloque ajustado al ancho exacto de Empresa + Franja horaria */}
                      <div className="flex-1 min-w-0 pr-2">
                        <div className="inline-flex flex-col items-stretch w-fit max-w-full gap-2">
                        {/* Fila Superior: Logo + Nombre Empresa + Horario (Inicio - Fin) + Lápiz */}
                        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                          {isEditingComp ? (
                            <div className="w-72">
                              <AppSelect
                                value={entry.company_id}
                                onChange={(val) => {
                                  handleSaveCompany(entry.id, val);
                                  setEditingCompanyId(null);
                                }}
                                options={companies.filter((c) => c.is_active).map((c) => ({
                                  value: c.id,
                                  label: c.name,
                                  icon: <CompanyLogo company={c} size="sm" />,
                                }))}
                              />
                            </div>
                          ) : (
                            <CompanyEntryBadge
                              company={companyObj}
                              fallbackName={companyName}
                              onClick={() => setEditingCompanyId(entry.id)}
                            />
                          )}

                          {/* Cajón con Día + Hora inicio - Hora final + Solo Lápiz de Edición (misma altura que la empresa) */}
                          <button
                            type="button"
                            onClick={(e) => handleOpenScheduleModal(entry, e.currentTarget)}
                            className="h-12 sm:h-[54px] inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs sm:text-sm font-semibold bg-[#F8F6FC] hover:bg-white text-[#191654] hover:text-[#8E0E75] border-2 border-[#D8CFF0] hover:border-[#8E0E75] transition-all shadow-xs cursor-pointer group/time shrink-0"
                            title="Editar el día y la franja horaria de esta actividad"
                            aria-label="Editar día y franja horaria"
                          >
                            <Calendar className="h-3.5 w-3.5 text-[#8E0E75]" />
                            <span className="font-bold text-[#8E0E75] uppercase text-[11px] tracking-wide">
                              {formatEntryDayBadge(entry.work_date)}
                            </span>
                            <span className="text-slate-300">•</span>
                            <AnimatedClockIcon className="h-3.5 w-3.5 text-slate-400 group-hover/time:text-[#8E0E75]" />
                            <span className="font-mono tabular-nums font-bold">
                              {formatEntryTimeRange(entry.start_time, entry.end_time)}
                            </span>
                            <span className="inline-flex items-center justify-center p-1 ml-0.5 rounded-md bg-white group-hover/time:bg-[#F8F6FC] text-slate-400 group-hover/time:text-[#8E0E75] border border-slate-200 group-hover/time:border-[#D8CFF0] transition-colors">
                              <Edit2 className="pencil-write-anim h-3 w-3" />
                            </span>
                          </button>

                          {(companyObj?.client_type || entry.company?.client_type) === 'cuota' && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextType = entry.compute_type === 'cuota' ? 'puntual' : 'cuota';
                                onUpdateEntry(entry.id, { compute_type: nextType });
                              }}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-tight border-2 cursor-pointer shadow-2xs transition-all shrink-0 ${
                                entry.compute_type === 'cuota'
                                  ? 'bg-[#8E0E75]/10 text-[#8E0E75] border-[#8E0E75]/30 hover:bg-[#8E0E75]/20'
                                  : 'bg-[#191654]/10 text-[#191654] border-[#191654]/30 hover:bg-[#191654]/20'
                              }`}
                              title="Alternar Cuota vs Puntual"
                            >
                              <span>{entry.compute_type === 'cuota' ? 'Cuota' : 'Puntual'}</span>
                            </button>
                          )}
                        </div>

                        {/* Fila Inferior: Recuadro de la tarea realizada con el ancho exacto de Empresa + Horario */}
                        <div className="w-full">
                          {isEditingDesc ? (
                            <div className="flex items-center gap-2 w-full min-w-[260px] sm:min-w-[340px]">
                              <TaskAutocompleteInput
                                inputRef={descInputRef}
                                variant="inline"
                                value={descInputValue}
                                onChange={setDescInputValue}
                                suggestions={inlineSuggestions.dropdownItems}
                                topMatch={inlineSuggestions.topMatch}
                                companyName={companyName}
                                ariaLabel="Editar descripción de la tarea"
                                onDismissSuggestion={inlineSuggestions.dismissSuggestion}
                                onBlurInput={() => handleSaveDescription(entry.id, entry.description)}
                                onEscapeKeyDown={() => setEditingDescId(null)}
                                onSubmitKeyDown={() => handleSaveDescription(entry.id, entry.description)}
                              />
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleSaveDescription(entry.id, entry.description)}
                                className="p-2 rounded-xl bg-[#8E0E75] text-white hover:bg-[#700B5C] shadow-xs cursor-pointer shrink-0"
                                title="Guardar"
                              >
                                <Check className="h-4 w-4" />
                              </button>
                            </div>
                          ) : (
                            <div
                              onClick={() => {
                                setEditingDescId(entry.id);
                                setDescInputValue(entry.description || '');
                              }}
                              className="w-full cursor-pointer group/desc flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl border-2 border-[#D8CFF0] bg-[#F8F6FC]/70 hover:bg-white hover:border-[#8E0E75] text-sm sm:text-base font-bold text-[#4A4A4A] hover:text-[#8E0E75] transition-all shadow-2xs"
                              title="Haz clic para editar la tarea realizada"
                            >
                              <span className="truncate">{entry.description || 'Sin descripción'}</span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 group-hover/desc:text-[#8E0E75] bg-white group-hover/desc:bg-[#F8F6FC] px-2 py-0.5 rounded-md border border-slate-200 group-hover/desc:border-[#D8CFF0] transition-colors shrink-0">
                                <Edit2 className="pencil-write-anim h-3 w-3" />
                                <span className="hidden sm:inline">Editar</span>
                              </span>
                            </div>
                          )}
                        </div>
                        </div>
                      </div>

                      {/* ZONA DERECHA: BOTONES UNIFICADOS AL MISMO TAMAÑO (h-10 exactos y simétricos) */}
                      <div className="flex items-center justify-between lg:justify-end gap-2.5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#EAE4F5]">
                        
                        {/* BOTÓN REPETIR TAREA (verde h-10 con impulso del triángulo Play al hacer hover) */}
                        <button
                          type="button"
                          onClick={() => handleRepeatClick(entry)}
                          className="h-10 min-w-[108px] inline-flex items-center justify-center gap-2 px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border-2 border-emerald-300 hover:border-emerald-600 font-extrabold text-xs uppercase tracking-tight transition-all shadow-xs hover:shadow-sm active:scale-95 cursor-pointer group/rep shrink-0"
                          title={`Repetir: Iniciar temporizador en ${companyName} para "${entry.description || 'esta tarea'}"`}
                        >
                          <Play className="play-boost-anim h-3.5 w-3.5 fill-current text-emerald-600 group-hover/rep:text-white shrink-0 transition-colors" />
                          <span>Repetir</span>
                        </button>

                        {/* Tiempo de la tarea editable inline (protagonista h-10 con ancho mínimo fijo) */}
                        {isEditingTime ? (
                          <div className="flex items-center gap-1.5">
                            <div className="relative">
                              <input
                                ref={durationInputRef}
                                type="text"
                                value={durationInputValue}
                                onChange={(e) => setDurationInputValue(e.target.value)}
                                onBlur={() => handleSaveDuration(entry.id, entry.duration_minutes)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveDuration(entry.id, entry.duration_minutes);
                                  if (e.key === 'Escape') setEditingDurationId(null);
                                }}
                                placeholder="ej. 330 o 3"
                                aria-describedby={`dur-preview-${entry.id}`}
                                className="h-10 w-[108px] px-3 text-center font-mono tabular-nums text-sm sm:text-base font-black text-[#8E0E75] bg-white border-2 border-[#8E0E75] rounded-xl shadow-md outline-none"
                              />
                              <DurationPreview id={`dur-preview-${entry.id}`} value={durationInputValue} align="right" />
                            </div>
                            <button
                              type="button"
                              onClick={() => handleSaveDuration(entry.id, entry.duration_minutes)}
                              className="h-10 w-10 inline-flex items-center justify-center rounded-xl bg-[#8E0E75] text-white hover:bg-[#700B5C] shadow-xs cursor-pointer shrink-0"
                              title="Confirmar"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDurationId(entry.id);
                              setDurationInputValue(formatMinutes(entry.duration_minutes));
                            }}
                            className="h-10 min-w-[108px] inline-flex items-center justify-between gap-2 px-3.5 rounded-xl bg-[#F8F6FC] hover:bg-white text-[#8E0E75] border-2 border-[#D8CFF0] hover:border-[#8E0E75] font-black font-mono tabular-nums text-sm sm:text-base transition-all shadow-xs cursor-pointer group/dur shrink-0"
                            title="Haz clic encima para editar el tiempo (Shorthands: 3 = 3h, 330 = 3h 30m)"
                          >
                            <AnimatedClockIcon className="h-4 w-4 text-[#8E0E75] shrink-0" />
                            <span>{formatMinutes(entry.duration_minutes)}</span>
                            <Edit2 className="pencil-write-anim h-3.5 w-3.5 text-slate-400 group-hover/dur:text-[#8E0E75] shrink-0 transition-colors" />
                          </button>
                        )}

                        {/* BOTÓN ELIMINAR REGISTRO HORARIO (cuadrado h-10 w-10 border-2 uniforme con tapa animada) */}
                        {onDeleteEntry && (
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(entry.id)}
                            className="group/trash overflow-visible h-10 w-10 inline-flex items-center justify-center rounded-xl bg-white border-2 border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 hover:border-red-300 transition-colors shadow-xs cursor-pointer shrink-0"
                            title="Eliminar este registro horario"
                            aria-label={`Eliminar registro de ${companyName} (${formatMinutes(entry.duration_minutes)})`}
                          >
                            <AnimatedTrashIcon className="h-4 w-4" company={companyObj} />
                          </button>
                        )}
                      </div>

                    </div>
                  );
                })}
              </div>
            )}

          </div>
        );
      })}

      {/* MODAL IN-APP PARA EDITAR DÍA Y FRANJA HORARIA (DM-02, DM-13, DM-15) */}
      {typeof document !== 'undefined' && scheduleModalEntry && createPortal(
        <div 
          className="fixed inset-0 z-50 flex items-start justify-center px-4 bg-[#191654]/50 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) setScheduleModalEntry(null);
          }}
        >
          <div
            ref={scheduleModalRef}
            style={{ marginTop: `${scheduleModalTop}px` }}
            className="w-full max-w-xl max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl bg-white border-2 border-[#D8CFF0] shadow-2xl p-5 sm:p-6 animate-in zoom-in-95 duration-150 space-y-4"
          >
            
            {/* Cabecera del modal */}
            <div className="flex items-start justify-between pb-3 border-b-2 border-[#EAE4F5]">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-[#F8F6FC] border-2 border-[#D8CFF0] text-[#8E0E75]">
                  <Calendar className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-[#292929] uppercase tracking-tight">
                    Editar Día y Franja Horaria
                  </h3>
                  <p className="text-xs text-[#4A4A4A] truncate max-w-sm sm:max-w-md">
                    <span className="font-bold text-[#8E0E75]">{scheduleModalEntry.company?.name || 'Cliente'}</span>
                    {' • '}
                    <span>{scheduleModalEntry.description || 'Sin descripción'}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScheduleModalEntry(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-[#8E0E75] hover:bg-[#F8F6FC] transition-colors cursor-pointer"
                title="Cerrar ventana"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Rejilla de 2 columnas compacta y simétrica: Inicio vs Fin (DM-15 Zero-Scroll) */}
            {(() => {
              const currentIntervalMin = (scheduleStartTime && scheduleEndTime)
                ? calculateIntervalMinutes(scheduleStartDate, scheduleStartTime, scheduleEndDate, scheduleEndTime)
                : null;
              const isMultiDay = scheduleStartDate !== scheduleEndDate;
              const isOvernightOrLong = (currentIntervalMin !== null && currentIntervalMin >= 12 * 60) || isMultiDay;

              return (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    
                    {/* Columna 1: INICIO DE LA ACTIVIDAD (Día + Hora) */}
                    <div className="p-3.5 rounded-2xl bg-[#F8F6FC] border-2 border-[#D8CFF0] space-y-2.5">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                        <label className="block text-xs font-black uppercase text-[#191654] tracking-tight">
                          1. Inicio de la actividad
                        </label>
                      </div>

                      {/* Selector de Día de Inicio */}
                      <div>
                        <span className="block text-[11px] font-bold text-slate-500 mb-1">Día de inicio:</span>
                        <AppCalendar
                          value={scheduleStartDate}
                          onChange={(newDate) => {
                            setScheduleStartDate(newDate);
                            setScheduleError(null);
                            if (scheduleAutoDuration && scheduleStartTime && scheduleEndTime) {
                              const min = calculateIntervalMinutes(newDate, scheduleStartTime, scheduleEndDate, scheduleEndTime);
                              if (min && min > 0) setScheduleDurationMinutes(min);
                            }
                          }}
                          className="w-full"
                        />
                      </div>

                      {/* Accesos rápidos de fecha de inicio */}
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">Rápido:</span>
                        <button
                          type="button"
                          onClick={() => {
                            const today = new Date().toISOString().split('T')[0];
                            setScheduleStartDate(today);
                            if (scheduleEndDate < today) setScheduleEndDate(today);
                            setScheduleError(null);
                            if (scheduleAutoDuration && scheduleStartTime && scheduleEndTime) {
                              const min = calculateIntervalMinutes(today, scheduleStartTime, scheduleEndDate, scheduleEndTime);
                              if (min && min > 0) setScheduleDurationMinutes(min);
                            }
                          }}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer shadow-2xs ${
                            scheduleStartDate === todayStr 
                              ? 'bg-[#191654] text-white border-[#191654]' 
                              : 'bg-white hover:bg-slate-100 text-[#4A4A4A] border-slate-200'
                          }`}
                        >
                          Hoy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const y = new Date();
                            y.setDate(y.getDate() - 1);
                            const yStr = y.toISOString().split('T')[0];
                            setScheduleStartDate(yStr);
                            setScheduleError(null);
                            if (scheduleAutoDuration && scheduleStartTime && scheduleEndTime) {
                              const min = calculateIntervalMinutes(yStr, scheduleStartTime, scheduleEndDate, scheduleEndTime);
                              if (min && min > 0) setScheduleDurationMinutes(min);
                            }
                          }}
                          className="px-2 py-0.5 rounded text-[10px] font-bold bg-white hover:bg-slate-100 text-[#4A4A4A] border border-slate-200 transition-colors cursor-pointer shadow-2xs"
                        >
                          Ayer
                        </button>
                      </div>

                      {/* Selector de Hora de Inicio */}
                      <div className="pt-1 border-t border-[#D8CFF0]/60">
                        <span className="block text-[11px] font-bold text-slate-500 mb-1">Hora de inicio (HH:MM):</span>
                        <input
                          type="time"
                          value={scheduleStartTime}
                          onChange={(e) => {
                            const val = e.target.value;
                            setScheduleStartTime(val);
                            setScheduleError(null);
                            if (scheduleAutoDuration && val && scheduleEndTime) {
                              const min = calculateIntervalMinutes(scheduleStartDate, val, scheduleEndDate, scheduleEndTime);
                              if (min && min > 0) setScheduleDurationMinutes(min);
                            }
                          }}
                          className="w-full px-3 py-1.5 rounded-xl border-2 border-[#D8CFF0] focus:border-[#8E0E75] bg-white text-xs sm:text-sm font-mono font-bold text-[#191654] outline-none text-center shadow-2xs"
                        />
                      </div>
                    </div>

                    {/* Columna 2: FIN DE LA ACTIVIDAD (Día + Hora) */}
                    <div className="p-3.5 rounded-2xl bg-[#F8F6FC] border-2 border-[#D8CFF0] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-[#8E0E75]" />
                          <label className="block text-xs font-black uppercase text-[#191654] tracking-tight">
                            2. Fin de la actividad
                          </label>
                        </div>
                        {(scheduleStartTime || scheduleEndTime) && (
                          <button
                            type="button"
                            onClick={handleClearFranja}
                            className="text-[10px] font-bold text-red-600 hover:text-red-700 underline cursor-pointer"
                          >
                            Quitar horario
                          </button>
                        )}
                      </div>

                      {/* Selector de Día de Fin */}
                      <div>
                        <span className="block text-[11px] font-bold text-slate-500 mb-1">Día de finalización:</span>
                        <AppCalendar
                          value={scheduleEndDate}
                          onChange={(newDate) => {
                            setScheduleEndDate(newDate);
                            setScheduleError(null);
                            if (scheduleAutoDuration && scheduleStartTime && scheduleEndTime) {
                              const min = calculateIntervalMinutes(scheduleStartDate, scheduleStartTime, newDate, scheduleEndTime);
                              if (min && min > 0) setScheduleDurationMinutes(min);
                            }
                          }}
                          className="w-full"
                        />
                      </div>

                      {/* Accesos rápidos de fecha de fin (con botón salvavidas 'Mismo día') */}
                      <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">Rápido:</span>
                        <button
                          type="button"
                          onClick={() => {
                            setScheduleEndDate(scheduleStartDate);
                            setScheduleError(null);
                            if (scheduleAutoDuration && scheduleStartTime && scheduleEndTime) {
                              const min = calculateIntervalMinutes(scheduleStartDate, scheduleStartTime, scheduleStartDate, scheduleEndTime);
                              if (min && min > 0) setScheduleDurationMinutes(min);
                            }
                          }}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer shadow-2xs ${
                            scheduleEndDate === scheduleStartDate
                              ? 'bg-[#8E0E75] text-white border-[#8E0E75]'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300 font-extrabold'
                          }`}
                          title="Fijar el fin en el mismo día que el inicio (ideal si olvidaste parar el temporizador)"
                        >
                          Mismo día
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setScheduleEndDate(todayStr);
                            setScheduleError(null);
                            if (scheduleAutoDuration && scheduleStartTime && scheduleEndTime) {
                              const min = calculateIntervalMinutes(scheduleStartDate, scheduleStartTime, todayStr, scheduleEndTime);
                              if (min && min > 0) setScheduleDurationMinutes(min);
                            }
                          }}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer shadow-2xs ${
                            scheduleEndDate === todayStr && scheduleEndDate !== scheduleStartDate
                              ? 'bg-[#191654] text-white border-[#191654]'
                              : 'bg-white hover:bg-slate-100 text-[#4A4A4A] border-slate-200'
                          }`}
                        >
                          Hoy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const sDt = new Date(`${scheduleStartDate}T00:00:00`);
                            sDt.setDate(sDt.getDate() + 1);
                            const nextDay = sDt.toISOString().split('T')[0];
                            setScheduleEndDate(nextDay);
                            setScheduleError(null);
                            if (scheduleAutoDuration && scheduleStartTime && scheduleEndTime) {
                              const min = calculateIntervalMinutes(scheduleStartDate, scheduleStartTime, nextDay, scheduleEndTime);
                              if (min && min > 0) setScheduleDurationMinutes(min);
                            }
                          }}
                          className="px-2 py-0.5 rounded text-[10px] font-bold bg-white hover:bg-slate-100 text-[#4A4A4A] border border-slate-200 transition-colors cursor-pointer shadow-2xs"
                          title="Fijar fin en el día siguiente"
                        >
                          +1 día
                        </button>
                      </div>

                      {/* Selector de Hora de Fin */}
                      <div className="pt-1 border-t border-[#D8CFF0]/60">
                        <span className="block text-[11px] font-bold text-slate-500 mb-1">Hora de fin (HH:MM):</span>
                        <input
                          type="time"
                          value={scheduleEndTime}
                          onChange={(e) => {
                            const val = e.target.value;
                            setScheduleEndTime(val);
                            setScheduleError(null);
                            if (scheduleAutoDuration && scheduleStartTime && val) {
                              const min = calculateIntervalMinutes(scheduleStartDate, scheduleStartTime, scheduleEndDate, val);
                              if (min && min > 0) setScheduleDurationMinutes(min);
                            }
                          }}
                          className="w-full px-3 py-1.5 rounded-xl border-2 border-[#D8CFF0] focus:border-[#8E0E75] bg-white text-xs sm:text-sm font-mono font-bold text-[#191654] outline-none text-center shadow-2xs"
                        />
                      </div>

                      {/* Atajos de duración rápida */}
                      <div className="flex items-center gap-1 pt-1 flex-wrap">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">Sumar:</span>
                        {[
                          { label: '+15m', val: 15 },
                          { label: '+30m', val: 30 },
                          { label: '+1h', val: 60 },
                          { label: '+2h', val: 120 },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => applyQuickDuration(preset.val)}
                            className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-white hover:bg-[#8E0E75] hover:text-white text-[#8E0E75] border border-[#D8CFF0] transition-colors cursor-pointer shadow-2xs"
                            title={`Fijar duración de ${preset.label}`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                  </div>

                  {/* Banner de Detección de Despiste (+12h o Varios Días) */}
                  {isOvernightOrLong && (
                    <div className="p-3 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-900 text-xs space-y-1.5 animate-in fade-in duration-200">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 font-black">
                          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                          <span>
                            Aviso de jornada prolongada ({currentIntervalMin ? formatMinutes(currentIntervalMin) : 'más de 1 día'})
                          </span>
                        </div>
                        {isMultiDay && (
                          <button
                            type="button"
                            onClick={() => {
                              setScheduleEndDate(scheduleStartDate);
                              setScheduleError(null);
                              if (scheduleAutoDuration && scheduleStartTime && scheduleEndTime) {
                                const min = calculateIntervalMinutes(scheduleStartDate, scheduleStartTime, scheduleStartDate, scheduleEndTime);
                                if (min && min > 0) setScheduleDurationMinutes(min);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-black text-[11px] uppercase tracking-wider transition-colors cursor-pointer shadow-xs shrink-0"
                            title="Ajustar fecha de fin para que coincida con el día de inicio"
                          >
                            <span>Fijar a &quot;Mismo día&quot;</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-amber-800 leading-tight">
                        ¿Olvidaste parar el temporizador al salir de la oficina? Pulsa <strong>Fijar a &quot;Mismo día&quot;</strong> y ajusta la hora de finalización a cuando realmente terminaste de trabajar para no computar horas nocturnas o del día siguiente.
                      </p>
                    </div>
                  )}

                  {/* Recálculo de duración y checkbox */}
                  <div className="p-3 rounded-xl bg-white border border-[#D8CFF0] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={scheduleAutoDuration}
                        onChange={(e) => setScheduleAutoDuration(e.target.checked)}
                        className="rounded border-[#D8CFF0] text-[#8E0E75] focus:ring-[#8E0E75]"
                      />
                      <span className="font-semibold text-[#4A4A4A]">
                        Actualizar la duración de la tarea con este cálculo
                      </span>
                    </label>

                    <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                      <span className="text-slate-400 font-bold uppercase text-[10px]">Duración resultante:</span>
                      <span className={`px-2.5 py-1 rounded-lg border font-mono font-black tabular-nums text-xs sm:text-sm ${
                        currentIntervalMin !== null && currentIntervalMin <= 0
                          ? 'bg-red-50 text-red-600 border-red-300'
                          : 'bg-[#F8F6FC] text-[#8E0E75] border-[#D8CFF0]'
                      }`}>
                        {formatMinutes(scheduleDurationMinutes)}
                      </span>
                    </div>
                  </div>

                  {/* Mensaje de error si aplica */}
                  {scheduleError && (
                    <p className="text-xs font-bold text-red-600 bg-red-50 p-2.5 rounded-xl border border-red-200">
                      {scheduleError}
                    </p>
                  )}

                  {/* Botones de acción */}
                  <div className="flex items-center justify-end gap-2.5 pt-2 border-t-2 border-[#EAE4F5]">
                    <button
                      type="button"
                      onClick={() => setScheduleModalEntry(null)}
                      className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-[#4A4A4A] hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={isSavingSchedule || (currentIntervalMin !== null && currentIntervalMin <= 0)}
                      onClick={handleSaveSchedule}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#8E0E75] hover:bg-[#700B5C] text-white text-xs sm:text-sm font-black uppercase tracking-tight shadow-md hover:shadow-lg transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                      <span>{isSavingSchedule ? 'Guardando...' : 'Guardar Cambios'}</span>
                    </button>
                  </div>
                </div>
              );
            })()}

          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
