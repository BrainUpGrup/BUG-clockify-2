'use client';

import React, { useState } from 'react';
import { ExternalLink, Play, Trash2, Check, RotateCw, FastForward } from 'lucide-react';
import {
  TaskFlowItem,
  COLOR_STRIP_CONFIG,
  getItemColorStrip,
  getCustomColorStyles,
  getGoogleCalendarUrl,
} from '@/lib/calendar-export';

/** Tira de color individual para entregables, tareas y reuniones en TaskFlow. */
export function ColorStripItem({
  item,
  onSelectItem,
  onDeleteItem,
  onToggleStatus,
  onStartClockifyTimer,
  onQuickReschedule,
  compact = false,
}: {
  item: TaskFlowItem;
  onSelectItem: (item: TaskFlowItem) => void;
  onDeleteItem: (id: string) => void;
  onToggleStatus: (id: string, nextStatus: TaskFlowItem['status']) => void;
  onStartClockifyTimer: (item: TaskFlowItem) => void;
  onQuickReschedule?: (itemId: string, days?: number) => void;
  compact?: boolean;
}) {
  const [isDragging, setIsDragging] = useState(false);
  const isDone = item.status === 'done';
  const stripColor = getItemColorStrip(item);
  const cfg = COLOR_STRIP_CONFIG[stripColor] || COLOR_STRIP_CONFIG.purple;
  const effectiveColor = item.customColor || cfg.hex;
  const customStyles = getCustomColorStyles(effectiveColor);

  return (
    <div
      draggable={true}
      onDragStart={(e) => {
        setIsDragging(true);
        e.dataTransfer.setData('text/plain', item.id);
        e.dataTransfer.setData('application/json', JSON.stringify({ id: item.id, date: item.date, title: item.title }));
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragEnd={() => {
        setIsDragging(false);
      }}
      onClick={() => onSelectItem(item)}
      style={customStyles.style}
      title={`${item.title} • Arrastra para mover de día`}
      className={`group relative rounded-[4px] border transition-all cursor-grab active:cursor-grabbing select-none shadow-2xs hover:shadow-xs hover:brightness-95 flex items-center justify-between gap-1.5 ${
        compact ? 'px-1.5 py-1 text-[11px]' : 'px-2 py-1.5 text-xs'
      } ${
        isDone ? 'opacity-65' : ''
      } ${isDragging ? 'opacity-30 scale-95 ring-2 ring-[#8E0E75]' : ''}`}
    >
      {/* Botón de Checkbox a la izquierda */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleStatus(item.id, isDone ? 'todo' : 'done');
        }}
        className={`shrink-0 rounded-full flex items-center justify-center transition-all ${
          compact ? 'h-3.5 w-3.5' : 'h-4 w-4'
        } ${
          isDone
            ? 'bg-emerald-600 text-white'
            : 'border border-black/30 hover:border-[#8E0E75] bg-white/80'
        }`}
        title={isDone ? 'Marcar como pendiente' : 'Marcar como completada'}
      >
        {isDone && <Check className="h-2.5 w-2.5 stroke-[3]" />}
      </button>

      {/* Contenido / Título / Empresa en el centro */}
      <div className="flex-1 min-w-0 pr-1 flex items-center gap-1.5">
        <div 
          className={`${compact ? 'truncate' : 'line-clamp-2 break-words'} font-bold leading-snug tracking-tight ${isDone ? 'line-through opacity-75' : ''}`}
          style={{ color: customStyles.textColor }}
        >
          {item.title}
        </div>
        {item.autoReschedule && (
          <span title="Auto-desplazamiento activo si no se completa hoy" className="shrink-0 opacity-60">
            <RotateCw className="h-2.5 w-2.5" />
          </span>
        )}
      </div>

      {/* Horario a la derecha y Acciones de Hover */}
      <div className="shrink-0 flex items-center gap-1">
        {/* Badge de Horario visible por defecto */}
        {item.startTime && (
          <span 
            className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded-xs shrink-0 group-hover:hidden"
            style={{ 
              backgroundColor: 'rgba(0, 0, 0, 0.08)',
              color: customStyles.textColor 
            }}
          >
            {item.startTime}
          </span>
        )}

        {/* Acciones Rápidas flotantes al pasar el ratón */}
        <div className="hidden group-hover:flex items-center gap-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onStartClockifyTimer(item);
            }}
            className="p-1 rounded-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-transform hover:scale-110 cursor-pointer"
            title="Iniciar temporizador en Clockify"
          >
            <Play className="h-2.5 w-2.5 fill-white" />
          </button>

          {/* Desplazamiento manual inmediato en cualquier momento del día */}
          {onQuickReschedule && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickReschedule(item.id, 1);
              }}
              className="p-1 rounded-xs bg-[#8E0E75] hover:bg-[#700B5C] text-white shadow-xs transition-transform hover:scale-110 cursor-pointer"
              title="Desplazar tarea a mañana (+1 día hábil) ahora mismo"
            >
              <FastForward className="h-2.5 w-2.5" />
            </button>
          )}

          <a
            href={getGoogleCalendarUrl(item)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="p-1 rounded-xs bg-white hover:bg-slate-100 text-blue-600 shadow-xs transition-transform hover:scale-110 cursor-pointer"
            title="Añadir a Google Calendar"
          >
            <ExternalLink className="h-2.5 w-2.5" />
          </a>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteItem(item.id);
            }}
            className="p-1 rounded-xs bg-white hover:bg-red-50 text-red-600 shadow-xs transition-transform hover:scale-110 cursor-pointer"
            title="Eliminar tarea"
          >
            <Trash2 className="h-2.5 w-2.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
