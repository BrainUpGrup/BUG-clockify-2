'use client';

import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  CopyCheck,
  FileText,
  Folder,
  Mail,
  Send,
  X,
} from 'lucide-react';
import { AppSelect, SelectOption } from '@/components/ui/app-select';
import { notify } from '@/lib/feedback';
import {
  ClientAreaCompany,
  ClientFolder,
  ClientQueueUpload,
  ExpiryPreset,
  PublicClientAccount,
} from '@/types/client-area';
import {
  computeExpiryDate,
  EXPIRY_PRESET_LABELS,
  formatFileSize,
  formatMadridDateTime,
} from '@/lib/client-area/time';

interface PublishDraft {
  queueUploadId: string;
  folderId: string;
  description: string;
  expiryPreset: ExpiryPreset;
}

interface PublishModalProps {
  company: ClientAreaCompany;
  account: PublicClientAccount | null;
  folders: ClientFolder[];
  queueItems: ClientQueueUpload[];
  pmName: string;
  defaultFolderId?: string;
  onClose: () => void;
  onPublished: () => void;
}

const EXPIRY_OPTIONS: SelectOption[] = [
  { value: '24h', label: '24 horas' },
  { value: '7d', label: '7 días (Recomendado)' },
  { value: '1m', label: '1 mes' },
  { value: 'indefinite', label: 'Indefinido (Sin caducidad)' },
];

function buildFolderLabel(folderId: string, folders: ClientFolder[]): string {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain: string[] = [];
  let curr = byId.get(folderId);
  let guard = 0;
  while (curr && guard < 10) {
    chain.unshift(curr.name);
    curr = curr.parent_id ? byId.get(curr.parent_id) : undefined;
    guard++;
  }
  return chain.join(' / ') || 'Proyectos';
}

export function PublishModal({
  company,
  account,
  folders,
  queueItems,
  pmName,
  defaultFolderId,
  onClose,
  onPublished,
}: PublishModalProps) {
  // Carpetas publicables (excluyendo la rama exclusiva de material enviado por el cliente)
  const publishableFolders = useMemo(
    () => folders.filter((f) => f.folder_kind !== 'client_material'),
    [folders]
  );

  const fallbackFolderId =
    defaultFolderId && publishableFolders.some((f) => f.id === defaultFolderId)
      ? defaultFolderId
      : publishableFolders.find((f) => f.folder_kind === 'brainup_deliverables')?.id ||
        publishableFolders[0]?.id ||
        '';

  const [drafts, setDrafts] = useState<Record<string, PublishDraft>>(() => {
    const init: Record<string, PublishDraft> = {};
    queueItems.forEach((q) => {
      init[q.id] = {
        queueUploadId: q.id,
        folderId: fallbackFolderId,
        description: '',
        expiryPreset: '7d',
      };
    });
    return init;
  });

  const [activeQueueId, setActiveQueueId] = useState<string>(queueItems[0]?.id || '');
  const [sendEmail, setSendEmail] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const folderOptions: SelectOption[] = useMemo(
    () =>
      publishableFolders.map((f) => ({
        value: f.id,
        label: buildFolderLabel(f.id, folders),
        icon: <Folder className="h-3.5 w-3.5 text-[#8E0E75]" />,
      })),
    [publishableFolders, folders]
  );

  const activeItem = queueItems.find((q) => q.id === activeQueueId) || queueItems[0];
  const activeDraft = activeItem ? drafts[activeItem.id] : null;

  const updateDraft = (id: string, patch: Partial<PublishDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...prev[id], ...patch },
    }));
  };

  const applyActiveToAll = () => {
    if (!activeDraft) return;
    setDrafts((prev) => {
      const next: Record<string, PublishDraft> = {};
      for (const q of queueItems) {
        next[q.id] = {
          queueUploadId: q.id,
          folderId: activeDraft.folderId,
          description: activeDraft.description,
          expiryPreset: activeDraft.expiryPreset,
        };
      }
      return next;
    });
    notify(`Carpeta, descripción y caducidad aplicadas a los ${queueItems.length} archivos.`, { type: 'success' });
  };

  const allValid = useMemo(() => {
    return queueItems.every((q) => {
      const d = drafts[q.id];
      return d && d.folderId && d.description.trim().length >= 1 && d.description.trim().length <= 300;
    });
  }, [queueItems, drafts]);

  const recipientEmail =
    company.notifications_email || account?.email || company.contact_email || 'Sin correo configurado';

  const previewSubject =
    queueItems.length === 1
      ? `Nuevo archivo disponible en tu Área de Clientes: ${queueItems[0].file_name}`
      : `${queueItems.length} nuevos archivos disponibles en tu Área de Clientes (${company.name})`;

  const activeExpiryIso = activeDraft ? computeExpiryDate(activeDraft.expiryPreset) : null;

  const handlePublish = async () => {
    if (!allValid) {
      notify('Completa una descripción obligatoria (1 a 300 caracteres) y carpeta para cada archivo.', {
        type: 'error',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const batchNonce = Date.now().toString(36);
      const payloadItems = queueItems.map((q) => {
        const d = drafts[q.id];
        return {
          queueUploadId: q.id,
          folderId: d.folderId,
          description: d.description.trim(),
          expiryPreset: d.expiryPreset,
          idempotencyKey: `${q.id}:${d.folderId}:${batchNonce}`,
        };
      });

      const res = await fetch('/api/client-area/pm/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId: company.id,
          items: payloadItems,
          sendEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notify(data.error || 'Error al publicar archivos.', { type: 'error' });
        return;
      }

      notify(
        `${data.publishedCount} archivo${data.publishedCount === 1 ? '' : 's'} publicado${data.publishedCount === 1 ? '' : 's'} para ${company.name}.`,
        { type: 'success' }
      );
      onPublished();
    } catch {
      notify('Error de conexión al publicar los archivos.', { type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!activeItem || !activeDraft) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#191654]/45 backdrop-blur-[2px] flex items-center justify-center p-3">
      <div className="w-full max-w-5xl bg-white rounded-2xl border border-[#D8CFF0] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Cabecera corporativa compacta */}
        <div className="bg-gradient-to-r from-[#191654] to-[#8E0E75] px-5 py-3 flex items-center justify-between text-white">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-purple-200">
              {company.client_code} · Publicación controlada Project Manager
            </p>
            <h2 className="text-base font-extrabold">
              Publicar para {company.name} ({queueItems.length}{' '}
              {queueItems.length === 1 ? 'archivo' : 'archivos'})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Selector de archivos si es un lote (> 1) */}
        {queueItems.length > 1 && (
          <div className="px-5 py-2 bg-[#F8F6FC] border-b border-[#EAE4F7] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {queueItems.map((q) => {
                const d = drafts[q.id];
                const isReady = d && d.description.trim().length >= 1 && d.folderId;
                const isActive = q.id === activeItem.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setActiveQueueId(q.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                      isActive
                        ? 'bg-[#8E0E75] text-white border-[#8E0E75]'
                        : 'bg-white text-[#191654] border-[#D8CFF0] hover:bg-[#F4EFFA]'
                    }`}
                  >
                    {isReady && <Check className="h-3 w-3 text-emerald-400" />}
                    <span className="max-w-[140px] truncate">{q.file_name}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={applyActiveToAll}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-extrabold bg-white text-[#8E0E75] border border-[#8E0E75]/40 hover:bg-[#F4EFFA]"
            >
              <CopyCheck className="h-3.5 w-3.5" />
              Aplicar a los {queueItems.length}
            </button>
          </div>
        )}

        {/* Rejilla DM-15 en 2 columnas compactas */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 p-5 overflow-y-auto">
          {/* Izquierda: Configuración del archivo */}
          <div className="md:col-span-6 space-y-3">
            <div className="p-3 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 text-[#8E0E75] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#191654] truncate">{activeItem.file_name}</p>
                  <p className="text-[11px] text-slate-500">
                    {formatFileSize(activeItem.size_bytes)} · Subido por {activeItem.uploaded_by_name}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-[#191654] block mb-1">
                  Carpeta destino
                </label>
                <AppSelect
                  value={activeDraft.folderId}
                  onChange={(val) => updateDraft(activeItem.id, { folderId: val })}
                  options={folderOptions}
                  placeholder="Elige carpeta"
                  searchable
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-[#191654] block mb-1">
                  Caducidad en portal
                </label>
                <AppSelect
                  value={activeDraft.expiryPreset}
                  onChange={(val) => updateDraft(activeItem.id, { expiryPreset: val as ExpiryPreset })}
                  options={EXPIRY_OPTIONS}
                  searchable={false}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-[#191654]">
                  Descripción literal para el cliente (obligatoria)
                </label>
                <span
                  className={`text-[11px] font-bold tabular-nums ${
                    activeDraft.description.trim().length === 0
                      ? 'text-rose-600'
                      : activeDraft.description.length > 270
                      ? 'text-amber-600'
                      : 'text-[#8E0E75]'
                  }`}
                >
                  {activeDraft.description.length}/300
                </span>
              </div>
              <textarea
                rows={4}
                maxLength={300}
                value={activeDraft.description}
                onChange={(e) => updateDraft(activeItem.id, { description: e.target.value.slice(0, 300) })}
                placeholder="Ej. Artes finales aprobados de la campaña de invierno listos para imprenta y redes sociales."
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:ring-2 focus:ring-[#8E0E75]/30 focus:border-[#8E0E75] resize-none"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Se mostrará exactamente igual en el correo de aviso y junto al botón Descargar del cliente.
              </p>
            </div>

            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FAF8FE] border border-[#EAE4F7]">
              <div className="flex items-center gap-2 text-xs text-[#191654]">
                <CalendarClock className="h-4 w-4 text-[#8E0E75]" />
                <span className="font-bold">Disponible hasta:</span>
              </div>
              <span className="text-xs font-extrabold text-[#8E0E75] tabular-nums">
                {activeExpiryIso ? formatMadridDateTime(activeExpiryIso) : 'Sin caducidad (Indefinido)'}
              </span>
            </div>
          </div>

          {/* Derecha: Vista previa literal del correo */}
          <div className="md:col-span-6 flex flex-col bg-[#F8F6FC] rounded-xl border border-[#D8CFF0] overflow-hidden">
            <div className="px-3.5 py-2.5 bg-white border-b border-[#EAE4F7] flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#191654]">
                <Mail className="h-3.5 w-3.5 text-[#8E0E75]" />
                Vista previa literal del correo al cliente
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#191654] cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                  className="rounded border-[#D8CFF0] text-[#8E0E75] focus:ring-[#8E0E75]"
                />
                Enviar aviso
              </label>
            </div>

            <div className="p-3.5 text-xs space-y-2.5 flex-1 overflow-y-auto max-h-[270px]">
              <div className="space-y-1 text-[11px] text-slate-600 border-b border-[#EAE4F7] pb-2">
                <div>
                  <span className="font-bold text-[#191654]">Para:</span> {recipientEmail}
                </div>
                <div>
                  <span className="font-bold text-[#191654]">Asunto:</span> {previewSubject}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-[#D8CFF0] p-3 space-y-2 text-[11px] text-slate-700 leading-relaxed">
                <p>
                  Hola <strong>{account?.full_name || company.contact_name || company.name}</strong>,
                </p>
                <p>
                  <strong>{pmName}</strong> (Brain Up Grup) ha publicado{' '}
                  {queueItems.length === 1 ? 'un nuevo archivo' : `${queueItems.length} nuevos archivos`} para{' '}
                  <strong>{company.name}</strong>:
                </p>
                <div className="space-y-1.5">
                  {queueItems.map((q) => {
                    const d = drafts[q.id];
                    const exp = d ? computeExpiryDate(d.expiryPreset) : null;
                    return (
                      <div key={q.id} className="p-2 rounded-lg bg-[#F8F6FC] border-l-2 border-[#8E0E75]">
                        <div className="font-bold text-[#191654]">{q.file_name}</div>
                        <div className="text-[10px] text-slate-500">
                          Carpeta: {d?.folderId ? buildFolderLabel(d.folderId, folders) : 'Sin carpeta'}
                        </div>
                        <div className="mt-1 text-slate-800">
                          {d?.description.trim() || (
                            <span className="italic text-rose-500">Escribe la descripción obligatoria...</span>
                          )}
                        </div>
                        <div className="mt-1 text-[10px] font-bold text-[#8E0E75]">
                          {d ? EXPIRY_PRESET_LABELS[d.expiryPreset] : '7 días'} ·{' '}
                          {exp ? formatMadridDateTime(exp) : 'Indefinido'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Pie de acciones */}
        <div className="px-5 py-3 bg-[#F8F6FC] border-t border-[#EAE4F7] flex items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500">
            El cliente solo verá estos archivos tras pulsar <strong>Publicar ahora</strong>.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-white border border-[#D8CFF0] text-[#191654] hover:bg-[#F4EFFA]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handlePublish}
              disabled={!allValid || isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] disabled:opacity-40 transition-colors"
            >
              <Send className="h-3.5 w-3.5" />
              {isSubmitting ? 'Publicando...' : `Publicar ahora (${queueItems.length})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
