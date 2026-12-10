'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Plus } from 'lucide-react';
import { TaskFlowItem } from '@/lib/calendar-export';
import { NotificationsPanel } from '@/components/taskflow/notifications-panel';
import { PostItItem } from '@/types/postit';
import { ColorStripItem } from '@/components/taskflow/color-strip-item';

/** Vista semanal (L-V) de TaskFlow con notas adhesivas y panel de notificaciones. */
export function WeekView({
  weekDays,
  items,
  todayStr,
  postIts = [],
  onOpenPostIt,
  onSelectItem,
  onDeleteItem,
  onToggleStatus,
  onStartClockifyTimer,
  onOpenCreateModal,
  onSelectDate,
  onMoveItemDate,
  onQuickReschedule,
  isHeaderCollapsed = false,
}: {
  weekDays: {
    date: Date;
    dateStr: string;
    dayNumber: number;
    dayName: string;
    dayNameFull: string;
    isToday: boolean;
    isSelected: boolean;
  }[];
  items: TaskFlowItem[];
  todayStr: string;
  postIts?: PostItItem[];
  onOpenPostIt?: (postItId: string) => void;
  onSelectItem: (item: TaskFlowItem) => void;
  onDeleteItem: (id: string) => void;
  onToggleStatus: (id: string, nextStatus: TaskFlowItem['status']) => void;
  onStartClockifyTimer: (item: TaskFlowItem) => void;
  onOpenCreateModal: (defaultDate?: string) => void;
  onSelectDate: (dateStr: string) => void;
  onMoveItemDate?: (itemId: string, newDate: string) => void;
  onQuickReschedule?: (itemId: string, days?: number) => void;
  isHeaderCollapsed?: boolean;
}) {
  const [dragOverDay, setDragOverDay] = useState<string | null>(null);
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});

  const toggleDayExpanded = (dateStr: string) => {
    setExpandedDays((prev) => ({
      ...prev,
      [dateStr]: !prev[dateStr],
    }));
  };

  const MAX_INITIAL_VISIBLE = isHeaderCollapsed ? 4 : 3;

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      {/* Área Principal de Calendario: 5 Columnas Laborales (Lunes a Viernes) */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        
        {/* Cabecera de 5 Columnas: Lun a Vie */}
        <div className="grid grid-cols-5 border-b border-[#EAE4F5] bg-[#F8F6FC] shrink-0 divide-x divide-[#EAE4F5]">
          {weekDays.map((day) => {
            const isTarget = dragOverDay === day.dateStr;

            return (
              <div
                key={day.dateStr}
                onClick={() => onSelectDate(day.dateStr)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverDay !== day.dateStr) setDragOverDay(day.dateStr);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDragOverDay(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverDay(null);
                  const itemId = e.dataTransfer.getData('text/plain');
                  if (itemId && onMoveItemDate) {
                    onMoveItemDate(itemId, day.dateStr);
                  }
                }}
                className={`p-2 flex items-center justify-between transition-colors cursor-pointer ${
                  isTarget
                    ? 'bg-[#8E0E75]/20 ring-2 ring-[#8E0E75] ring-inset'
                    : day.isToday
                    ? 'bg-blue-50/50'
                    : 'hover:bg-slate-100/60'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-extrabold uppercase text-[#4A4A4A]">
                    {day.dayName}
                  </span>

                  {/* Número del día con círculo azul si es hoy */}
                  <span
                    className={`inline-flex items-center justify-center text-xs font-black rounded-full h-6 w-6 transition-all ${
                      day.isToday
                        ? 'bg-[#1A73E8] text-white shadow-xs'
                        : day.isSelected
                        ? 'bg-[#8E0E75] text-white'
                        : 'text-[#292929]'
                    }`}
                  >
                    {day.dayNumber}
                  </span>
                </div>

                {/* Botón rápido + para añadir tarea en ese día específico */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenCreateModal(day.dateStr);
                  }}
                  className="p-1 rounded-xs hover:bg-[#8E0E75] hover:text-white text-slate-400 transition-all cursor-pointer"
                  title={`Agregar tarea en ${day.dayName} ${day.dayNumber}`}
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Cuerpo de las 5 Columnas con Drag & Drop */}
        <div className="grid grid-cols-5 flex-1 min-h-0 divide-x divide-[#EAE4F5] overflow-hidden">
          {weekDays.map((day) => {
            const dayItems = items.filter((it) => it.date === day.dateStr);
            const isTarget = dragOverDay === day.dateStr;

            return (
              <div
                key={day.dateStr}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverDay !== day.dateStr) {
                    setDragOverDay(day.dateStr);
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDragOverDay(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverDay(null);
                  const itemId = e.dataTransfer.getData('text/plain');
                  if (itemId && onMoveItemDate) {
                    onMoveItemDate(itemId, day.dateStr);
                  }
                }}
                className={`p-2 flex flex-col space-y-1.5 min-h-0 h-full overflow-hidden transition-all relative ${
                  isTarget
                    ? 'bg-[#8E0E75]/10 ring-2 ring-[#8E0E75] ring-inset shadow-inner'
                    : day.isToday
                    ? 'bg-blue-50/20'
                    : 'bg-white'
                }`}
              >
                {/* Indicador visual al arrastrar encima */}
                {isTarget && (
                  <div className="py-2 px-1 text-center bg-white/95 border-2 border-dashed border-[#8E0E75] rounded-xs text-[11px] font-black uppercase text-[#8E0E75] animate-pulse shadow-sm">
                    Soltar para mover a {day.dayName} {day.dayNumber}
                  </div>
                )}

                {dayItems.length === 0 ? (
                  <div
                    onClick={() => onOpenCreateModal(day.dateStr)}
                    className="flex-1 min-h-[90px] rounded-xl border border-dashed border-slate-200 hover:border-[#8E0E75]/50 hover:bg-[#F8F6FC]/60 p-3 flex flex-col items-center justify-center text-center cursor-pointer transition-all group"
                  >
                    <Plus className="h-4 w-4 text-slate-300 group-hover:text-[#8E0E75] transition-colors" />
                    <span className="text-[11px] text-slate-400 group-hover:text-[#8E0E75] font-semibold mt-1">
                      Añadir Tarea
                    </span>
                  </div>
                ) : (
                  <>
                    {/* Tareas visibles inicialmente (hasta MAX_INITIAL_VISIBLE) */}
                    <div className="shrink-0 space-y-1.5">
                      {dayItems.slice(0, MAX_INITIAL_VISIBLE).map((item) => (
                        <ColorStripItem
                          key={item.id}
                          item={item}
                          onSelectItem={onSelectItem}
                          onDeleteItem={onDeleteItem}
                          onToggleStatus={onToggleStatus}
                          onStartClockifyTimer={onStartClockifyTimer}
                          onQuickReschedule={onQuickReschedule}
                        />
                      ))}
                    </div>

                    {/* Desplegable para tareas adicionales que no se ven en la pantalla inicial */}
                    {dayItems.length > MAX_INITIAL_VISIBLE && (() => {
                      const isExpanded = !!expandedDays[day.dateStr];
                      const hiddenItems = dayItems.slice(MAX_INITIAL_VISIBLE);

                      if (!isExpanded) {
                        return (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleDayExpanded(day.dateStr);
                            }}
                            className="shrink-0 w-full py-1.5 px-2.5 rounded-lg border-2 border-[#D8CFF0] bg-[#F8F6FC] hover:bg-[#8E0E75] hover:border-[#8E0E75] hover:text-white text-[#8E0E75] text-[11px] font-black uppercase tracking-wider flex items-center justify-between transition-all cursor-pointer shadow-2xs group"
                            title={`Desplegar ${hiddenItems.length} tareas adicionales de este día`}
                          >
                            <span className="flex items-center gap-1.5">
                              <ChevronDown className="h-3.5 w-3.5 group-hover:translate-y-0.5 transition-transform" />
                              <span>+{hiddenItems.length} más</span>
                            </span>
                            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-white group-hover:bg-white/20 text-[#8E0E75] group-hover:text-white border border-[#D8CFF0] group-hover:border-transparent">
                              Desplegar
                            </span>
                          </button>
                        );
                      }

                      return (
                        <div className="flex-1 min-h-0 flex flex-col space-y-1.5 mt-0.5 animate-in fade-in slide-in-from-top-1 duration-200">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleDayExpanded(day.dateStr);
                            }}
                            className="shrink-0 w-full py-1 px-2.5 rounded-lg border border-[#8E0E75]/30 bg-[#8E0E75]/10 hover:bg-[#8E0E75] text-[#8E0E75] hover:text-white text-[11px] font-black uppercase tracking-wider flex items-center justify-between transition-all cursor-pointer shadow-2xs group"
                            title="Plegar tareas adicionales"
                          >
                            <span className="flex items-center gap-1.5">
                              <ChevronUp className="h-3.5 w-3.5 group-hover:-translate-y-0.5 transition-transform" />
                              <span>Plegar lista</span>
                            </span>
                            <span className="text-[10px] font-bold opacity-80">
                              {hiddenItems.length} adicionales
                            </span>
                          </button>

                          {/* Contenedor desplegado con scroll interno que llega HASTA ABAJO DEL TODO de la página */}
                          <div className="flex-1 min-h-0 overflow-y-auto pr-1 rounded-xl border border-[#D8CFF0] bg-[#F8F6FC]/70 p-1.5 shadow-2xs space-y-1.5">
                            {hiddenItems.map((item) => (
                              <ColorStripItem
                                key={item.id}
                                item={item}
                                onSelectItem={onSelectItem}
                                onDeleteItem={onDeleteItem}
                                onToggleStatus={onToggleStatus}
                                onStartClockifyTimer={onStartClockifyTimer}
                                onQuickReschedule={onQuickReschedule}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Espacio inferior clicable cuando hay pocas tareas */}
                    {dayItems.length <= MAX_INITIAL_VISIBLE && (
                      <div
                        onClick={() => onOpenCreateModal(day.dateStr)}
                        className="flex-1 min-h-4 cursor-pointer"
                        title={`Añadir tarea en ${day.dayName} ${day.dayNumber}`}
                      />
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Panel de Notificaciones y Recordatorios en el espacio de Sábados y Domingos */}
      <div className="w-72 xl:w-80 shrink-0 h-full border-l border-[#D8CFF0] flex flex-col overflow-hidden bg-[#FAF9FD]">
        <NotificationsPanel postIts={postIts} onOpenPostIt={onOpenPostIt} />
      </div>
    </div>
  );
}
