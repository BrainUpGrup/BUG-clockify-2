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
      notify('Añade al menos un archivo para enviar a la cola de Project Manager.', { type: 'info' });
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
    <div className="w-full flex-1 min-h-0 h-full grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch overflow-hidden">
      {/* Columna Izquierda: Selector de cliente + Zona de arrastre (Recuadro Ciruela Corporativo) */}
      <div className="lg:col-span-7 h-full min-h-0 bg-white border-2 border-[#8E0E75]/55 rounded-2xl overflow-hidden shadow-md flex flex-col">
        <div className="bg-gradient-to-r from-[#8E0E75] to-[#6B106A] px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border-2 border-white/25 flex items-center justify-center shrink-0">
              <CloudUpload className="h-6 w-6 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-2xl font-extrabold leading-tight">
                Subir archivos de trabajo
              </h2>
              <p className="text-sm text-purple-100 font-medium">
                Envío rápido a cola privada de Project Manager
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-extrabold bg-white/15 border-2 border-white/30 text-white shrink-0">
            <HardDrive className="h-4 w-4 text-purple-200" />
            {storageMode === 'google_drive' ? 'Google Drive 5 TB' : 'Almacenamiento Local'}
          </span>
        </div>

        <div className="p-5 flex-1 min-h-0 flex flex-col justify-between gap-4 overflow-y-auto">
          {/* Paso 1: Elegir Cliente */}
          <div className="space-y-1.5 shrink-0">
            <label className="text-sm font-extrabold text-[#191654] uppercase tracking-wide flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#8E0E75]" />
              1. Cliente destino
            </label>
            <AppSelect
              value={selectedCompanyId}
              onChange={setSelectedCompanyId}
              options={selectOptions}
              placeholder={loadingCompanies ? 'Cargando clientes autorizados...' : 'Selecciona el cliente destino...'}
              searchable
              disabled={loadingCompanies || isUploadingBatch}
            />
            {selectedCompany && (
              <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#F7F2FD] border-2 border-[#CBB5EC]">
                <div className="w-9 h-9 rounded-xl bg-white border border-[#D8CFF0] p-1 flex items-center justify-center shrink-0">
                  <CompanyLogo
                    companyId={selectedCompany.id}
                    name={selectedCompany.name}
                    logoUrl={selectedCompany.logo_url}
                    size="lg"
                    interactive
                    welcomeTrigger
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-base font-extrabold text-[#191654] truncate">
                    {selectedCompany.name}
                  </p>
                  <p className="text-xs font-semibold text-slate-600">
                    Solo tu Project Manager verá estos archivos antes de publicarlos al cliente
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
            className={`flex-1 min-h-[175px] rounded-2xl border-2 border-dashed p-5 text-center flex flex-col items-center justify-center transition-all ${
              isDragging
                ? 'border-[#8E0E75] bg-[#EFE6FB] scale-[1.01]'
                : 'border-[#BFA8E8] bg-[#F7F2FD] hover:border-[#8E0E75]'
            }`}
          >
            <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-[#191654] to-[#8E0E75] text-white flex items-center justify-center mb-3 shadow-md">
              <CloudUpload className="h-7 w-7" />
            </div>
            <p className="text-xl font-extrabold text-[#191654]">
              Arrastra aquí archivos o carpetas completas
            </p>
            <p className="text-sm sm:text-base text-slate-700 font-medium mt-1">
              Subida directa reanudable hasta{' '}
              <span className="font-extrabold text-[#8E0E75]">{formatFileSize(maxFileBytes)}</span> por archivo
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploadingBatch}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-base font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] shadow-md transition-colors disabled:opacity-50"
              >
                <FileUp className="h-5 w-5" />
                Seleccionar archivos
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                disabled={isUploadingBatch}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-base font-extrabold bg-white text-[#191654] border-2 border-[#8E0E75] hover:bg-[#EFE6FB] transition-colors disabled:opacity-50"
              >
                <FolderUp className="h-5 w-5 text-[#8E0E75]" />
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

          {/* Nota opcional interna para Project Manager + Botón Enviar */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end shrink-0">
            <div className="sm:col-span-8">
              <label className="text-sm font-extrabold text-[#191654] block mb-1">
                Nota interna opcional para Project Manager (el cliente nunca la verá)
              </label>
              <input
                type="text"
                value={internalNote}
                onChange={(e) => setInternalNote(e.target.value.slice(0, 200))}
                placeholder="Ej. Artes finales revisados para campaña de diciembre..."
                disabled={isUploadingBatch}
                className="w-full px-4 py-2.5 text-base font-medium rounded-xl border-2 border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
              />
            </div>
            <div className="sm:col-span-4">
              <button
                type="button"
                onClick={handleStartUpload}
                disabled={!selectedCompanyId || pendingCount === 0 || isUploadingBatch}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-base font-extrabold bg-gradient-to-r from-[#191654] to-[#8E0E75] text-white hover:opacity-95 shadow-md transition-opacity disabled:opacity-40"
              >
                <CloudUpload className="h-5 w-5" />
                {isUploadingBatch ? `Enviando (${totalProgress}%)` : `Enviar a cola (${pendingCount})`}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 bg-[#F8F6FC] rounded-xl px-4 py-2.5 border-2 border-[#EAE4F7] shrink-0">
            <Info className="h-4 w-4 text-[#8E0E75] shrink-0 mt-0.5" />
            <span>
              <strong className="text-[#191654] font-extrabold">Formatos admitidos:</strong>{' '}
              {allowedFormats || 'PDF, Office, imágenes, vídeo, audio, diseño (AI/PSD/INDD) y ZIP.'}
            </span>
          </div>
        </div>
      </div>

      {/* Columna Derecha: Lista de carga con progreso por archivo y confirmación (Recuadro Índigo Corporativo) */}
      <div className="lg:col-span-5 h-full min-h-0 bg-white border-2 border-[#191654]/35 rounded-2xl overflow-hidden shadow-md flex flex-col">
        <div className="bg-gradient-to-r from-[#191654] to-[#2B2580] px-5 py-3.5 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-2xl font-extrabold leading-tight flex items-center gap-2.5">
              <span>Lista de envío</span>
              <span className="px-3 py-0.5 rounded-full text-base font-extrabold bg-white text-[#191654] tabular-nums">
                {items.length}
              </span>
            </h3>
            <p className="text-sm text-purple-100 font-medium tabular-nums">
              {doneCount} recibidos · {formatFileSize(totalBytes)} totales
            </p>
          </div>
          {items.length > 0 && !isUploadingBatch && (
            <button
              type="button"
              onClick={() => setItems([])}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-extrabold bg-white/15 border-2 border-white/30 text-white hover:bg-rose-600 hover:border-rose-600 transition-colors shrink-0"
            >
              <Trash2 className="h-4 w-4" />
              Limpiar lista
            </button>
          )}
        </div>

        <div className="p-6 flex-1 flex flex-col min-h-0">
          {/* Barra de progreso total del lote */}
          {items.length > 0 && (
            <div className="mb-4 shrink-0">
              <div className="flex items-center justify-between text-sm font-extrabold mb-1.5">
                <span className="text-[#191654]">Progreso total del lote</span>
                <span className="text-[#8E0E75] tabular-nums">{totalProgress}%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-[#EAE4F7] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#191654] to-[#8E0E75] transition-all duration-300"
                  style={{ width: `${totalProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Confirmación clara cuando ya se enviaron archivos */}
          {doneCount > 0 && pendingCount === 0 && !isUploadingBatch && (
            <div className="mb-4 p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-300 flex items-start gap-3 shrink-0">
              <CheckCircle2 className="h-6 w-6 text-[#3BB54A] shrink-0 mt-0.5" />
              <div className="text-sm text-emerald-950">
                <p className="font-extrabold text-base">Enviado a la cola privada de Project Manager</p>
                <p className="text-sm text-emerald-800 mt-0.5 font-medium">
                  Project Manager revisará los archivos, añadirá su descripción y decidirá cuándo publicarlos al cliente.
                </p>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {items.length === 0 ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-6 space-y-3">
                <div className="w-16 h-16 rounded-2xl bg-[#F3EEFA] border-2 border-[#D8CFF0] flex items-center justify-center">
                  <ShieldCheck className="h-9 w-9 text-[#8E0E75]" />
                </div>
                <p className="text-xl font-extrabold text-[#191654]">Sin archivos seleccionados todavía</p>
                <p className="text-sm sm:text-base font-medium text-slate-600 max-w-sm leading-relaxed">
                  Esta vista es de solo carga privada: por confidencialidad no se muestran entregas anteriores ni datos de clientes.
                </p>
              </div>
            ) : (
              items.map((item) => (
                <div
                  key={item.localId}
                  className="p-4 rounded-xl border-2 border-[#EAE4F7] bg-[#FAF8FE] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <p className="text-base font-extrabold text-[#191654] truncate" title={item.relativePath || item.file.name}>
                        {item.relativePath || item.file.name}
                      </p>
                      <p className="text-xs sm:text-sm font-semibold text-slate-600 tabular-nums mt-0.5">
                        {formatFileSize(item.file.size)}
                        {item.status === 'done' && (
                          <span className="ml-2 text-emerald-700 font-extrabold">Recibido en cola Project Manager</span>
                        )}
                        {item.status === 'uploading' && (
                          <span className="ml-2 text-[#8E0E75] font-extrabold">Subiendo {item.progress}%</span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {(item.status === 'error' || item.status === 'cancelled') && (
                        <button
                          type="button"
                          onClick={() => uploadSingleItem(item, `retry_${Date.now().toString(36)}`)}
                          title="Reintentar archivo"
                          className="p-1.5 rounded-lg bg-white border border-[#D8CFF0] text-[#8E0E75] hover:bg-[#F8F6FC]"
                        >
                          <RefreshCw className="h-4 w-4" />
                        </button>
                      )}
                      {item.status === 'uploading' ? (
                        <button
                          type="button"
                          onClick={() => handleCancelItem(item.localId)}
                          title="Cancelar"
                          className="p-1.5 rounded-lg bg-white border border-rose-200 text-rose-600 hover:bg-rose-50"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.localId)}
                          title="Quitar de la lista"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {item.status === 'error' && item.error && (
                    <p className="text-sm text-rose-700 font-bold flex items-center gap-1.5">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      {item.error}
                    </p>
                  )}

                  <div className="h-2 w-full rounded-full bg-[#EAE4F7] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${
                        item.status === 'done'
                          ? 'bg-[#3BB54A]'
                          : item.status === 'error'
                          ? 'bg-rose-600'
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
    </div>
  );
}
