'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, Check, Flag, Send, Trash2, X } from 'lucide-react';
import { AppSelect } from '@/components/ui/app-select';
import { AppSlideTabs } from '@/components/ui/app-slide-tabs';
import type { ClientType } from '@/types/database';

export interface AlertModalInitialState {
  companyId?: string | null;
  companyName?: string | null;
  title?: string;
  message?: string;
}

interface SendCoordinatorAlertModalProps {
  open: boolean;
  initial: AlertModalInitialState | null;
  companies: Array<{ id: string; name: string; clientType: ClientType }>;
  onClose: () => void;
  onSent: () => void;
}

const ALERT_TEMPLATES = [
  {
    label: 'Revisar inactividad',
    title: 'Revisar actividad pendiente del cliente',
    message: 'Por favor revisad la planificación de esta cuenta, lleva varios días sin actividad registrada.',
  },
  {
    label: 'Revisar cuota (PASADOS / Al límite)',
    title: 'Control de cuota pactada y consumo',
    message: 'Revisad las horas consumidas a cuota este mes en este cliente para evitar quedar PASADOS sobre la cuota pactada.',
  },
  {
    label: 'Priorizar entrega',
    title: 'Priorizar entregable / renovación pendiente',
    message: 'Por favor confirmad el estado actual y fecha de cierre con el equipo responsable.',
  },
];

export function SendCoordinatorAlertModal({
  open,
  initial,
  companies,
  onClose,
  onSent,
}: SendCoordinatorAlertModalProps) {
  const [companyId, setCompanyId] = useState<string>('');
  const [urgency, setUrgency] = useState<'alta' | 'normal'>('alta');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setCompanyId(initial?.companyId || '');
    setUrgency('alta');
    setTitle(initial?.title || '');
    setMessage(initial?.message || '');
    setError(null);
  }, [open, initial]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const selectedCompany = companies.find((c) => c.id === companyId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (title.trim().length < 3 || message.trim().length < 5) {
      setError('Introduce un asunto (mín. 3 caracteres) y un mensaje claro.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/executive/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId: companyId || null,
          companyName: selectedCompany?.name || initial?.companyName || null,
          urgency,
          title: title.trim(),
          message: message.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || 'No se pudo enviar el aviso.');
        return;
      }
      onSent();
      onClose();
    } catch {
      setError('Error de conexión enviando el aviso.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#191654]/55 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-3xl rounded-3xl bg-white border-2 border-[#D8CFF0] shadow-2xl p-6 space-y-4 animate-in zoom-in-95 duration-150"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#EAE4F5]">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-[#191654] to-[#8E0E75] text-white flex items-center justify-center shrink-0">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-[#292929]">
                ENVIAR AVISO A <span className="text-[#8E0E75]">COORDINACIÓN</span>
              </h3>
              <p className="text-xs text-[#4A4A4A]">
                Se entregará como notificación directa a todas las cuentas activas de Coordinación.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-[#8E0E75] hover:bg-[#F8F6FC] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Rejilla compacta 2 columnas (DM-15 Zero-Scroll) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-5 space-y-3">
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-[#191654] mb-1.5">
                Empresa vinculada (opcional)
              </label>
              <AppSelect
                value={companyId}
                onChange={setCompanyId}
                options={[
                  { value: '', label: 'Aviso general (sin empresa)' },
                  ...companies.map((c) => ({
                    value: c.id,
                    label: `${c.name} (${c.clientType === 'cuota' ? 'Cuota' : 'Puntual'})`,
                  })),
                ]}
                ariaLabel="Seleccionar empresa vinculada"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-[#191654] mb-1.5">
                Nivel de prioridad
              </label>
              <AppSlideTabs
                value={urgency}
                onChange={(v) => setUrgency(v as 'alta' | 'normal')}
                size="sm"
                variant="plum"
                options={[
                  { value: 'alta', label: 'Prioritario' },
                  { value: 'normal', label: 'Normal' },
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                Plantillas rápidas
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ALERT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => {
                      setTitle(tpl.title);
                      setMessage(tpl.message);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#F8F6FC] hover:bg-[#8E0E75] text-[#191654] hover:text-white border border-[#D8CFF0] transition-colors cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="md:col-span-7 space-y-3">
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-[#191654] mb-1.5">
                Asunto del aviso
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Revisar planificación de cliente"
                maxLength={180}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F6FC] border-2 border-[#D8CFF0] focus:border-[#8E0E75] focus:bg-white text-sm font-semibold text-[#292929] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-[#191654] mb-1.5">
                Mensaje para Coordinación
              </label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={4}
                maxLength={900}
                placeholder="Indica qué revisar o priorizar..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F6FC] border-2 border-[#D8CFF0] focus:border-[#8E0E75] focus:bg-white text-sm text-[#292929] outline-none resize-none"
              />
            </div>
          </div>
        </div>

        {error && (
          <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-3.5 py-2 rounded-xl">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EAE4F5]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-bold text-[#4A4A4A] hover:bg-slate-100 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#8E0E75] hover:bg-[#700B5C] text-white text-sm font-extrabold uppercase tracking-wider shadow-sm cursor-pointer disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>{submitting ? 'Enviando...' : 'Enviar Aviso'}</span>
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

export interface WatchlistModalTarget {
  companyId: string;
  name: string;
  isWatchlisted: boolean;
  note: string | null;
  priority: 'normal' | 'alta' | null;
}

interface WatchlistNoteModalProps {
  target: WatchlistModalTarget | null;
  onClose: () => void;
  onSaved: () => void;
}

export function WatchlistNoteModal({ target, onClose, onSaved }: WatchlistNoteModalProps) {
  const [priority, setPriority] = useState<'alta' | 'normal'>('alta');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setPriority(target.priority === 'normal' ? 'normal' : 'alta');
    setNote(target.note || '');
    setError(null);
  }, [target]);

  if (!target || typeof document === 'undefined') return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/executive/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId: target.companyId,
          priority,
          note: note.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || 'No se pudo guardar el seguimiento.');
        return;
      }
      onSaved();
      onClose();
    } catch {
      setError('Error de conexión al guardar seguimiento.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/executive/watchlist?companyId=${encodeURIComponent(target.companyId)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json?.error || 'No se pudo retirar el seguimiento.');
        return;
      }
      onSaved();
      onClose();
    } catch {
      setError('Error de conexión al retirar seguimiento.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#191654]/55 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSave}
        className="w-full max-w-xl rounded-3xl bg-white border-2 border-[#D8CFF0] shadow-2xl p-6 space-y-4 animate-in zoom-in-95 duration-150"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#EAE4F5]">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-[#191654] text-white flex items-center justify-center shrink-0">
              <Flag className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold uppercase tracking-tight text-[#292929]">
                SEGUIMIENTO DE <span className="text-[#8E0E75]">{target.name}</span>
              </h3>
              <p className="text-xs text-[#4A4A4A]">
                Destaca esta empresa en la Torre de Control y añade una nota de dirección.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-[#8E0E75] hover:bg-[#F8F6FC] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-[#191654] mb-1.5">
              Prioridad de seguimiento
            </label>
            <AppSlideTabs
              value={priority}
              onChange={(v) => setPriority(v as 'alta' | 'normal')}
              size="sm"
              variant="indigo"
              options={[
                { value: 'alta', label: 'Prioridad Alta' },
                { value: 'normal', label: 'Seguimiento Normal' },
              ]}
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-[#191654] mb-1.5">
              Nota ejecutiva (opcional)
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={400}
              placeholder="Ej. Confirmar entrega de campaña antes del viernes o revisar cuota..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F6FC] border-2 border-[#D8CFF0] focus:border-[#8E0E75] focus:bg-white text-sm text-[#292929] outline-none resize-none"
            />
          </div>
        </div>

        {error && (
          <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-3.5 py-2 rounded-xl">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#EAE4F5]">
          {target.isWatchlisted ? (
            <button
              type="button"
              onClick={handleRemove}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Quitar seguimiento</span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-bold text-[#4A4A4A] hover:bg-slate-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#191654] hover:bg-[#8E0E75] text-white text-sm font-extrabold uppercase tracking-wider shadow-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              <span>{saving ? 'Guardando...' : 'Guardar Seguimiento'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
}
