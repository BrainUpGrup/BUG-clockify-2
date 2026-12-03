'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Building2,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  CloudUpload,
  Eye,
  FileArchive,
  FileText,
  FileUp,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderUp,
  Home,
  LogOut,
  Pencil,
  RefreshCw,
  Search,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { AnimatedDownloadIcon } from '@/components/ui/animated-download-icon';
import { AppSlideTabs } from '@/components/ui/app-slide-tabs';
import { CompanyLogo } from '@/components/ui/company-logo';
import { notify } from '@/lib/feedback';
import { uploadFileResumableV3 } from '@/lib/client-area/resumable-uploader';
import {
  ClientFolder,
  ClientPublicationVersion,
  PublicClientAccount,
} from '@/types/client-area';
import {
  describeRemainingExpiry,
  formatFileSize,
  formatMadridCompact,
  formatMadridDateTime,
} from '@/lib/client-area/time';

interface PortalFolder extends ClientFolder {
  newCount: number;
  pendingCount: number;
  fileCount: number;
}

interface PortalCompanyInfo {
  id: string;
  name: string;
  client_code: string;
  logo_url?: string | null;
  legal_name: string;
  cif?: string | null;
  fiscal_address?: string | null;
  postal_code?: string | null;
  city?: string | null;
  province?: string | null;
  country?: string | null;
  billing_email?: string | null;
  notifications_email: string;
  account_manager: string;
}

interface PortalUploadRow {
  localId: string;
  file: File;
  relativePath: string | null;
  status: 'queued' | 'uploading' | 'done' | 'error';
  progress: number;
  error?: string;
}

export default function ClientAreaPortalPage() {
  const router = useRouter();
  const [section, setSection] = useState<'inicio' | 'empresa'>('inicio');

  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<PublicClientAccount | null>(null);
  const [company, setCompany] = useState<PortalCompanyInfo | null>(null);
  const [folders, setFolders] = useState<PortalFolder[]>([]);
  const [files, setFiles] = useState<ClientPublicationVersion[]>([]);
  const [summary, setSummary] = useState({
    newCount: 0,
    pendingDownloadCount: 0,
    totalPublishedCount: 0,
    clientMaterialCount: 0,
  });

  // Filtros y selección múltiple en Archivos recibidos por Brain Up
  const [trafficFilter, setTrafficFilter] = useState<'all' | 'red' | 'amber' | 'green'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [downloadingZip, setDownloadingZip] = useState(false);

  // Vista previa (retira Nuevo, mantiene Pendiente de descarga)
  const [previewFile, setPreviewFile] = useState<ClientPublicationVersion | null>(null);

  // Material del cliente (subidas + subcarpetas propias)
  const [activeMaterialFolderId, setActiveMaterialFolderId] = useState<string | null>(null);
  const [newSubfolderName, setNewSubfolderName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renamingName, setRenamingName] = useState('');
  const [uploadQueue, setUploadQueue] = useState<PortalUploadRow[]>([]);
  const [isUploadingMaterial, setIsUploadingMaterial] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [showSentAccordion, setShowSentAccordion] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // Mi empresa (solo Teléfono y Cargo editables)
  const [phoneInput, setPhoneInput] = useState('');
  const [jobTitleInput, setJobTitleInput] = useState('');
  const [savingContact, setSavingContact] = useState(false);

  const loadPortal = useCallback(async () => {
    try {
      const res = await fetch('/api/client-area/portal', { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/clientes/login');
        return;
      }
      const data = await res.json();
      if (res.ok && data.ok) {
        setAccount(data.account);
        setCompany(data.company);
        setFolders(data.folders || []);
        setFiles(data.files || []);
        setSummary(data.summary || { newCount: 0, pendingDownloadCount: 0, totalPublishedCount: 0, clientMaterialCount: 0 });
        setPhoneInput(data.account?.phone || '');
        setJobTitleInput(data.account?.job_title || '');

        const clientRoot = (data.folders || []).find(
          (f: PortalFolder) => f.folder_kind === 'client_material' && !f.parent_id
        );
        if (clientRoot) {
          setActiveMaterialFolderId((prev) => prev || clientRoot.id);
        }
      }
    } catch {
      notify('Error cargando tu Área de Clientes.', { type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  const handleLogout = async () => {
    await fetch('/api/client-area/auth/session', { method: 'DELETE' });
    router.replace('/clientes/login');
  };

  // Abrir vista previa: retira "Nuevo" en servidor SIN quitar "Pendiente de descarga"
  const handleOpenPreview = async (file: ClientPublicationVersion) => {
    setPreviewFile(file);
    if (file.is_new_for_account) {
      setFiles((prev) => prev.map((f) => (f.id === file.id ? { ...f, is_new_for_account: false } : f)));
      await fetch('/api/client-area/portal/seen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionId: file.id }),
      }).catch(() => {});
      loadPortal();
    }
  };

  // Descarga individual con refresco automático para retirar "Pendiente de descarga" tras completar
  const handleDownloadSingle = (file: ClientPublicationVersion) => {
    const link = document.createElement('a');
    link.href = `/api/client-area/download/${file.id}`;
    link.download = file.file_name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // Refrescar tras breve pausa para reflejar descarga confirmada
    setTimeout(() => loadPortal(), 1600);
    setTimeout(() => loadPortal(), 4500);
  };

  // Descarga ZIP de varios archivos o carpeta entera
  const handleDownloadZip = async (payload: { versionIds?: string[]; folderId?: string }, label: string) => {
    setDownloadingZip(true);
    try {
      const res = await fetch('/api/client-area/download/zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        notify(err.error || 'No se pudo generar el archivo ZIP.', { type: 'error' });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${label.replace(/[^a-zA-Z0-9_-]/g, '_')}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('Descarga ZIP completada.', { type: 'success' });
      setSelectedFileIds(new Set());
      setSelectMode(false);
      await loadPortal();
    } catch {
      notify('Error descargando el paquete ZIP.', { type: 'error' });
    } finally {
      setDownloadingZip(false);
    }
  };

  // Carpetas de Material del cliente
  const clientMaterialFolders = useMemo(
    () => folders.filter((f) => f.folder_kind === 'client_material'),
    [folders]
  );
  const clientMaterialRoot = useMemo(
    () => clientMaterialFolders.find((f) => !f.parent_id) || clientMaterialFolders[0] || null,
    [clientMaterialFolders]
  );
  const clientUploadedFiles = useMemo(
    () =>
      files.filter(
        (f) =>
          f.source_origin === 'client' &&
          (!activeMaterialFolderId || f.folder_id === activeMaterialFolderId)
      ),
    [files, activeMaterialFolderId]
  );

  // Archivos recibidos desde Brain Up con lógica de semáforo:
  // ROJO = caduca pronto (<= 3 días / < 24h)
  // AMARILLO = aún pendiente de descargar
  // VERDE = descargado y sin caducidad próxima
  const receivedFromBrainUp = useMemo(() => {
    const rank = (tone: 'red' | 'amber' | 'green') => (tone === 'red' ? 0 : tone === 'amber' ? 1 : 2);
    return files
      .filter((f) => f.source_origin !== 'client')
      .map((f) => {
        const exp = describeRemainingExpiry(f.expires_at);
        const isExpiringSoon =
          exp.urgency === 'critical' || exp.urgency === 'warning' || exp.urgency === 'expired';
        const tone: 'red' | 'amber' | 'green' = isExpiringSoon
          ? 'red'
          : f.is_pending_download
          ? 'amber'
          : 'green';
        return { file: f, exp, tone };
      })
      .sort((a, b) => {
        if (rank(a.tone) !== rank(b.tone)) return rank(a.tone) - rank(b.tone);
        return Date.parse(b.file.published_at) - Date.parse(a.file.published_at);
      });
  }, [files]);

  const trafficCounts = useMemo(() => {
    let red = 0;
    let amber = 0;
    let green = 0;
    for (const item of receivedFromBrainUp) {
      if (item.tone === 'red') red++;
      else if (item.tone === 'amber') amber++;
      else green++;
    }
    return { red, amber, green };
  }, [receivedFromBrainUp]);

  const visibleReceivedFromBrainUp = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return receivedFromBrainUp.filter(({ file, tone }) => {
      if (trafficFilter !== 'all' && tone !== trafficFilter) return false;
      if (q) {
        const hay = `${file.file_name} ${file.description} ${file.folder_path || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [receivedFromBrainUp, trafficFilter, searchQuery]);

  // Subida de archivos/carpetas del cliente con recuperación individual por archivo fallido
  const enqueueClientFiles = (list: FileList | File[]) => {
    const arr = Array.from(list);
    if (arr.length === 0) return;
    const rows: PortalUploadRow[] = arr.map((f) => {
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
      return {
        localId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file: f,
        relativePath: rel && rel.trim() ? rel : null,
        status: 'queued',
        progress: 0,
      };
    });
    setUploadQueue((prev) => [...rows, ...prev]);
  };

  const uploadOneClientItem = async (row: PortalUploadRow, batchId: string) => {
    if (!company) return;
    setUploadQueue((prev) =>
      prev.map((r) => (r.localId === row.localId ? { ...r, status: 'uploading', progress: 3, error: undefined } : r))
    );
    try {
      await uploadFileResumableV3({
        file: row.file,
        companyId: company.id,
        targetScope: 'client_material',
        folderId: activeMaterialFolderId || clientMaterialRoot?.id || null,
        relativePath: row.relativePath,
        batchId,
        onProgress: (pct) => {
          setUploadQueue((prev) =>
            prev.map((r) => (r.localId === row.localId ? { ...r, progress: pct } : r))
          );
        },
      });
      setUploadQueue((prev) =>
        prev.map((r) => (r.localId === row.localId ? { ...r, status: 'done', progress: 100 } : r))
      );
    } catch (err: unknown) {
      setUploadQueue((prev) =>
        prev.map((r) =>
          r.localId === row.localId
            ? { ...r, status: 'error', error: err instanceof Error ? err.message : 'Error subiendo archivo.' }
            : r
        )
      );
    }
  };

  const handleStartClientUpload = async () => {
    const pending = uploadQueue.filter((r) => r.status === 'queued' || r.status === 'error');
    if (pending.length === 0) return;
    setIsUploadingMaterial(true);
    const batchId = `cli_${Date.now().toString(36)}`;
    for (const row of pending) {
      await uploadOneClientItem(row, batchId);
    }
    setIsUploadingMaterial(false);
    await loadPortal();
  };

  const handleCreateClientSubfolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubfolderName.trim()) return;
    const res = await fetch('/api/client-area/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_folder',
        parentId: activeMaterialFolderId || clientMaterialRoot?.id,
        name: newSubfolderName.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      notify(data.error || 'No se pudo crear la subcarpeta.', { type: 'error' });
      return;
    }
    setNewSubfolderName('');
    notify('Subcarpeta creada.', { type: 'success' });
    await loadPortal();
  };

  const handleRenameClientSubfolder = async (folderId: string) => {
    if (!renamingName.trim()) return;
    const res = await fetch('/api/client-area/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'rename_folder',
        folderId,
        name: renamingName.trim(),
      }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      setRenamingId(null);
      notify('Subcarpeta renombrada.', { type: 'success' });
      await loadPortal();
    } else {
      notify(data.error || 'No se pudo renombrar la subcarpeta.', { type: 'error' });
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingContact(true);
    try {
      const res = await fetch('/api/client-area/portal', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: phoneInput.trim(),
          job_title: jobTitleInput.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setAccount(data.account);
        notify('Datos de contacto guardados.', { type: 'success' });
      } else {
        notify(data.error || 'No se pudieron guardar los cambios.', { type: 'error' });
      }
    } finally {
      setSavingContact(false);
    }
  };

  if (loading || !company || !account) {
    return (
      <div className="h-screen max-h-screen overflow-hidden bg-[#F8F6FC] flex items-center justify-center">
        <p className="text-base font-bold text-[#191654]">Cargando tu Área de Clientes...</p>
      </div>
    );
  }

  return (
    <div className="h-screen max-h-screen overflow-hidden bg-[#F5F2FB] text-[#191654] flex flex-col">
      {/* Cabecera GRANDE en Blanco Puro (DM-13 + DM-17) */}
      <header className="w-full bg-white border-b-2 border-[#D8CFF0] shadow-xs shrink-0 z-30">
        <div className="w-full px-5 sm:px-8 lg:px-10 py-4 sm:py-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white border-2 border-[#D8CFF0] p-2 flex items-center justify-center shrink-0 shadow-xs">
              <CompanyLogo
                companyId={company.id}
                name={company.name}
                logoUrl={company.logo_url}
                size="lg"
                interactive
                welcomeTrigger
              />
            </div>
            <div className="min-w-0">
              <span className="block text-2xl sm:text-3xl font-extrabold text-[#191654] leading-tight truncate">
                {company.name}
              </span>
              <p className="text-sm sm:text-base font-semibold text-slate-600 truncate mt-0.5">
                Área de Clientes Brain Up Grup · {account.full_name}
              </p>
            </div>
          </div>

          {/* 2 Pestañas extra anchas con selector deslizante */}
          <nav aria-label="Navegación principal" className="flex-1 flex justify-center min-w-[320px] max-w-xl">
            <AppSlideTabs
              value={section}
              onChange={(next) => setSection(next)}
              variant="gradient"
              size="lg"
              surface="lilac"
              className="!flex w-full shadow-xs"
              itemClassName="flex-1 min-w-[160px]"
              options={[
                {
                  value: 'inicio',
                  label: 'Inicio',
                  icon: <Home className="h-5 w-5" />,
                  badge:
                    trafficCounts.red + trafficCounts.amber > 0
                      ? trafficCounts.red + trafficCounts.amber
                      : undefined,
                  badgeTone: trafficCounts.red > 0 ? 'rose' : 'green',
                },
                {
                  value: 'empresa',
                  label: 'Mi empresa',
                  icon: <Building2 className="h-5 w-5" />,
                },
              ]}
            />
          </nav>

          {/* Resumen rápido (Recibidos / Enviados) + Actualizar + Salir (misma altura y tamaño exacto) */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="hidden xl:flex items-center gap-2.5 h-12 bg-[#F8F6FC] border-2 border-[#D8CFF0] rounded-xl px-4 text-[#191654] tabular-nums">
              <span className="inline-flex items-center gap-2 text-base font-extrabold">
                <FolderOpen className="h-5 w-5 text-[#8E0E75]" />
                Recibidos:
                <span className="px-2.5 py-0.5 rounded-lg bg-[#8E0E75] text-white text-base font-extrabold leading-tight">
                  {receivedFromBrainUp.length}
                </span>
              </span>
              <span className="text-[#D8CFF0]">|</span>
              <span className="inline-flex items-center gap-2 text-base font-extrabold">
                <Upload className="h-5 w-5 text-[#8E0E75]" />
                Enviados:
                <span className="px-2.5 py-0.5 rounded-lg bg-[#191654] text-white text-base font-extrabold leading-tight">
                  {summary.clientMaterialCount}
                </span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                loadPortal();
                notify('Datos actualizados.', { type: 'info' });
              }}
              title="Actualizar archivos y estado"
              className="inline-flex items-center gap-2 h-12 px-4 rounded-xl text-base font-extrabold bg-[#F8F6FC] border-2 border-[#D8CFF0] text-[#191654] hover:border-[#8E0E75] hover:bg-[#EFE6FB] shadow-xs transition-colors"
            >
              <RefreshCw className="h-5 w-5 text-[#8E0E75]" />
              <span className="hidden sm:inline">Actualizar</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 h-12 px-5 rounded-xl text-base font-extrabold bg-white border-2 border-[#8E0E75] text-[#8E0E75] hover:bg-rose-600 hover:text-white hover:border-rose-600 shadow-xs transition-colors"
            >
              <LogOut className="h-5 w-5" />
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="w-full max-w-none px-5 sm:px-8 lg:px-10 py-5 flex-1 min-h-0 overflow-hidden flex flex-col">
        {/* ================================================================= */}
        {/* SECCIÓN 1: INICIO (2 COLUMNAS GRANDES + SEMÁFORO, CERO SCROLL)    */}
        {/* ================================================================= */}
        {section === 'inicio' && (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch overflow-hidden">
            {/* COLUMNA 1: SUBIR ARCHIVO PARA BRAIN UP (LILA FUERTE DE ABUELA #8E0E75) */}
            <section className="lg:col-span-5 h-full min-h-0 bg-white border-2 border-[#8E0E75] rounded-2xl overflow-hidden shadow-md flex flex-col">
              <div className="bg-[#8E0E75] px-6 py-4 text-white shrink-0">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                    <CloudUpload className="h-7 w-7 text-white" />
                  </div>
                  <div>
                    <h1 className="text-xl sm:text-2xl font-extrabold leading-tight">
                      Subir archivo para Brain Up
                    </h1>
                    <p className="text-sm text-purple-100 mt-0.5">
                      Envía archivos o carpetas completas directamente al equipo
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-5 flex-1 min-h-0 overflow-y-auto space-y-5">
                {/* Zona grande de arrastre y selección */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    if (e.dataTransfer.files?.length) enqueueClientFiles(e.dataTransfer.files);
                  }}
                  className={`rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
                    isDragging
                      ? 'border-[#8E0E75] bg-[#EFE6FB] scale-[1.01]'
                      : 'border-[#BFA8E8] bg-[#F7F2FD] hover:border-[#8E0E75]'
                  }`}
                >
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#191654] to-[#8E0E75] text-white flex items-center justify-center mx-auto mb-4 shadow-md">
                    <Upload className="h-8 w-8" />
                  </div>
                  <p className="text-xl font-extrabold text-[#191654]">
                    Arrastra aquí tus archivos o carpetas
                  </p>
                  <p className="text-base text-slate-700 font-medium mt-1.5">
                    o pulsa uno de los botones para seleccionarlos desde tu ordenador
                  </p>

                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl text-base font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] shadow-md transition-colors"
                    >
                      <FileUp className="h-5 w-5" />
                      Seleccionar archivos
                    </button>
                    <button
                      type="button"
                      onClick={() => folderInputRef.current?.click()}
                      className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl text-base font-extrabold bg-white border-2 border-[#8E0E75] text-[#191654] hover:bg-[#EFE6FB] transition-colors"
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
                      if (e.target.files) enqueueClientFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={folderInputRef}
                    type="file"
                    multiple
                    // @ts-expect-error webkitdirectory estándar para subida de carpetas
                    webkitdirectory=""
                    directory=""
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) enqueueClientFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </div>

                {/* Cola activa si el cliente acaba de añadir archivos desde Inicio */}
                {uploadQueue.length > 0 && (
                  <div className="space-y-3 p-4 rounded-2xl bg-[#F8F6FC] border-2 border-[#D8CFF0]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-base font-extrabold text-[#191654]">
                        Archivos listos para enviar ({uploadQueue.length})
                      </span>
                      <button
                        type="button"
                        disabled={isUploadingMaterial || uploadQueue.every((u) => u.status === 'done')}
                        onClick={handleStartClientUpload}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-base font-extrabold bg-[#3BB54A] text-white hover:bg-[#2F9E3D] shadow-sm disabled:opacity-40"
                      >
                        <CloudUpload className="h-5 w-5" />
                        {isUploadingMaterial ? 'Enviando...' : 'Enviar ahora'}
                      </button>
                    </div>

                    <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                      {uploadQueue.map((row) => (
                        <div key={row.localId} className="p-3 rounded-xl border border-[#D8CFF0] bg-white space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="font-extrabold text-[#191654] truncate">
                              {row.relativePath || row.file.name}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-sm font-semibold text-slate-600 tabular-nums">
                                {formatFileSize(row.file.size)}
                              </span>
                              {row.status === 'error' && (
                                <button
                                  type="button"
                                  onClick={() => uploadOneClientItem(row, `retry_${Date.now().toString(36)}`)}
                                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-extrabold"
                                >
                                  Reintentar
                                </button>
                              )}
                              {row.status === 'done' && (
                                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-extrabold">
                                  Enviado
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="h-2 w-full rounded-full bg-[#EAE4F7] overflow-hidden">
                            <div
                              className={`h-full ${
                                row.status === 'done'
                                  ? 'bg-[#3BB54A]'
                                  : row.status === 'error'
                                  ? 'bg-rose-600'
                                  : 'bg-[#8E0E75]'
                              }`}
                              style={{ width: `${row.status === 'done' ? 100 : row.progress}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Desplegable sin scroll interno: Subcarpetas propias + Archivos enviados por el cliente */}
                <div className="pt-4 border-t-2 border-[#EAE4F7]">
                  <button
                    type="button"
                    onClick={() => setShowSentAccordion((v) => !v)}
                    aria-expanded={showSentAccordion}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#F7F2FD] border-2 border-[#D8CFF0] hover:border-[#8E0E75] text-left transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Folder className="h-5 w-5 text-[#8E0E75] shrink-0" />
                      <span className="text-base font-extrabold text-[#191654]">
                        Archivos enviados por ti
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-sm font-extrabold bg-[#8E0E75] text-white tabular-nums">
                        {clientUploadedFiles.length}
                      </span>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 text-[#8E0E75] shrink-0 transition-transform duration-200 ${
                        showSentAccordion ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showSentAccordion && (
                    <div className="mt-3 space-y-3">
                      {/* Selector de subcarpeta propia */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {clientMaterialFolders.map((cf) => {
                          const active = activeMaterialFolderId === cf.id;
                          const isRoot = !cf.parent_id;
                          return (
                            <div
                              key={cf.id}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-extrabold border-2 ${
                                active
                                  ? 'bg-[#191654] text-white border-[#191654]'
                                  : 'bg-[#F8F6FC] text-[#191654] border-[#D8CFF0]'
                              }`}
                            >
                              {renamingId === cf.id ? (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={renamingName}
                                    onChange={(e) => setRenamingName(e.target.value)}
                                    className="px-2 py-0.5 text-sm rounded bg-white text-[#191654] w-32"
                                    autoFocus
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleRenameClientSubfolder(cf.id)}
                                    className="px-2 py-0.5 rounded bg-[#8E0E75] text-white text-xs font-extrabold"
                                  >
                                    OK
                                  </button>
                                  <button type="button" onClick={() => setRenamingId(null)} className="text-slate-300">
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setActiveMaterialFolderId(cf.id)}
                                    className="inline-flex items-center gap-1.5"
                                  >
                                    <Folder className="h-4 w-4" />
                                    {cf.name}
                                  </button>
                                  {!isRoot && (
                                    <button
                                      type="button"
                                      title="Renombrar subcarpeta"
                                      onClick={() => {
                                        setRenamingId(cf.id);
                                        setRenamingName(cf.name);
                                      }}
                                      className="ml-0.5 opacity-80 hover:opacity-100"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Crear nueva subcarpeta */}
                      <form onSubmit={handleCreateClientSubfolder} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={newSubfolderName}
                          onChange={(e) => setNewSubfolderName(e.target.value)}
                          placeholder="Crear subcarpeta (ej. Fotos producto 2026)..."
                          className="flex-1 px-3.5 py-2 text-sm rounded-xl border-2 border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                        />
                        <button
                          type="submit"
                          disabled={!newSubfolderName.trim()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-extrabold bg-[#EFE6FB] border-2 border-[#CBB5EC] text-[#8E0E75] hover:bg-[#8E0E75] hover:text-white disabled:opacity-40 transition-colors"
                        >
                          <FolderPlus className="h-4 w-4" />
                          Crear
                        </button>
                      </form>

                      {/* Listado completo sin scroll interno */}
                      <div className="space-y-2">
                        {clientUploadedFiles.length === 0 ? (
                          <p className="text-sm font-medium text-slate-500 py-4 text-center bg-[#FAF8FE] rounded-xl border border-[#EAE4F7]">
                            Todavía no has subido archivos en esta carpeta.
                          </p>
                        ) : (
                          clientUploadedFiles.map((f) => (
                            <div
                              key={f.id}
                              className="p-3 rounded-xl border-2 border-[#EAE4F7] bg-[#FAF8FE] flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-extrabold text-[#191654] truncate">{f.file_name}</p>
                                <p className="text-xs font-semibold text-slate-600 tabular-nums">
                                  {formatFileSize(f.size_bytes)} · {formatMadridCompact(f.published_at)}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDownloadSingle(f)}
                                className="group/download px-3 py-1.5 rounded-xl bg-white border-2 border-[#D8CFF0] text-xs font-extrabold text-[#191654] hover:border-[#8E0E75] hover:text-[#8E0E75] inline-flex items-center gap-1.5 shrink-0"
                              >
                                <AnimatedDownloadIcon className="h-3.5 w-3.5 text-[#8E0E75]" />
                                Bajar
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* COLUMNA 2: ARCHIVOS RECIBIDOS POR BRAIN UP (LILA CLARO + SEMÁFORO + BUSCADOR + ZIP + SCROLL INTERNO) */}
            <section className="lg:col-span-7 h-full min-h-0 bg-white border-2 border-[#CBB5EC] rounded-2xl overflow-hidden shadow-md flex flex-col">
              <div className="bg-[#E6D9FA] border-b-2 border-[#CBB5EC] px-6 py-4 text-[#191654] flex flex-wrap items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-white border-2 border-[#CBB5EC] flex items-center justify-center shrink-0 shadow-xs">
                    <FolderOpen className="h-7 w-7 text-[#8E0E75]" />
                  </div>
                  <div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-[#191654] leading-tight">
                      Archivos recibidos
                    </h2>
                    <p className="text-sm font-semibold text-[#5A2D7A] mt-0.5">
                      Rojo caduca pronto · Amarillo por descargar · Verde descargado
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectMode((v) => !v);
                      setSelectedFileIds(new Set());
                    }}
                    className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-extrabold transition-colors ${
                      selectMode
                        ? 'bg-[#8E0E75] text-white border-2 border-[#8E0E75]'
                        : 'bg-white border-2 border-[#CBB5EC] text-[#191654] hover:border-[#8E0E75] hover:text-[#8E0E75]'
                    }`}
                  >
                    <CheckSquare className="h-4 w-4" />
                    {selectMode ? 'Cancelar selección' : 'Seleccionar varios'}
                  </button>

                  {selectMode && selectedFileIds.size > 0 && (
                    <button
                      type="button"
                      disabled={downloadingZip}
                      onClick={() =>
                        handleDownloadZip(
                          { versionIds: Array.from(selectedFileIds) },
                          `${company.client_code}_seleccion`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-extrabold bg-[#3BB54A] text-white hover:bg-[#2F9E3D] shadow-sm disabled:opacity-50"
                    >
                      <FileArchive className="h-4 w-4" />
                      {downloadingZip ? 'Preparando ZIP...' : `Descargar ZIP (${selectedFileIds.size})`}
                    </button>
                  )}
                </div>
              </div>

              {/* Barra de filtros deslizantes del Semáforo + Buscador */}
              <div className="px-6 py-3.5 bg-[#F7F2FD] border-b-2 border-[#D8CFF0] flex flex-wrap items-center justify-between gap-3 shrink-0">
                <AppSlideTabs
                  value={trafficFilter}
                  onChange={(next) => setTrafficFilter(next)}
                  variant="plum"
                  size="sm"
                  surface="white"
                  options={[
                    { value: 'all', label: `Todos (${receivedFromBrainUp.length})` },
                    {
                      value: 'red',
                      label: 'Caducan pronto',
                      badge: trafficCounts.red,
                      badgeTone: trafficCounts.red > 0 ? 'rose' : 'neutral',
                    },
                    {
                      value: 'amber',
                      label: 'Por descargar',
                      badge: trafficCounts.amber,
                      badgeTone: trafficCounts.amber > 0 ? 'plum' : 'neutral',
                    },
                    {
                      value: 'green',
                      label: 'Descargados',
                      badge: trafficCounts.green,
                      badgeTone: trafficCounts.green > 0 ? 'green' : 'neutral',
                    },
                  ]}
                />

                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar archivo..."
                    className="w-full pl-9 pr-3 py-2 text-sm font-medium rounded-xl border-2 border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                  />
                </div>
              </div>

              {/* Listado de archivos con fondo semáforo (ROJO / AMARILLO / VERDE) con scroll interno */}
              <div className="p-5 flex-1 min-h-0 overflow-y-auto space-y-4">
                {visibleReceivedFromBrainUp.length === 0 ? (
                  <div className="py-14 text-center space-y-2">
                    <FolderOpen className="h-12 w-12 text-[#8E0E75]/40 mx-auto" />
                    <p className="text-lg font-extrabold text-[#191654]">
                      No hay archivos que coincidan con este filtro
                    </p>
                    <p className="text-base text-slate-600">
                      Cuando tu Project Manager publique entregables aparecerán aquí clasificados por color.
                    </p>
                  </div>
                ) : (
                  visibleReceivedFromBrainUp.map(({ file, exp, tone }) => {
                    const checked = selectedFileIds.has(file.id);
                    const cardToneClass =
                      tone === 'red'
                        ? 'bg-rose-50 border-2 border-rose-400 shadow-sm'
                        : tone === 'amber'
                        ? 'bg-amber-50 border-2 border-amber-400 shadow-sm'
                        : 'bg-emerald-50 border-2 border-emerald-400 shadow-sm';

                    const badgeToneClass =
                      tone === 'red'
                        ? 'bg-rose-600 text-white'
                        : tone === 'amber'
                        ? 'bg-amber-500 text-white'
                        : 'bg-[#3BB54A] text-white';

                    const badgeText =
                      tone === 'red'
                        ? `Caduca pronto · ${exp.label}`
                        : tone === 'amber'
                        ? 'Pendiente de descargar'
                        : 'Descargado';

                    const downloadBtnClass =
                      tone === 'red'
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : tone === 'amber'
                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                        : 'bg-[#3BB54A] hover:bg-[#2F9E3D] text-white';

                    return (
                      <div
                        key={file.id}
                        className={`rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 transition-all ${cardToneClass}`}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          {selectMode && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = new Set(selectedFileIds);
                                if (next.has(file.id)) next.delete(file.id);
                                else next.add(file.id);
                                setSelectedFileIds(next);
                              }}
                              className="mt-1 text-[#8E0E75]"
                              aria-label={`Seleccionar ${file.file_name}`}
                            >
                              {checked ? <CheckSquare className="h-6 w-6" /> : <Square className="h-6 w-6 text-slate-500" />}
                            </button>
                          )}

                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="text-lg sm:text-xl font-extrabold text-[#191654] break-all leading-snug">
                                {file.file_name}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-sm font-extrabold shadow-xs ${badgeToneClass}`}
                              >
                                {tone === 'red' ? (
                                  <AlertCircle className="h-4 w-4" />
                                ) : tone === 'amber' ? (
                                  <Clock className="h-4 w-4" />
                                ) : (
                                  <CheckCircle2 className="h-4 w-4" />
                                )}
                                {badgeText}
                              </span>
                            </div>

                            <p className="text-base font-semibold text-slate-800 leading-snug">
                              {file.description}
                            </p>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-bold text-slate-700">
                              <span>{file.folder_path || 'Mis archivos'}</span>
                              <span>·</span>
                              <span className="tabular-nums">{formatFileSize(file.size_bytes)}</span>
                              <span>·</span>
                              <span className="tabular-nums">{exp.label}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenPreview(file)}
                            className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-extrabold bg-white border-2 border-[#191654]/20 text-[#191654] hover:border-[#8E0E75] hover:text-[#8E0E75] shadow-xs transition-colors"
                          >
                            <Eye className="h-4 w-4" />
                            Vista previa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadSingle(file)}
                            className={`group/download inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-extrabold shadow-sm transition-colors ${downloadBtnClass}`}
                          >
                            <AnimatedDownloadIcon className="h-4 w-4" />
                            Descargar
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        )}

        {/* ================================================================= */}
        {/* SECCIÓN 4: MI EMPRESA (Fiscal solo lectura + Teléfono/Cargo)      */}
        {/* ================================================================= */}
        {section === 'empresa' && (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch overflow-hidden">
            <div className="h-full min-h-0 bg-white border-2 border-[#D4C7EE] rounded-2xl p-6 shadow-sm flex flex-col gap-4 overflow-y-auto">
              <div className="pb-3.5 border-b border-[#EAE4F7]">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#8E0E75]">
                  Solo lectura · Gestionado por Brain Up Grup
                </p>
                <h2 className="text-xl font-extrabold text-[#191654] mt-0.5">Datos de empresa y avisos</h2>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {[
                  { label: 'Razón social', value: company.legal_name || company.name },
                  { label: 'NIF / CIF', value: company.cif || 'No especificado' },
                  {
                    label: 'Dirección fiscal',
                    value:
                      [company.fiscal_address, company.postal_code, company.city, company.province]
                        .filter(Boolean)
                        .join(', ') || 'No especificada',
                  },
                  { label: 'Correo de acceso', value: account.email },
                  { label: 'Correo de avisos de archivos', value: company.notifications_email },
                  { label: 'Correo de facturación', value: company.billing_email || 'No especificado' },
                  { label: 'Project Manager', value: company.account_manager },
                ].map((item) => (
                  <div key={item.label} className="p-3.5 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0]">
                    <dt className="text-xs font-extrabold uppercase text-slate-600">{item.label}</dt>
                    <dd className="text-base font-extrabold text-[#191654] mt-1 break-words">{item.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <form
              onSubmit={handleSaveContact}
              className="h-full min-h-0 bg-white border-2 border-[#D4C7EE] rounded-2xl p-6 shadow-sm space-y-4 overflow-y-auto"
            >
              <div className="pb-3.5 border-b border-[#EAE4F7]">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#8E0E75]">
                  Datos editables de contacto
                </p>
                <h2 className="text-xl font-extrabold text-[#191654] mt-0.5">Tu perfil de interlocutor</h2>
                <p className="text-sm font-medium text-slate-600 mt-1">
                  Si necesitas modificar el correo de acceso o los datos fiscales, contacta con tu Project Manager.
                </p>
              </div>

              <div>
                <label className="block text-sm font-extrabold text-slate-600 mb-1.5">Nombre completo (solo lectura)</label>
                <input
                  type="text"
                  value={account.full_name}
                  disabled
                  className="w-full px-4 py-3 text-base font-semibold rounded-xl border-2 border-[#EAE4F7] bg-[#F8F6FC] text-slate-600"
                />
              </div>

              <div>
                <label htmlFor="cli-job" className="block text-base font-extrabold text-[#191654] mb-1.5">
                  Cargo
                </label>
                <input
                  id="cli-job"
                  type="text"
                  value={jobTitleInput}
                  onChange={(e) => setJobTitleInput(e.target.value)}
                  placeholder="Ej. Responsable de Marketing"
                  className="w-full px-4 py-3 text-base rounded-xl border-2 border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                />
              </div>

              <div>
                <label htmlFor="cli-phone" className="block text-base font-extrabold text-[#191654] mb-1.5">
                  Teléfono
                </label>
                <input
                  id="cli-phone"
                  type="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="+34 600 000 000"
                  className="w-full px-4 py-3 text-base rounded-xl border-2 border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                />
              </div>

              <button
                type="submit"
                disabled={savingContact}
                className="px-6 py-3 rounded-xl text-base font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] transition-colors disabled:opacity-50"
              >
                {savingContact ? 'Guardando...' : 'Guardar contacto'}
              </button>
            </form>
          </div>
        )}
      </main>

      {/* =================================================================== */}
      {/* MODAL DE VISTA PREVIA: descripción Project Manager + caducidad      */}
      {/* =================================================================== */}
      {previewFile && (
        <div className="fixed inset-0 z-50 bg-[#191654]/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-4xl bg-white rounded-2xl border-2 border-[#D8CFF0] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="bg-gradient-to-r from-[#191654] to-[#8E0E75] px-6 py-4 flex items-center justify-between text-white">
              <div className="min-w-0">
                <h2 className="text-lg font-extrabold truncate">{previewFile.file_name}</h2>
                <p className="text-sm text-purple-100">
                  {previewFile.folder_path || 'Mis archivos'} · {formatFileSize(previewFile.size_bytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Descripción literal de Project Manager + Caducidad exacta junto al botón Descargar */}
            <div className="px-6 py-4 bg-[#F8F6FC] border-b-2 border-[#D8CFF0] flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <p className="text-base font-extrabold text-[#191654]">{previewFile.description}</p>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="inline-flex items-center gap-1.5 font-extrabold text-[#8E0E75]">
                    <CalendarClock className="h-4 w-4" />
                    Disponible hasta:{' '}
                    {previewFile.expires_at
                      ? formatMadridDateTime(previewFile.expires_at)
                      : 'Sin caducidad (Indefinido)'}
                  </span>
                  {previewFile.source_origin !== 'client' && previewFile.is_pending_download && (
                    <span className="px-3 py-0.5 rounded-full text-xs font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                      Pendiente de descarga
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleDownloadSingle(previewFile)}
                className="group/download inline-flex items-center gap-2 px-5 py-3 rounded-xl text-base font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] shadow-sm shrink-0"
              >
                <AnimatedDownloadIcon className="h-5 w-5" />
                Descargar archivo
              </button>
            </div>

            {/* Contenido multimedia inline */}
            <div className="flex-1 bg-slate-50 p-4 overflow-auto flex items-center justify-center min-h-[320px]">
              {previewFile.mime_type.startsWith('image/') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/client-area/download/${previewFile.id}?disposition=inline`}
                  alt={previewFile.file_name}
                  className="max-h-[55vh] max-w-full rounded-xl shadow-sm object-contain"
                />
              ) : previewFile.mime_type === 'application/pdf' ? (
                <iframe
                  src={`/api/client-area/download/${previewFile.id}?disposition=inline`}
                  title={previewFile.file_name}
                  className="w-full h-[55vh] rounded-xl border border-[#D8CFF0] bg-white"
                />
              ) : previewFile.mime_type.startsWith('video/') ? (
                <video
                  controls
                  src={`/api/client-area/download/${previewFile.id}?disposition=inline`}
                  className="max-h-[55vh] max-w-full rounded-xl bg-black"
                />
              ) : previewFile.mime_type.startsWith('audio/') ? (
                <audio
                  controls
                  src={`/api/client-area/download/${previewFile.id}?disposition=inline`}
                  className="w-full max-w-lg"
                />
              ) : (
                <div className="text-center space-y-3 py-8">
                  <FileText className="h-12 w-12 text-[#8E0E75] mx-auto" />
                  <p className="text-sm font-bold text-[#191654]">
                    Este formato ({previewFile.file_name.split('.').pop()?.toUpperCase() || 'ARCHIVO'}) se abre tras descargarlo.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleDownloadSingle(previewFile)}
                    className="group/download inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C]"
                  >
                    <AnimatedDownloadIcon className="h-4 w-4" />
                    Descargar ahora
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
