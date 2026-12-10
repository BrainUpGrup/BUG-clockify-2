'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Calendar as CalendarIcon,
  Clock,
  Plus,
  CheckCircle2,
  X,
  RotateCw,
  StickyNote,
  List,
} from 'lucide-react';
import { AnimatedDownloadIcon } from '@/components/ui/animated-download-icon';
import { TaskFlowItem, downloadAllEventsIcs } from '@/lib/calendar-export';
import { PostItItem } from '@/types/postit';
import { ColorStripItem } from '@/components/taskflow/color-strip-item';
import { MONTH_NAMES, DAY_NAMES, DAY_NAMES_FULL } from '@/components/taskflow/views/calendar-constants';

function CalendarViewLoader() {
  return (
    <div className="flex-1 flex items-center justify-center p-8 text-xs font-semibold text-[#4A4A4A]">
      Cargando vista del calendario...
    </div>
  );
}

const WeekView = dynamic(
  () => import('@/components/taskflow/views/week-view').then((mod) => mod.WeekView),
  { loading: () => <CalendarViewLoader /> }
);
const DayView = dynamic(
  () => import('@/components/taskflow/views/day-view').then((mod) => mod.DayView),
  { loading: () => <CalendarViewLoader /> }
);
const MonthView = dynamic(
  () => import('@/components/taskflow/views/month-view').then((mod) => mod.MonthView),
  { loading: () => <CalendarViewLoader /> }
);
const YearView = dynamic(
  () => import('@/components/taskflow/views/year-view').then((mod) => mod.YearView),
  { loading: () => <CalendarViewLoader /> }
);
export type CalendarViewType = 'day' | 'week' | 'month' | 'year';

interface NativeCalendarProps {
  items: TaskFlowItem[];
  postIts?: PostItItem[];
  onOpenPostIt?: (postItId?: string) => void;
  onSelectItem: (item: TaskFlowItem) => void;
  onDeleteItem: (itemId: string) => void;
  onToggleStatus: (itemId: string, nextStatus: TaskFlowItem['status']) => void;
  onStartClockifyTimer: (item: TaskFlowItem) => void;
  onOpenCreateModal: (defaultDate?: string) => void;
  onRescheduleOverdue?: () => void;
  onMoveItemDate?: (itemId: string, newDate: string) => void;
  onQuickReschedule?: (itemId: string, days?: number) => void;
  currentUserName: string;
  isHeaderCollapsed?: boolean;
  onToggleHeaderCollapse?: () => void;
  onChangeViewMode?: (mode: 'calendar' | 'postits' | 'list') => void;
  viewMode?: 'calendar' | 'postits' | 'list';
}


type PopupType = 'none' | 'day_details' | 'urgent_warnings' | 'goods_done' | 'meetings';

export function NativeCalendar({
  items,
  postIts = [],
  onOpenPostIt,
  onSelectItem,
  onDeleteItem,
  onToggleStatus,
  onStartClockifyTimer,
  onOpenCreateModal,
  onRescheduleOverdue,
  onMoveItemDate,
  onQuickReschedule,
  currentUserName,
  isHeaderCollapsed = false,
  onToggleHeaderCollapse,
  onChangeViewMode,
  viewMode = 'calendar',
}: NativeCalendarProps) {
  // Vista activa: por defecto 'week' para mostrar el formato tira de colores tipo Asana / Google Calendar
  const [viewType, setViewType] = useState<CalendarViewType>('week');
  
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const todayStr = new Date().toISOString().split('T')[0];
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  // Tareas pendientes vencidas (anteriores a hoy y no completadas)
  const overdueItems = items.filter(it => it.status !== 'done' && it.date < todayStr);

  // Estado del Pop-up activo para advertencias, cosas buenas o detalles de día
  const [activePopup, setActivePopup] = useState<PopupType>('none');

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  // Navegación adaptable según la vista activa
  const handlePrev = () => {
    const next = new Date(currentDate);
    if (viewType === 'day') {
      next.setDate(next.getDate() - 1);
    } else if (viewType === 'week') {
      next.setDate(next.getDate() - 7);
    } else if (viewType === 'month') {
      next.setMonth(next.getMonth() - 1);
    } else if (viewType === 'year') {
      next.setFullYear(next.getFullYear() - 1);
    }
    setCurrentDate(next);
    setSelectedDate(next.toISOString().split('T')[0]);
  };

  const handleNext = () => {
    const next = new Date(currentDate);
    if (viewType === 'day') {
      next.setDate(next.getDate() + 1);
    } else if (viewType === 'week') {
      next.setDate(next.getDate() + 7);
    } else if (viewType === 'month') {
      next.setMonth(next.getMonth() + 1);
    } else if (viewType === 'year') {
      next.setFullYear(next.getFullYear() + 1);
    }
    setCurrentDate(next);
    setSelectedDate(next.toISOString().split('T')[0]);
  };

  const handleGoToday = () => {
    const now = new Date();
    setCurrentDate(now);
    setSelectedDate(now.toISOString().split('T')[0]);
  };

  // Desplazamiento manual rápido de tarea a mañana o siguiente día hábil en cualquier momento
  const handleQuickReschedule = (itemId: string, days: number = 1) => {
    if (onQuickReschedule) {
      onQuickReschedule(itemId, days);
      return;
    }
    const item = items.find((i) => i.id === itemId);
    if (!item || !onMoveItemDate) return;
    const cur = new Date(item.date + 'T00:00:00');
    cur.setDate(cur.getDate() + days);
    if (cur.getDay() === 6) cur.setDate(cur.getDate() + 2); // Sábado -> Lunes
    if (cur.getDay() === 0) cur.setDate(cur.getDate() + 1); // Domingo -> Lunes
    const newDateStr = cur.toISOString().split('T')[0];
    onMoveItemDate(itemId, newDateStr);
  };

  // Cálculo de los días de la semana laboral (Lunes a Viernes, excluyendo Sábados y Domingos)
  const currentDayOfWeek = (currentDate.getDay() + 6) % 7; // Lun=0, Dom=6
  const mondayOfWeek = new Date(currentDate);
  mondayOfWeek.setDate(currentDate.getDate() - currentDayOfWeek);

  const weekDays = Array.from({ length: 5 }, (_, i) => {
    const d = new Date(mondayOfWeek);
    d.setDate(mondayOfWeek.getDate() + i);
    const dateStr = d.toISOString().split('T')[0];
    return {
      date: d,
      dateStr,
      dayNumber: d.getDate(),
      dayName: DAY_NAMES[i],
      dayNameFull: DAY_NAMES_FULL[i],
      isToday: dateStr === todayStr,
      isSelected: dateStr === selectedDate,
    };
  });

  const fridayOfWeek = weekDays[4].date;

  // Cuadrícula del mes
  const firstDayOfMonth = new Date(year, month, 1);
  let startingDayOfWeek = firstDayOfMonth.getDay() - 1;
  if (startingDayOfWeek === -1) startingDayOfWeek = 6;

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();

  interface DayCell {
    dateStr: string;
    dayNumber: number;
    isCurrentMonth: boolean;
    isToday: boolean;
    isSelected: boolean;
  }

  const monthCells: DayCell[] = [];

  for (let i = startingDayOfWeek - 1; i >= 0; i--) {
    const d = daysInPrevMonth - i;
    const prevMonthIdx = month === 0 ? 11 : month - 1;
    const prevYear = month === 0 ? year - 1 : year;
    const dateStr = `${prevYear}-${String(prevMonthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    monthCells.push({
      dateStr,
      dayNumber: d,
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
      isSelected: dateStr === selectedDate,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    monthCells.push({
      dateStr,
      dayNumber: d,
      isCurrentMonth: true,
      isToday: dateStr === todayStr,
      isSelected: dateStr === selectedDate,
    });
  }

  const remainingCells = 7 - (monthCells.length % 7);
  if (remainingCells < 7) {
    for (let d = 1; d <= remainingCells; d++) {
      const nextMonthIdx = month === 11 ? 0 : month + 1;
      const nextYear = month === 11 ? year + 1 : year;
      const dateStr = `${nextYear}-${String(nextMonthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      monthCells.push({
        dateStr,
        dayNumber: d,
        isCurrentMonth: false,
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDate,
      });
    }
  }

  // Tareas filtradas por fecha o categoría para los Popups
  const selectedDayItems = items.filter((item) => item.date === selectedDate);
  const currentMonthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const monthItems = items.filter(it => it.date.startsWith(currentMonthPrefix));
  const monthMeetings = monthItems.filter(it => it.type === 'meeting');
  const monthPending = monthItems.filter(it => it.status !== 'done');
  const monthDone = monthItems.filter(it => it.status === 'done');

  // Título dinámico según vista
  const getHeaderTitle = () => {
    if (viewType === 'day') {
      const d = new Date(selectedDate + 'T00:00:00');
      const dayIdx = (d.getDay() + 6) % 7;
      return `${DAY_NAMES_FULL[dayIdx]}, ${d.getDate()} de ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
    }
    if (viewType === 'week') {
      const startMonth = MONTH_NAMES[mondayOfWeek.getMonth()];
      const endMonth = MONTH_NAMES[fridayOfWeek.getMonth()];
      if (startMonth === endMonth) {
        return `${mondayOfWeek.getDate()} - ${fridayOfWeek.getDate()} de ${startMonth} ${fridayOfWeek.getFullYear()}`;
      }
      return `${mondayOfWeek.getDate()} ${startMonth} - ${fridayOfWeek.getDate()} ${endMonth} ${fridayOfWeek.getFullYear()}`;
    }
    if (viewType === 'month') {
      return `${MONTH_NAMES[month]} ${year}`;
    }
    return `Año ${year}`;
  };

  const handleCellClick = (dateStr: string) => {
    setSelectedDate(dateStr);
    setCurrentDate(new Date(dateStr + 'T00:00:00'));
    setActivePopup('day_details');
  };

  return (
    <div className="flex flex-col h-full w-full space-y-2 min-h-0 overflow-hidden">
      
      {/* BARRA SUPERIOR DE TASKFLOW: MODO COMPLETO VS MODO PORTÁTIL PLEGADO */}
      {!isHeaderCollapsed ? (
        <div className="bg-white border-2 border-[#D8CFF0] rounded-lg px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-3 shrink-0">
          
          {/* Navegación < Hoy > + Título del Período */}
          <div className="flex items-center gap-3">
            <div className="flex items-center rounded-md border-2 border-[#D8CFF0] bg-[#F8F6FC] p-1 shadow-2xs">
              <button
                type="button"
                onClick={handlePrev}
                className="p-1.5 rounded-md hover:bg-white text-[#4A4A4A] hover:text-[#8E0E75] transition-all cursor-pointer"
                title="Período anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleGoToday}
                className="px-3.5 py-1 text-xs font-black uppercase tracking-wider text-[#8E0E75] hover:bg-white rounded-md transition-all cursor-pointer"
                title="Ir a hoy"
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="p-1.5 rounded-md hover:bg-white text-[#4A4A4A] hover:text-[#8E0E75] transition-all cursor-pointer"
                title="Período siguiente"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <h2 className="text-sm sm:text-base font-black tracking-tight text-[#292929]">
              {getHeaderTitle()}
            </h2>
          </div>

          {/* SELECTOR DE VISTAS TIPO GOOGLE CALENDAR (DÍA, SEMANA, MES, AÑO) */}
          <div className="flex items-center rounded-md bg-[#F8F6FC] p-1 border-2 border-[#D8CFF0] text-xs font-black uppercase tracking-wider shadow-2xs">
            <button
              type="button"
              onClick={() => setViewType('day')}
              className={`px-3.5 py-1.5 rounded-md transition-all cursor-pointer ${
                viewType === 'day'
                  ? 'bg-[#8E0E75] text-white shadow-xs'
                  : 'text-[#4A4A4A] hover:text-[#292929]'
              }`}
            >
              Día
            </button>
            <button
              type="button"
              onClick={() => setViewType('week')}
              className={`px-3.5 py-1.5 rounded-md transition-all cursor-pointer ${
                viewType === 'week'
                  ? 'bg-[#8E0E75] text-white shadow-xs'
                  : 'text-[#4A4A4A] hover:text-[#292929]'
              }`}
            >
              Semana
            </button>
            <button
              type="button"
              onClick={() => setViewType('month')}
              className={`px-3.5 py-1.5 rounded-md transition-all cursor-pointer ${
                viewType === 'month'
                  ? 'bg-[#8E0E75] text-white shadow-xs'
                  : 'text-[#4A4A4A] hover:text-[#292929]'
              }`}
            >
              Mes
            </button>
            <button
              type="button"
              onClick={() => setViewType('year')}
              className={`px-3.5 py-1.5 rounded-md transition-all cursor-pointer ${
                viewType === 'year'
                  ? 'bg-[#8E0E75] text-white shadow-xs'
                  : 'text-[#4A4A4A] hover:text-[#292929]'
              }`}
            >
              Año
            </button>
          </div>

          {/* Popups Interactivos de Control: Advertencias y Tareas Hechas */}
          <div className="flex items-center gap-2 text-xs">
            {/* Botón de auto-desplazamiento de tareas pendientes vencidas */}
            {onRescheduleOverdue && overdueItems.length > 0 && (
              <button
                type="button"
                onClick={onRescheduleOverdue}
                className="px-3 py-1.5 rounded-md bg-purple-50 hover:bg-purple-100 text-[#8E0E75] border-2 border-[#8E0E75]/40 font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-xs animate-pulse hover:scale-105 active:scale-95"
                title="Desplazar automáticamente las tareas no completadas a hoy para mantenerlas como recordatorio activo"
              >
                <RotateCw className="h-3.5 w-3.5 text-[#8E0E75]" />
                <span>Desplazar {overdueItems.length} vencidas</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActivePopup('urgent_warnings')}
              className={`px-3 py-1.5 rounded-md border font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs hover:scale-105 active:scale-95 ${
                monthPending.length > 0
                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                  : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
              }`}
              title="Abrir tareas pendientes de este mes"
            >
              <Clock className="h-3.5 w-3.5 text-amber-600" />
              <span>{monthPending.length} Pendientes</span>
            </button>

            <button
              type="button"
              onClick={() => setActivePopup('goods_done')}
              className="px-3 py-1.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs hover:scale-105 active:scale-95"
              title="Abrir tareas completadas con éxito"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              <span>{monthDone.length} Hechas</span>
            </button>

            <button
              type="button"
              onClick={() => setActivePopup('meetings')}
              className="px-3 py-1.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs hidden sm:flex hover:scale-105 active:scale-95"
              title="Abrir reuniones agendadas"
            >
              <Clock className="h-3.5 w-3.5 text-blue-600" />
              <span>{monthMeetings.length} Reuniones</span>
            </button>
          </div>

          {/* Acciones de Calendario: Exportar .ics, Ayudas, Plegar Cabeceras y Añadir Tarea */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadAllEventsIcs(items, `BrainUp_Calendario_${viewType}_${year}.ics`)}
              className="group/download inline-flex items-center gap-1.5 p-2 rounded-md border-2 border-[#D8CFF0] bg-white hover:border-[#8E0E75] text-[#292929] shadow-2xs transition-all cursor-pointer"
              title="Exportar a .ics (Google Calendar / Outlook)"
              aria-label="Exportar calendario a archivo .ics"
            >
              <AnimatedDownloadIcon className="h-4 w-4 text-[#8E0E75]" />
            </button>

            {/* Botón de Microayudas y Atajos */}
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
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-md border-2 border-[#D8CFF0] bg-[#F8F6FC] hover:border-[#8E0E75] text-[#8E0E75] text-xs font-bold transition-all cursor-pointer shadow-2xs"
              title="Ver atajos de teclado y ayudas (Pulsa ?)"
              aria-label="Atajos de teclado"
            >
              <kbd className="text-[10px] font-mono font-black bg-white px-1.5 py-0.2 rounded border border-[#D8CFF0] text-[#191654]">?</kbd>
            </button>

            {/* Botón Plegar Secciones 1 y 2 (Modo Portátil Amplio) */}
            {onToggleHeaderCollapse && (
              <button
                type="button"
                onClick={onToggleHeaderCollapse}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border-2 border-[#D8CFF0] bg-[#F8F6FC] hover:border-[#8E0E75] hover:bg-[#8E0E75] hover:text-white text-[#8E0E75] text-xs font-black transition-all cursor-pointer shadow-2xs group"
                title="Plegar secciones 1 y 2 para maximizar el área en pantalla (Modo Portátil Amplio)"
                aria-label="Plegar cabeceras"
              >
                <ChevronUp className="h-4 w-4 group-hover:-translate-y-0.5 transition-transform" />
                <span className="hidden sm:inline">Plegar</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenCreateModal(selectedDate)}
              className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-md bg-[#8E0E75] hover:bg-[#700B5C] text-white text-sm font-bold shadow-md transition-all cursor-pointer"
              title="Agregar tarea o entregable (Atajo: Ctrl + N)"
            >
              <Plus className="h-4 w-4" />
              <span>Agregar tarea</span>
              <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-white/20 text-white border border-white/30 ml-0.5">
                Ctrl N
              </kbd>
            </button>
          </div>
        </div>
      ) : (
        /* MODO PORTÁTIL AMPLIO: Barra compacta de una sola línea (36px) que sustituye las Secciones 1 y 2 */
        <div className="bg-white border-2 border-[#D8CFF0] rounded-xl px-2.5 py-1.5 shadow-2xs flex items-center justify-between gap-3 shrink-0 animate-in fade-in duration-200">
          {/* Izquierda: Botón Desplegar + Período (< Hoy > Rango de Fechas) */}
          <div className="flex items-center gap-2 shrink-0">
            {onToggleHeaderCollapse && (
              <button
                type="button"
                onClick={onToggleHeaderCollapse}
                className="p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-[#8E0E75] hover:bg-[#700B5C] text-white text-xs font-black flex items-center gap-1.5 shadow-xs transition-all cursor-pointer hover:scale-102 active:scale-98 shrink-0"
                title="Desplegar secciones 1 y 2 (Filtros, vistas y estadísticas)"
                aria-label="Desplegar cabeceras"
              >
                <ChevronDown className="h-4 w-4 stroke-[2.5]" />
                <span className="hidden md:inline">Desplegar</span>
              </button>
            )}

            {/* Navegación rápida < Hoy > + Título del período */}
            <div className="flex items-center rounded-lg border border-[#D8CFF0] bg-[#F8F6FC] p-0.5 text-xs shrink-0">
              <button
                type="button"
                onClick={handlePrev}
                className="p-1 rounded hover:bg-white text-[#4A4A4A] hover:text-[#8E0E75] transition-all cursor-pointer"
                title="Período anterior"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleGoToday}
                className="px-2 py-0.5 text-[11px] font-black uppercase text-[#8E0E75] hover:bg-white rounded transition-all cursor-pointer"
                title="Ir a hoy"
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="p-1 rounded hover:bg-white text-[#4A4A4A] hover:text-[#8E0E75] transition-all cursor-pointer"
                title="Período siguiente"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <span className="text-xs sm:text-sm font-black text-[#292929] tabular-nums whitespace-nowrap">
              {getHeaderTitle()}
            </span>
          </div>

          {/* Centro: EL MÓDULO DE LA FOTO 1 (Conmutador de Vistas con Pastilla) */}
          {onChangeViewMode && (
            <div className="flex items-center justify-center shrink-0">
              <div className="relative flex items-center rounded-2xl bg-[#F8F6FC] p-0.5 border-2 border-[#D8CFF0] text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider select-none shadow-2xs">
                <button
                  type="button"
                  onClick={() => onChangeViewMode('calendar')}
                  className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl transition-all duration-200 cursor-pointer ${
                    viewMode === 'calendar'
                      ? 'bg-[#8E0E75] text-white font-black shadow-xs'
                      : 'text-[#4A4A4A] font-bold hover:text-[#8E0E75]'
                  }`}
                >
                  <CalendarIcon className={`h-3.5 w-3.5 shrink-0 ${viewMode === 'calendar' ? 'text-white' : 'text-[#8E0E75]'}`} />
                  <span>Calendario (L-V)</span>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeViewMode('postits')}
                  className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl transition-all duration-200 cursor-pointer ${
                    viewMode === 'postits'
                      ? 'bg-[#8E0E75] text-white font-black shadow-xs'
                      : 'text-[#4A4A4A] font-bold hover:text-[#8E0E75]'
                  }`}
                >
                  <StickyNote className={`h-3.5 w-3.5 shrink-0 ${viewMode === 'postits' ? 'text-white' : 'text-[#8E0E75]'}`} />
                  <span>Mural de Post-its</span>
                  {postIts && postIts.length > 0 && (
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                      viewMode === 'postits' ? 'bg-white/25 text-white' : 'bg-[#D8CFF0] text-[#8E0E75]'
                    }`}>
                      {postIts.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onChangeViewMode('list')}
                  className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl transition-all duration-200 cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-[#8E0E75] text-white font-black shadow-xs'
                      : 'text-[#4A4A4A] font-bold hover:text-[#8E0E75]'
                  }`}
                >
                  <List className={`h-3.5 w-3.5 shrink-0 ${viewMode === 'list' ? 'text-white' : 'text-[#8E0E75]'}`} />
                  <span>Lista</span>
                </button>
              </div>
            </div>
          )}

          {/* Derecha: Selector de vistas Día | Semana | Mes | Año + Badges + Nueva tarea */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Selector de vistas Día | Semana | Mes | Año */}
            <div className="hidden lg:flex items-center rounded-lg bg-[#F8F6FC] p-0.5 border border-[#D8CFF0] text-[11px] font-black uppercase shadow-2xs">
              {(['day', 'week', 'month', 'year'] as CalendarViewType[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setViewType(v)}
                  className={`px-2 py-0.5 sm:px-2.5 rounded transition-all cursor-pointer ${
                    viewType === v
                      ? 'bg-[#8E0E75] text-white shadow-xs'
                      : 'text-[#4A4A4A] hover:text-[#292929]'
                  }`}
                >
                  {v === 'day' ? 'Día' : v === 'week' ? 'Semana' : v === 'month' ? 'Mes' : 'Año'}
                </button>
              ))}
            </div>

            {/* Badges rápidos pendientes / hechas */}
            <div className="hidden 2xl:flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setActivePopup('urgent_warnings')}
                className={`px-2 py-0.5 rounded border font-bold cursor-pointer transition-all ${
                  monthPending.length > 0
                    ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                    : 'bg-slate-50 text-slate-500 border-slate-200'
                }`}
                title="Ver tareas pendientes de este mes"
              >
                {monthPending.length} pend.
              </button>
              <button
                type="button"
                onClick={() => setActivePopup('goods_done')}
                className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold hover:bg-emerald-100 cursor-pointer transition-all"
                title="Ver tareas completadas"
              >
                {monthDone.length} hechas
              </button>
            </div>

            {/* Botón rápido Añadir Tarea */}
            <button
              type="button"
              onClick={() => onOpenCreateModal(selectedDate)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#8E0E75] hover:bg-[#700B5C] text-white text-xs font-bold shadow-xs transition-all cursor-pointer hover:scale-102 active:scale-98"
              title="Agregar tarea (Atajo: Ctrl + N)"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Nueva tarea</span>
            </button>
          </div>
        </div>
      )}

      {/* ÁREA DE CONTENIDO PRINCIPAL: RENDERIZADO SEGÚN VISTA ACTIVA */}
      <div className="flex-1 min-h-0 bg-white border border-[#D8CFF0] rounded-2xl shadow-xs overflow-hidden flex flex-col">
        {viewType === 'week' && (
          <WeekView
            weekDays={weekDays}
            items={items}
            todayStr={todayStr}
            postIts={postIts}
            onOpenPostIt={onOpenPostIt}
            onSelectItem={onSelectItem}
            onDeleteItem={onDeleteItem}
            onToggleStatus={onToggleStatus}
            onStartClockifyTimer={onStartClockifyTimer}
            onOpenCreateModal={onOpenCreateModal}
            onMoveItemDate={onMoveItemDate}
            onQuickReschedule={handleQuickReschedule}
            onSelectDate={(d) => {
              setSelectedDate(d);
              setCurrentDate(new Date(d + 'T00:00:00'));
            }}
            isHeaderCollapsed={isHeaderCollapsed}
          />
        )}

        {viewType === 'day' && (
          <DayView
            selectedDate={selectedDate}
            items={items}
            onSelectItem={onSelectItem}
            onDeleteItem={onDeleteItem}
            onToggleStatus={onToggleStatus}
            onStartClockifyTimer={onStartClockifyTimer}
            onOpenCreateModal={onOpenCreateModal}
            onMoveItemDate={onMoveItemDate}
            onQuickReschedule={handleQuickReschedule}
          />
        )}

        {viewType === 'month' && (
          <MonthView
            monthCells={monthCells}
            items={items}
            todayStr={todayStr}
            onSelectItem={onSelectItem}
            onDeleteItem={onDeleteItem}
            onToggleStatus={onToggleStatus}
            onStartClockifyTimer={onStartClockifyTimer}
            onOpenCreateModal={onOpenCreateModal}
            onMoveItemDate={onMoveItemDate}
            onQuickReschedule={handleQuickReschedule}
            onCellClick={handleCellClick}
          />
        )}

        {viewType === 'year' && (
          <YearView
            year={year}
            items={items}
            todayStr={todayStr}
            onSelectDate={(dateStr) => {
              setSelectedDate(dateStr);
              setCurrentDate(new Date(dateStr + 'T00:00:00'));
              setViewType('week'); // Al clicar en día del año, abre la semana con las tiras de colores
            }}
            onSelectMonth={(m) => {
              const d = new Date(year, m, 1);
              setCurrentDate(d);
              setViewType('month');
            }}
          />
        )}
      </div>

      {/* POP-UPS MODALES INTERACTIVOS */}
      {/* 1. Detalles del Día Seleccionado */}
      {activePopup === 'day_details' && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#D8CFF0] rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in duration-200">
            <div className="p-4 border-b border-[#EAE4F5] bg-[#F8F6FC] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-[#8E0E75] text-white">
                  <CalendarIcon className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs font-black uppercase tracking-tight text-[#292929]">
                    ACTIVIDADES DEL DÍA: <span className="text-[#8E0E75]">{selectedDate.split('-').reverse().join('/')}</span>
                  </h3>
                  <p className="text-[11px] text-[#4A4A4A]">
                    {selectedDayItems.length} actividad(es) agendada(s)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActivePopup('none');
                    onOpenCreateModal(selectedDate);
                  }}
                  className="px-2.5 py-1 rounded-xl bg-[#8E0E75] hover:bg-[#700B5C] text-white text-[11px] font-extrabold uppercase tracking-wider cursor-pointer"
                >
                  <Plus className="h-3 w-3 inline mr-1" />
                  Añadir aquí
                </button>
                <button
                  type="button"
                  onClick={() => setActivePopup('none')}
                  className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-400 hover:text-[#292929]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              {selectedDayItems.length === 0 ? (
                <div className="py-8 text-center bg-[#F8F6FC] rounded-xl border border-dashed border-[#D8CFF0] space-y-2">
                  <p className="text-xs text-[#4A4A4A]">No hay entregables ni reuniones para este día.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePopup('none');
                      onOpenCreateModal(selectedDate);
                    }}
                    className="text-xs font-extrabold text-[#8E0E75] hover:underline cursor-pointer"
                  >
                    Programar tarea o reunión ahora
                  </button>
                </div>
              ) : (
                selectedDayItems.map((item) => (
                  <ColorStripItem
                    key={item.id}
                    item={item}
                    onSelectItem={(it) => {
                      setActivePopup('none');
                      onSelectItem(it);
                    }}
                    onDeleteItem={onDeleteItem}
                    onToggleStatus={onToggleStatus}
                    onStartClockifyTimer={onStartClockifyTimer}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Tareas Pendientes del Mes */}
      {activePopup === 'urgent_warnings' && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border-2 border-amber-500 rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in duration-200">
            <div className="p-4 border-b border-amber-100 bg-amber-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-600 text-white">
                  <Clock className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs font-black uppercase tracking-tight text-amber-900">
                    TAREAS PENDIENTES DEL MES
                  </h3>
                  <p className="text-[11px] text-amber-700">
                    {monthPending.length} actividad(es) pendientes por completar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActivePopup('none')}
                className="p-1.5 rounded-lg hover:bg-amber-100 text-amber-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              {monthPending.length === 0 ? (
                <div className="py-8 text-center bg-amber-50/50 rounded-xl text-amber-800 text-xs">
                  Excelente: No hay tareas pendientes este mes.
                </div>
              ) : (
                monthPending.map((item) => (
                  <ColorStripItem
                    key={item.id}
                    item={item}
                    onSelectItem={(it) => {
                      setActivePopup('none');
                      onSelectItem(it);
                    }}
                    onDeleteItem={onDeleteItem}
                    onToggleStatus={onToggleStatus}
                    onStartClockifyTimer={onStartClockifyTimer}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. Tareas Hechas y Completadas */}
      {activePopup === 'goods_done' && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border-2 border-emerald-500 rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in duration-200">
            <div className="p-4 border-b border-emerald-100 bg-emerald-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-600 text-white">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs font-black uppercase tracking-tight text-emerald-900">
                    TAREAS COMPLETADAS
                  </h3>
                  <p className="text-[11px] text-emerald-700">
                    {monthDone.length} entregable(s) finalizado(s) con éxito
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActivePopup('none')}
                className="p-1.5 rounded-lg hover:bg-emerald-100 text-emerald-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              {monthDone.length === 0 ? (
                <div className="py-8 text-center bg-emerald-50/50 rounded-xl text-emerald-800 text-xs">
                  Aún no has completado tareas este mes. ¡A por ellas!
                </div>
              ) : (
                monthDone.map((item) => (
                  <ColorStripItem
                    key={item.id}
                    item={item}
                    onSelectItem={(it) => {
                      setActivePopup('none');
                      onSelectItem(it);
                    }}
                    onDeleteItem={onDeleteItem}
                    onToggleStatus={onToggleStatus}
                    onStartClockifyTimer={onStartClockifyTimer}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. Reuniones Programadas */}
      {activePopup === 'meetings' && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border-2 border-blue-500 rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in duration-200">
            <div className="p-4 border-b border-blue-100 bg-blue-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-600 text-white">
                  <Clock className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs font-black uppercase tracking-tight text-blue-900">
                    REUNIONES Y CITAS DE EQUIPO
                  </h3>
                  <p className="text-[11px] text-blue-700">
                    {monthMeetings.length} reunión(es) agendada(s)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActivePopup('none')}
                className="p-1.5 rounded-lg hover:bg-blue-100 text-blue-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              {monthMeetings.length === 0 ? (
                <div className="py-8 text-center bg-[#F8F6FC] rounded-xl text-slate-500 text-xs">
                  No hay reuniones programadas para este mes.
                </div>
              ) : (
                monthMeetings.map((item) => (
                  <ColorStripItem
                    key={item.id}
                    item={item}
                    onSelectItem={(it) => {
                      setActivePopup('none');
                      onSelectItem(it);
                    }}
                    onDeleteItem={onDeleteItem}
                    onToggleStatus={onToggleStatus}
                    onStartClockifyTimer={onStartClockifyTimer}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
