'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  CloudUpload,
  FileUp,
  FolderUp,
  HardDrive,
  Info,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
  AlertCircle,
} from 'lucide-react';
import { AppSelect, SelectOption } from '@/components/ui/app-select';
import { CompanyLogo } from '@/components/ui/company-logo';
import { notify } from '@/lib/feedback';
import { uploadFileResumableV3 } from '@/lib/client-area/resumable-uploader';
import { formatFileSize } from '@/lib/client-area/time';

interface MinimalCompany {
  id: string;
  name: string;
  client_code: string;
  logo_url?: string | null;
}

interface UploadItemState {
  localId: string;
  file: File;
  relativePath: string | null;
  status: 'queued' | 'uploading' | 'done' | 'error' | 'cancelled';
  progress: number;
  error?: string;
}

export function EmployeeUploaderView() {
  const [companies, setCompanies] = useState<MinimalCompany[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [storageMode, setStorageMode] = useState<'google_drive' | 'simulator'>('simulator');
  const [maxFileBytes, setMaxFileBytes] = useState<number>(250 * 1024 * 1024);
  const [allowedFormats, setAllowedFormats] = useState<string>('');
  const [loadingCompanies, setLoadingCompanies] = useState<boolean>(true);

  const [items, setItems] = useState<UploadItemState[]>([]);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isUploadingBatch, setIsUploadingBatch] = useState<boolean>(false);
  const [internalNote, setInternalNote] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch('/api/client-area/employee/companies', { cache: 'no-store' });
        const data = await res.json();
        if (active && res.ok && data.ok) {
          setCompanies(data.companies || []);
          setStorageMode(data.uploadRules?.storageMode || 'simulator');
          setMaxFileBytes(data.uploadRules?.maxFileBytes || 250 * 1024 * 1024);
          setAllowedFormats(data.uploadRules?.allowedFormatsSummary || '');
        }
      } catch {
        notify('No se pudo cargar la lista de clientes autorizados.', { type: 'error' });
      } finally {
        if (active) setLoadingCompanies(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const selectedCompany = useMemo(
    () => companies.find((c) => c.id === selectedCompanyId) || null,
    [companies, selectedCompanyId]
  );

  const selectOptions: SelectOption[] = useMemo(
    () =>
      companies.map((c) => ({
        value: c.id,
        label: `${c.client_code} · ${c.name}`,
        icon: <CompanyLogo companyId={c.id} name={c.name} logoUrl={c.logo_url} size="xs" />,
      })),
    [companies]
  );

  const enqueueFiles = (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;

    const newEntries: UploadItemState[] = arr.map((f) => {
      const webkitPath = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
      return {
        localId: `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
        file: f,
        relativePath: webkitPath && webkitPath.trim() ? webkitPath : null,
        status: 'queued',
        progress: 0,
      };
    });

    setItems((prev) => [...newEntries, ...prev]);
  };

  const uploadSingleItem = async (item: UploadItemState, batchId: string) => {
    if (!selectedCompanyId) return;
    const controller = new AbortController();
    abortControllersRef.current.set(item.localId, controller);

    setItems((prev) =>
      prev.map((it) =>
        it.localId === item.localId ? { ...it, status: 'uploading', progress: 2, error: undefined } : it
      )
    );

    try {
      await uploadFileResumableV3({
        file: item.file,
        companyId: selectedCompanyId,
        targetScope: 'queue',
        relativePath: item.relativePath,
        batchId,
        internalNote: internalNote.trim() || null,
        signal: controller.signal,
        onProgress: (pct) => {
          setItems((prev) =>
            prev.map((it) => (it.localId === item.localId ? { ...it, progress: pct } : it))
          );
        },
      });

      setItems((prev) =>
        prev.map((it) =>
          it.localId === item.localId ? { ...it, status: 'done', progress: 100, error: undefined } : it
        )
      );
    } catch (err: unknown) {
      const aborted = controller.signal.aborted;
      const msg = err instanceof Error ? err.message : 'Error subiendo archivo.';
      setItems((prev) =>
        prev.map((it) =>
          it.localId === item.localId
            ? { ...it, status: aborted ? 'cancelled' : 'error', error: aborted ? 'Cancelado' : msg }
            : it
        )
      );
    } finally {
      abortControllersRef.current.delete(item.localId);
    }
  };

  const handleStartUpload = async () => {
    if (!selectedCompanyId) {
      notify('Selecciona primero el cliente destino.', { type: 'error' });
      return;
    }
    const pending = items.filter((it) => it.status === 'queued' || it.status === 'error' || it.status === 'cancelled');
    if (pending.length === 0) {
      notify('Añade al menos un archivo para enviar a la cola de la PM.', { type: 'info' });
      return;
    }

    setIsUploadingBatch(true);
    const batchId = `emp_${Date.now().toString(36)}`;
    for (const item of pending) {
      await uploadSingleItem(item, batchId);
    }
    setIsUploadingBatch(false);
  };

  const handleCancelItem = (localId: string) => {
    const ctrl = abortControllersRef.current.get(localId);
    if (ctrl) ctrl.abort();
  };

  const handleRemoveItem = (localId: string) => {
    handleCancelItem(localId);
    setItems((prev) => prev.filter((it) => it.localId !== localId));
  };

  const totalBytes = items.reduce((s, i) => s + i.file.size, 0);
  const doneCount = items.filter((i) => i.status === 'done').length;
  const pendingCount = items.filter((i) => i.status === 'queued' || i.status === 'error' || i.status === 'cancelled').length;
  const totalProgress =
    items.length > 0
      ? Math.round(items.reduce((sum, i) => sum + (i.status === 'done' ? 100 : i.progress), 0) / items.length)
      : 0;

  return (
    <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Columna Izquierda: Selector de cliente + Zona de arrastre */}
      <div className="lg:col-span-7 bg-white border border-[#D8CFF0] rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EAE4F7]">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#8E0E75]">
              Envío rápido a cola privada PM
            </p>
            <h2 className="text-lg font-extrabold text-[#191654]">
              Subir archivos de trabajo
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#F8F6FC] text-[#191654] border border-[#D8CFF0]">
            <HardDrive className="h-3.5 w-3.5 text-[#8E0E75]" />
            {storageMode === 'google_drive' ? 'Google Drive 5 TB' : 'Almacenamiento Local'}
          </span>
        </div>

        {/* Paso 1: Elegir Cliente */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#191654] flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5 text-[#8E0E75]" />
            1. Cliente destino
          </label>
          <AppSelect
            value={selectedCompanyId}
            onChange={setSelectedCompanyId}
            options={selectOptions}
            placeholder={loadingCompanies ? 'Cargando clientes autorizados...' : 'Selecciona el cliente (código y nombre)'}
            searchable
            disabled={loadingCompanies || isUploadingBatch}
          />
          {selectedCompany && (
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0]">
              <CompanyLogo
                companyId={selectedCompany.id}
                name={selectedCompany.name}
                logoUrl={selectedCompany.logo_url}
                size="sm"
                interactive
                welcomeTrigger
              />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#191654] truncate">
                  {selectedCompany.name}
                </p>
                <p className="text-[11px] text-slate-500">
                  Código <span className="font-bold text-[#8E0E75]">{selectedCompany.client_code}</span> · Solo tu PM verá estos archivos antes de publicarlos
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Paso 2: Arrastrar archivos o carpetas */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) {
              enqueueFiles(e.dataTransfer.files);
            }
          }}
          className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
            isDragging
              ? 'border-[#8E0E75] bg-[#F4EFFA]'
              : 'border-[#D8CFF0] bg-[#FAF8FE] hover:border-[#8E0E75]/60'
          }`}
        >
          <div className="mx-auto w-11 h-11 rounded-xl bg-gradient-to-br from-[#191654] to-[#8E0E75] text-white flex items-center justify-center mb-2.5 shadow-sm">
            <CloudUpload className="h-5 w-5" />
          </div>
          <p className="text-sm font-bold text-[#191654]">
            Arrastra aquí archivos o carpetas completas
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Subida directa reanudable hasta <span className="font-bold text-[#191654]">{formatFileSize(maxFileBytes)}</span> por archivo
          </p>

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingBatch}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#8E0E75] text-white hover:bg-[#700B5C] transition-colors disabled:opacity-50"
            >
              <FileUp className="h-3.5 w-3.5" />
              Seleccionar archivos
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              disabled={isUploadingBatch}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-white text-[#191654] border border-[#D8CFF0] hover:bg-[#F8F6FC] transition-colors disabled:opacity-50"
            >
              <FolderUp className="h-3.5 w-3.5 text-[#8E0E75]" />
              Seleccionar carpeta
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) enqueueFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            // @ts-expect-error webkitdirectory es atributo estándar de navegadores para subir carpetas
            webkitdirectory=""
            directory=""
            className="hidden"
            onChange={(e) => {
              if (e.target.files) enqueueFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {/* Nota opcional interna para la PM */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-8">
            <label className="text-[11px] font-bold text-slate-600 block mb-1">
              Nota interna opcional para la PM (el cliente nunca la verá)
            </label>
            <input
              type="text"
              value={internalNote}
              onChange={(e) => setInternalNote(e.target.value.slice(0, 200))}
              placeholder="Ej. Artes finales revisados para campaña de diciembre..."
              disabled={isUploadingBatch}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:ring-2 focus:ring-[#8E0E75]/30 focus:border-[#8E0E75]"
            />
          </div>
          <div className="sm:col-span-4">
            <button
              type="button"
              onClick={handleStartUpload}
              disabled={!selectedCompanyId || pendingCount === 0 || isUploadingBatch}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#191654] to-[#8E0E75] text-white hover:opacity-95 transition-opacity disabled:opacity-40"
            >
              <CloudUpload className="h-4 w-4" />
              {isUploadingBatch ? `Enviando (${totalProgress}%)` : `Enviar a cola (${pendingCount})`}
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2 text-[11px] text-slate-500 bg-[#F8F6FC] rounded-xl px-3 py-2 border border-[#EAE4F7]">
          <Info className="h-3.5 w-3.5 text-[#8E0E75] shrink-0 mt-0.5" />
          <span>
            <strong className="text-[#191654]">Formatos admitidos:</strong>{' '}
            {allowedFormats || 'PDF, Office, imágenes, vídeo, audio, diseño (AI/PSD/INDD) y ZIP.'}
          </span>
        </div>
      </div>

      {/* Columna Derecha: Lista de carga con progreso por archivo y confirmación */}
      <div className="lg:col-span-5 bg-white border border-[#D8CFF0] rounded-2xl p-5 shadow-sm flex flex-col max-h-[calc(100vh-175px)]">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EAE4F7]">
          <div>
            <h3 className="text-sm font-extrabold text-[#191654]">
              Lista de envío ({items.length})
            </h3>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {doneCount} recibidos · {formatFileSize(totalBytes)} totales
            </p>
          </div>
          {items.length > 0 && !isUploadingBatch && (
            <button
              type="button"
              onClick={() => setItems([])}
              className="text-[11px] font-bold text-slate-500 hover:text-[#8E0E75] inline-flex items-center gap-1"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpiar lista
            </button>
          )}
        </div>

        {/* Barra de progreso total del lote */}
        {items.length > 0 && (
          <div className="mt-3 mb-2">
            <div className="flex items-center justify-between text-[11px] font-bold mb-1">
              <span className="text-[#191654]">Progreso total del lote</span>
              <span className="text-[#8E0E75] tabular-nums">{totalProgress}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#EAE4F7] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#191654] to-[#8E0E75] transition-all duration-300"
                style={{ width: `${totalProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Confirmación clara cuando ya se enviaron archivos */}
        {doneCount > 0 && pendingCount === 0 && !isUploadingBatch && (
          <div className="my-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-900">
              <p className="font-extrabold">Enviado a la cola privada de la PM</p>
              <p className="text-[11px] text-emerald-700 mt-0.5">
                La Project Manager revisará los archivos, añadirá su descripción y decidirá cuándo publicarlos al cliente.
              </p>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-2 mt-2 pr-1">
          {items.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <ShieldCheck className="h-8 w-8 text-[#D8CFF0] mx-auto" />
              <p className="text-xs font-bold text-slate-600">Sin archivos seleccionados todavía</p>
              <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                Esta vista es de solo carga privada: por confidencialidad no se muestran entregas anteriores ni datos de clientes.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.localId}
                className="p-2.5 rounded-xl border border-[#EAE4F7] bg-[#FAF8FE] space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#191654] truncate" title={item.relativePath || item.file.name}>
                      {item.relativePath || item.file.name}
                    </p>
                    <p className="text-[10px] text-slate-500 tabular-nums">
                      {formatFileSize(item.file.size)}
                      {item.status === 'done' && (
                        <span className="ml-2 text-emerald-700 font-bold">Recibido en cola PM</span>
                      )}
                      {item.status === 'uploading' && (
                        <span className="ml-2 text-[#8E0E75] font-bold">Subiendo {item.progress}%</span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {(item.status === 'error' || item.status === 'cancelled') && (
                      <button
                        type="button"
                        onClick={() => uploadSingleItem(item, `retry_${Date.now().toString(36)}`)}
                        title="Reintentar archivo"
                        className="p-1 rounded-lg bg-white border border-[#D8CFF0] text-[#8E0E75] hover:bg-[#F8F6FC]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {item.status === 'uploading' ? (
                      <button
                        type="button"
                        onClick={() => handleCancelItem(item.localId)}
                        title="Cancelar"
                        className="p-1 rounded-lg bg-white border border-rose-200 text-rose-600 hover:bg-rose-50"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.localId)}
                        title="Quitar de la lista"
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {item.status === 'error' && item.error && (
                  <p className="text-[11px] text-rose-600 font-semibold flex items-center gap-1">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {item.error}
                  </p>
                )}

                <div className="h-1.5 w-full rounded-full bg-[#EAE4F7] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      item.status === 'done'
                        ? 'bg-emerald-500'
                        : item.status === 'error'
                        ? 'bg-rose-500'
                        : 'bg-[#8E0E75]'
                    }`}
                    style={{ width: `${item.status === 'done' ? 100 : item.progress}%` }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
