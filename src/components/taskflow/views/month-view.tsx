'use client';

import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { TaskFlowItem } from '@/lib/calendar-export';
import { ColorStripItem } from '@/components/taskflow/color-strip-item';
import { DAY_NAMES } from './calendar-constants';

/** Vista mensual en rejilla de 7 columnas para TaskFlow. */
export function MonthView({
  monthCells,
  items,
  todayStr,
  onSelectItem,
  onDeleteItem,
  onToggleStatus,
  onStartClockifyTimer,
  onOpenCreateModal,
  onCellClick,
  onMoveItemDate,
  onQuickReschedule,
}: {
  monthCells: {
    dateStr: string;
    dayNumber: number;
    isCurrentMonth: boolean;
    isToday: boolean;
    isSelected: boolean;
  }[];
  items: TaskFlowItem[];
  todayStr: string;
  onSelectItem: (item: TaskFlowItem) => void;
  onDeleteItem: (id: string) => void;
  onToggleStatus: (id: string, nextStatus: TaskFlowItem['status']) => void;
  onStartClockifyTimer: (item: TaskFlowItem) => void;
  onOpenCreateModal: (defaultDate?: string) => void;
  onCellClick: (dateStr: string) => void;
  onMoveItemDate?: (itemId: string, newDate: string) => void;
  onQuickReschedule?: (itemId: string, days?: number) => void;
}) {
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Cabecera de Días */}
      <div className="grid grid-cols-7 border-b border-[#EAE4F5] bg-[#F8F6FC] text-center shrink-0">
        {DAY_NAMES.map((name, idx) => (
          <div
            key={name}
            className={`py-1.5 text-[11px] font-extrabold uppercase tracking-wider ${
              idx >= 5 ? 'text-slate-400' : 'text-[#292929]'
            }`}
          >
            {name}
          </div>
        ))}
      </div>

      {/* Celdas del Calendario con tiras de colores compactas y Drag & Drop */}
      <div className="grid grid-cols-7 flex-1 divide-x divide-y divide-[#EAE4F5] overflow-y-auto">
        {monthCells.map((cell) => {
          const dayItems = items.filter((item) => item.date === cell.dateStr);
          const isTarget = dragOverCell === cell.dateStr;

          return (
            <div
              key={cell.dateStr}
              onClick={() => onCellClick(cell.dateStr)}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverCell !== cell.dateStr) {
                  setDragOverCell(cell.dateStr);
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDragOverCell(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverCell(null);
                const itemId = e.dataTransfer.getData('text/plain');
                if (itemId && onMoveItemDate) {
                  onMoveItemDate(itemId, cell.dateStr);
                }
              }}
              className={`min-h-[90px] p-1.5 flex flex-col justify-between transition-all cursor-pointer relative group ${
                isTarget
                  ? 'bg-[#8E0E75]/15 ring-2 ring-[#8E0E75] ring-inset shadow-sm'
                  : !cell.isCurrentMonth
                  ? 'bg-slate-50/40 text-slate-300'
                  : 'bg-white text-[#292929] hover:bg-[#F8F6FC]/80'
              } ${
                cell.isSelected && !isTarget ? 'ring-2 ring-[#8E0E75] ring-inset bg-[#F8F6FC]' : ''
              }`}
              title={`Ver actividades del ${cell.dateStr} • Arrastra para mover aquí`}
            >
              {isTarget && (
                <div className="text-[11px] font-black uppercase text-[#8E0E75] bg-white/95 px-1 py-0.5 rounded-xs border border-dashed border-[#8E0E75] text-center mb-1 animate-pulse">
                  Mover al {cell.dayNumber}
                </div>
              )}
              {/* Fila del Día y Botón + */}
              <div className="flex items-center justify-between mb-1">
                <span
                  className={`inline-flex items-center justify-center text-[11px] font-extrabold rounded-full h-5 w-5 transition-all ${
                    cell.isToday
                      ? 'bg-[#1A73E8] text-white shadow-2xs'
                      : cell.isSelected
                      ? 'text-[#8E0E75] font-black'
                      : cell.isCurrentMonth
                      ? 'text-[#292929]'
                      : 'text-slate-300'
                  }`}
                >
                  {cell.dayNumber}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenCreateModal(cell.dateStr);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded-xs hover:bg-[#8E0E75] hover:text-white text-slate-400 transition-all cursor-pointer"
                  title={`Añadir en ${cell.dateStr}`}
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>

              {/* Tiras de Colores Compactas */}
              <div className="space-y-1 flex-1 overflow-hidden">
                {dayItems.slice(0, 3).map((item) => (
                  <div key={item.id} onClick={(e) => e.stopPropagation()}>
                    <ColorStripItem
                      item={item}
                      compact
                      onSelectItem={onSelectItem}
                      onDeleteItem={onDeleteItem}
                      onToggleStatus={onToggleStatus}
                      onStartClockifyTimer={onStartClockifyTimer}
                      onQuickReschedule={onQuickReschedule}
                    />
                  </div>
                ))}

                {dayItems.length > 3 && (
                  <div className="text-[11px] font-extrabold text-[#8E0E75] leading-none px-0.5">
                    +{dayItems.length - 3} más
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
