'use client';

import React from 'react';
import { Bell, StickyNote, X } from 'lucide-react';
import {
  POSTIT_COLORS,
  PRESET_REMINDERS,
  PostItColor,
  PostItItem,
  PostItReminder,
} from '@/types/postit';
import { AppCalendar } from '@/components/ui/app-calendar';

export interface PostItEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  editingPostIt: PostItItem | null;
  title: string;
  setTitle: (value: string) => void;
  content: string;
  setContent: (value: string) => void;
  color: PostItColor;
  setColor: (value: PostItColor) => void;
  targetDate: string;
  setTargetDate: (value: string) => void;
  targetTime: string;
  setTargetTime: (value: string) => void;
  selectedReminders: PostItReminder[];
  customDays: string;
  setCustomDays: (value: string) => void;
  togglePresetReminder: (preset: Omit<PostItReminder, 'id' | 'triggered'>) => void;
  handleAddCustomReminder: () => void;
  removeReminder: (id: string) => void;
}

export function PostItEditorModal({
  isOpen,
  onClose,
  onSubmit,
  editingPostIt,
  title,
  setTitle,
  content,
  setContent,
  color,
  setColor,
  targetDate,
  setTargetDate,
  targetTime,
  setTargetTime,
  selectedReminders,
  customDays,
  setCustomDays,
  togglePresetReminder,
  handleAddCustomReminder,
  removeReminder,
}: PostItEditorModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl bg-white rounded-2xl border border-[#D8CFF0] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Cabecera del modal */}
        <div className="px-5 py-3.5 bg-[#191654] bg-gradient-to-r from-[#191654] to-[#8E0E75] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-white/20 border border-white/30 text-white">
              <StickyNote className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider">
                {editingPostIt ? 'Editar Post-it' : 'Nuevo Post-it y Recordatorios'}
              </h3>
              <p className="text-[10px] text-white/80">
                Configura la fecha pactada y las alertas automáticas de antelación
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/20 transition-colors cursor-pointer text-white"
            aria-label="Cerrar modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Formulario 2 Columnas Compacto (DM-15 Zero-Scroll) */}
        <form onSubmit={onSubmit} className="p-4 flex flex-col overflow-y-auto space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Columna Izquierda: Datos del Post-It */}
            <div className="md:col-span-6 space-y-3">
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-[#292929] mb-1">
                  Título o Asunto del Recordatorio *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="ej. Entrega de informe mensual"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#D8CFF0] bg-[#F8F6FC] focus:border-[#8E0E75] focus:outline-hidden font-bold text-[#292929]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-[#292929] mb-1">
                  Contenido de la Nota adhesiva
                </label>
                <textarea
                  rows={3}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Escribe aquí los detalles del recordatorio..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#D8CFF0] bg-[#F8F6FC] focus:border-[#8E0E75] focus:outline-hidden resize-none text-[#292929]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-[#292929] mb-1">
                  Color del Post-it
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(POSTIT_COLORS) as PostItColor[]).map((cKey) => {
                    const cfg = POSTIT_COLORS[cKey];
                    return (
                      <button
                        key={cKey}
                        type="button"
                        onClick={() => setColor(cKey)}
                        style={{
                          backgroundColor: cfg.hex,
                          borderColor: cfg.borderHex,
                          color: cfg.textHex,
                        }}
                        className={`py-2 px-2.5 rounded-xl border-2 text-[10px] font-black uppercase tracking-tight text-center cursor-pointer transition-all shadow-xs ${
                          color === cKey
                            ? 'ring-2 ring-[#8E0E75] scale-102 ring-offset-1 font-extrabold shadow-sm'
                            : 'opacity-90 hover:opacity-100 hover:scale-101'
                        }`}
                      >
                        {cfg.name.split(' ')[0]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Fecha y Hora con AppCalendar in-app */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-[#292929] mb-1">
                    Fecha Límite *
                  </label>
                  <AppCalendar
                    value={targetDate}
                    onChange={setTargetDate}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-[#292929] mb-1">
                    Hora Estimada
                  </label>
                  <input
                    type="time"
                    value={targetTime}
                    onChange={(e) => setTargetTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#D8CFF0] bg-[#F8F6FC] focus:border-[#8E0E75] focus:outline-hidden font-bold text-[#292929]"
                  />
                </div>
              </div>
            </div>

            {/* Columna Derecha: Recordatorios y Alertas */}
            <div className="md:col-span-6 space-y-3 bg-[#F8F6FC] p-3.5 rounded-2xl border border-[#D8CFF0]">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-black uppercase tracking-wider text-[#191654]">
                    Alertas Automáticas de Antelación
                  </label>
                  <span className="text-[10px] text-slate-500 font-semibold">
                    {selectedReminders.length} activas
                  </span>
                </div>
                <p className="text-[10px] text-[#4A4A4A] leading-tight">
                  El sistema te enviará notificaciones al panel de control cuando falte este tiempo.
                </p>
              </div>

              {/* Botones de Recordatorios Predefinidos */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                  Opciones recomendadas:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_REMINDERS.map((preset) => {
                    const isSelected = selectedReminders.some(
                      (r) => r.offsetMinutes === preset.offsetMinutes
                    );
                    return (
                      <button
                        key={preset.offsetMinutes}
                        type="button"
                        onClick={() => togglePresetReminder(preset)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[10px] font-extrabold uppercase transition-all cursor-pointer border ${
                          isSelected
                            ? 'bg-[#8E0E75] text-white border-[#8E0E75] shadow-xs'
                            : 'bg-white text-slate-700 border-[#D8CFF0] hover:border-[#8E0E75]/50'
                        }`}
                      >
                        <Bell className="h-2.5 w-2.5" />
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Añadir Recordatorio Personalizado */}
              <div className="pt-2 border-t border-[#D8CFF0]/60 space-y-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                  O añade días específicos:
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="1"
                    max="365"
                    placeholder="ej. 30"
                    value={customDays}
                    onChange={(e) => setCustomDays(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomReminder();
                      }
                    }}
                    className="w-24 px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] bg-white text-[#292929] font-bold focus:border-[#8E0E75] focus:outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomReminder}
                    className="px-3 py-1.5 rounded-xl bg-white border border-[#D8CFF0] hover:border-[#8E0E75] text-[#8E0E75] text-[10px] font-black uppercase tracking-wider cursor-pointer"
                  >
                    + Añadir días antes
                  </button>
                </div>
              </div>

              {/* Resumen de Recordatorios Programados */}
              <div className="pt-2 border-t border-[#D8CFF0]/60">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                  Alertas programadas para este post-it:
                </span>
                {selectedReminders.length === 0 ? (
                  <p className="text-[10px] text-slate-400 italic">
                    Sin alertas. Selecciona al menos una opción para recibir avisos.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                    {selectedReminders.map((rem) => (
                      <span
                        key={rem.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-purple-100 text-[#8E0E75] border border-purple-200 text-[10px] font-black"
                      >
                        <span>{rem.label}</span>
                        <button
                          type="button"
                          onClick={() => removeReminder(rem.id)}
                          className="hover:text-red-600 cursor-pointer"
                          title="Quitar recordatorio"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Botones de Acción del Modal */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#D8CFF0] shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#D8CFF0] bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#8E0E75] hover:bg-[#700B5C] text-white text-xs font-black uppercase tracking-wider shadow-md transition-all cursor-pointer hover:scale-105 active:scale-95"
            >
              {editingPostIt ? 'Guardar Cambios' : 'Crear Post-it'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
