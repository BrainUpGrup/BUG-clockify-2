'use client';

import React from 'react';
import { Calendar as CalendarIcon, Plus } from 'lucide-react';
import { TaskFlowItem } from '@/lib/calendar-export';
import { ColorStripItem } from '@/components/taskflow/color-strip-item';

/** Vista diaria de agenda horaria en TaskFlow. */
export function DayView({
  selectedDate,
  items,
  onSelectItem,
  onDeleteItem,
  onToggleStatus,
  onStartClockifyTimer,
  onOpenCreateModal,
  onMoveItemDate,
  onQuickReschedule,
}: {
  selectedDate: string;
  items: TaskFlowItem[];
  onSelectItem: (item: TaskFlowItem) => void;
  onDeleteItem: (id: string) => void;
  onToggleStatus: (id: string, nextStatus: TaskFlowItem['status']) => void;
  onStartClockifyTimer: (item: TaskFlowItem) => void;
  onOpenCreateModal: (defaultDate?: string) => void;
  onMoveItemDate?: (itemId: string, newDate: string) => void;
  onQuickReschedule?: (itemId: string, days?: number) => void;
}) {
  const dayItems = items.filter((it) => it.date === selectedDate);
  const hours = Array.from({ length: 13 }, (_, i) => String(i + 8).padStart(2, '0') + ':00');

  const pendingItems = dayItems.filter((it) => it.status !== 'done');
  const doneItems = dayItems.filter((it) => it.status === 'done');
  const totalHours = dayItems.reduce((acc, it) => acc + (it.estimatedHours || 1), 0);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-4 space-y-4">
      {/* Resumen Superior del Día */}
      <div className="p-3 bg-[#F8F6FC] border border-[#D8CFF0] rounded-lg flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-[#8E0E75] text-white">
            <CalendarIcon className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-tight text-[#292929]">
              AGENDA Y ENTREGABLES: <span className="text-[#8E0E75]">{selectedDate.split('-').reverse().join('/')}</span>
            </h3>
            <p className="text-[11px] text-[#4A4A4A]">
              {dayItems.length} actividad(es) agendada(s) · {totalHours}h estimadas de trabajo
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-bold">
          <span className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
            {pendingItems.length} Pendientes
          </span>
          <span className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
            {doneItems.length} Hechas
          </span>
          <button
            type="button"
            onClick={() => onOpenCreateModal(selectedDate)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#8E0E75] text-white hover:bg-[#700B5C] transition-all cursor-pointer font-extrabold uppercase"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Añadir Tarea en este Día</span>
          </button>
        </div>
      </div>

      {/* Sección 1: Tiras de Colores del Día (Formato Tira Horizontal) */}
      <div className="space-y-2">
        <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A]">
          Tiras de Tareas y Entregables del Día ({dayItems.length})
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
          {dayItems.length === 0 ? (
            <div className="col-span-full py-6 text-center bg-[#F8F6FC] rounded-xl border border-dashed border-[#D8CFF0] text-xs text-slate-500">
              No hay tareas agendadas para hoy. Haz clic en "Añadir Tarea en este Día".
            </div>
          ) : (
            dayItems.map((item) => (
              <ColorStripItem
                key={item.id}
                item={item}
                onSelectItem={onSelectItem}
                onDeleteItem={onDeleteItem}
                onToggleStatus={onToggleStatus}
                onStartClockifyTimer={onStartClockifyTimer}
                onQuickReschedule={onQuickReschedule}
              />
            ))
          )}
        </div>
      </div>

      {/* Sección 2: Cronograma Horario (08:00 - 20:00 estilo Google Calendar) */}
      <div className="space-y-2 pt-2 border-t border-[#EAE4F5]">
        <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A]">
          Cronograma Horario (08:00 - 20:00)
        </h4>
        <div className="border border-[#D8CFF0] rounded-lg divide-y divide-[#EAE4F5] bg-white">
          {hours.map((hourStr) => {
            const hourPrefix = hourStr.slice(0, 2);
            const hourItems = dayItems.filter((it) => it.startTime && it.startTime.startsWith(hourPrefix));

            return (
              <div
                key={hourStr}
                onClick={() => onOpenCreateModal(selectedDate)}
                className="flex items-center min-h-[46px] p-2 hover:bg-[#F8F6FC]/60 transition-colors cursor-pointer group"
              >
                <div className="w-16 shrink-0 text-xs font-mono font-bold text-slate-400 group-hover:text-[#8E0E75]">
                  {hourStr}
                </div>
                <div className="flex-1 flex flex-wrap gap-1.5 items-center">
                  {hourItems.length === 0 ? (
                    <span className="text-[11px] text-slate-300 group-hover:text-[#8E0E75] italic flex items-center gap-1">
                      <Plus className="h-2.5 w-2.5" />
                      <span>Clic para programar en este horario</span>
                    </span>
                  ) : (
                    hourItems.map((item) => (
                      <div key={item.id} onClick={(e) => e.stopPropagation()} className="max-w-md w-full">
                        <ColorStripItem
                          item={item}
                          onSelectItem={onSelectItem}
                          onDeleteItem={onDeleteItem}
                          onToggleStatus={onToggleStatus}
                          onStartClockifyTimer={onStartClockifyTimer}
                          onQuickReschedule={onQuickReschedule}
                        />
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
