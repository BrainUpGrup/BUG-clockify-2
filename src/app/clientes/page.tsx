'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Building2,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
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
  const [section, setSection] = useState<'inicio' | 'archivos' | 'material' | 'empresa'>('inicio');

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

  // Navegación Mis archivos
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [fileFilter, setFileFilter] = useState<'all' | 'new' | 'pending'>('all');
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

  // Breadcrumb actual en Mis archivos
  const breadcrumb = useMemo(() => {
    const byId = new Map(folders.map((f) => [f.id, f]));
    const chain: PortalFolder[] = [];
    let curr = currentFolderId ? byId.get(currentFolderId) : undefined;
    let guard = 0;
    while (curr && guard < 10) {
      chain.unshift(curr);
      curr = curr.parent_id ? byId.get(curr.parent_id) : undefined;
      guard++;
    }
    return chain;
  }, [folders, currentFolderId]);

  const childFolders = useMemo(
    () => folders.filter((f) => (currentFolderId ? f.parent_id === currentFolderId : !f.parent_id)),
    [folders, currentFolderId]
  );

  // Archivos visibles en Mis archivos
  const visibleFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return files.filter((f) => {
      if (fileFilter === 'new' && !f.is_new_for_account) return false;
      if (fileFilter === 'pending' && !f.is_pending_download) return false;
      if (q) {
        const hay = `${f.file_name} ${f.description} ${f.folder_path || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      } else if (currentFolderId) {
        if (f.folder_id !== currentFolderId) return false;
      } else if (fileFilter === 'all') {
        // En raíz con filtro Todos, mostrar archivos recientes de cualquier carpeta
        return true;
      }
      return true;
    });
  }, [files, fileFilter, searchQuery, currentFolderId]);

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
      <div className="min-h-screen bg-[#F8F6FC] flex items-center justify-center">
        <p className="text-sm font-bold text-[#191654]">Cargando tu Área de Clientes...</p>
      </div>
    );
  }

  const proyectosFolder = folders.find((f) => f.folder_kind === 'project' && !f.parent_id);
  const documentacionFolder = folders.find((f) => f.folder_kind === 'documentation' && !f.parent_id);
  const materialFolder = folders.find((f) => f.folder_kind === 'client_material' && !f.parent_id);

  const openFolderInFiles = (folderId: string | null, filter: 'all' | 'new' | 'pending' = 'all') => {
    setCurrentFolderId(folderId);
    setFileFilter(filter);
    setSection('archivos');
  };

  return (
    <div className="min-h-screen bg-[#F8F6FC] text-[#191654] flex flex-col">
      {/* Cabecera limpia y clara del Área de Clientes */}
      <header className="w-full bg-white border-b border-[#D8CFF0] sticky top-0 z-30">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CompanyLogo
              companyId={company.id}
              name={company.name}
              logoUrl={company.logo_url}
              size="md"
              interactive
              welcomeTrigger
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold text-[#191654] truncate">{company.name}</span>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#F8F6FC] border border-[#D8CFF0] text-[#8E0E75] tabular-nums">
                  {company.client_code}
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate">
                Área de Clientes Brain Up Grup · {account.full_name}
              </p>
            </div>
          </div>

          {/* 4 Secciones exactas V3 (sin chat, sin aprobaciones ni tareas) */}
          <nav aria-label="Navegación principal" className="flex flex-wrap items-center gap-1 bg-[#F8F6FC] p-1 rounded-2xl border border-[#D8CFF0]">
            {(
              [
                { id: 'inicio', label: 'Inicio', icon: Home },
                {
                  id: 'archivos',
                  label: 'Mis archivos',
                  icon: FolderOpen,
                  newDot: summary.newCount > 0,
                  badge: summary.newCount || undefined,
                },
                { id: 'material', label: 'Material del cliente', icon: Upload },
                { id: 'empresa', label: 'Mi empresa', icon: Building2 },
              ] as const
            ).map((nav) => {
              const Icon = nav.icon;
              const active = section === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setSection(nav.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-[#8E0E75] ${
                    active
                      ? 'bg-gradient-to-r from-[#191654] to-[#8E0E75] text-white shadow-sm'
                      : 'text-[#191654] hover:bg-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{nav.label}</span>
                  {'newDot' in nav && nav.newDot && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-600 text-white tabular-nums">
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                      {nav.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-white border border-[#D8CFF0] text-[#191654] hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Salir
          </button>
        </div>
      </header>

      <main className="w-full max-w-none px-4 sm:px-6 lg:px-8 py-5 flex-1 space-y-5">
        {/* ================================================================= */}
        {/* SECCIÓN 1: INICIO                                                 */}
        {/* ================================================================= */}
        {section === 'inicio' && (
          <div className="space-y-5">
            {/* Banner superior separado: Nuevo vs Pendiente de descarga */}
            <div className="bg-white border border-[#D8CFF0] rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-[#8E0E75]">
                  Resumen de tu espacio
                </p>
                <div className="flex flex-wrap items-center gap-3 text-base font-extrabold text-[#191654]">
                  <span className="inline-flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${summary.newCount > 0 ? 'bg-rose-600' : 'bg-slate-300'}`} />
                    Tienes <span className="text-[#8E0E75] tabular-nums">{summary.newCount}</span>{' '}
                    {summary.newCount === 1 ? 'archivo nuevo' : 'archivos nuevos'}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="inline-flex items-center gap-2">
                    <Clock className="h-4 w-4 text-amber-600" />
                    También hay{' '}
                    <span className="text-amber-700 tabular-nums">{summary.pendingDownloadCount}</span>{' '}
                    {summary.pendingDownloadCount === 1
                      ? 'archivo pendiente de descargar'
                      : 'archivos pendientes de descargar'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {summary.pendingDownloadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => openFolderInFiles(null, 'pending')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] transition-colors"
                  >
                    Ver pendientes de descargar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSection('material')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-[#F8F6FC] border border-[#D8CFF0] text-[#191654] hover:bg-[#EAE4F7]"
                >
                  <Upload className="h-4 w-4 text-[#8E0E75]" />
                  Subir material a Brain Up
                </button>
              </div>
            </div>

            {/* 4 Tarjetas principales: Pendientes de descargar en 1.ª posición con fondo lila abuela cuando hay pendientes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  title: 'Pendientes de descargar',
                  desc: 'Entregables recientes que todavía no has descargado.',
                  countLabel: `${summary.pendingDownloadCount} ${summary.pendingDownloadCount === 1 ? 'pendiente' : 'pendientes'}`,
                  newCount: summary.newCount,
                  pendingCount: summary.pendingDownloadCount,
                  highlightLilac: summary.pendingDownloadCount > 0,
                  onClick: () => openFolderInFiles(null, 'pending'),
                  icon: Clock,
                },
                {
                  title: 'Proyectos',
                  desc: 'Entregables y materiales organizados por proyecto.',
                  countLabel: `${proyectosFolder?.fileCount || 0} ${(proyectosFolder?.fileCount || 0) === 1 ? 'archivo' : 'archivos'}`,
                  newCount: proyectosFolder?.newCount || 0,
                  pendingCount: proyectosFolder?.pendingCount || 0,
                  highlightLilac: false,
                  onClick: () => openFolderInFiles(proyectosFolder?.id || null, 'all'),
                  icon: Folder,
                },
                {
                  title: 'Documentación',
                  desc: 'Presupuestos, facturas y contratos de tu cuenta.',
                  countLabel: `${documentacionFolder?.fileCount || 0} ${(documentacionFolder?.fileCount || 0) === 1 ? 'archivo' : 'archivos'}`,
                  newCount: documentacionFolder?.newCount || 0,
                  pendingCount: documentacionFolder?.pendingCount || 0,
                  highlightLilac: false,
                  onClick: () => openFolderInFiles(documentacionFolder?.id || null, 'all'),
                  icon: FileText,
                },
                {
                  title: 'Material que has enviado',
                  desc: 'Tus archivos y carpetas compartidos con el equipo.',
                  countLabel: `${summary.clientMaterialCount} ${summary.clientMaterialCount === 1 ? 'archivo' : 'archivos'}`,
                  newCount: 0,
                  pendingCount: 0,
                  highlightLilac: false,
                  onClick: () => setSection('material'),
                  icon: CloudUpload,
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.title}
                    type="button"
                    onClick={card.onClick}
                    className={`text-left rounded-2xl p-5 transition-all flex flex-col justify-between gap-4 focus:outline-none focus:ring-2 focus:ring-[#8E0E75] ${
                      card.highlightLilac
                        ? 'bg-gradient-to-br from-[#F4ECFC] via-[#EDE0FA] to-[#E4D1F7] border-2 border-[#8E0E75] shadow-md hover:shadow-lg'
                        : 'bg-white border border-[#D8CFF0] hover:border-[#8E0E75] shadow-sm hover:shadow-md'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center ${
                          card.highlightLilac
                            ? 'bg-[#8E0E75] text-white shadow-sm'
                            : 'bg-[#F8F6FC] border border-[#D8CFF0] text-[#8E0E75]'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      {card.newCount > 0 && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
                          <span className="w-2 h-2 rounded-full bg-rose-600" />
                          {card.newCount} Nuevo{card.newCount === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>

                    <div>
                      <h2 className="text-base font-extrabold text-[#191654]">{card.title}</h2>
                      <p
                        className={`text-xs mt-1 leading-relaxed ${
                          card.highlightLilac ? 'text-[#191654]/80 font-medium' : 'text-slate-600'
                        }`}
                      >
                        {card.desc}
                      </p>
                    </div>

                    <div
                      className={`flex items-center justify-between pt-2 border-t text-xs font-bold ${
                        card.highlightLilac ? 'border-[#8E0E75]/25' : 'border-[#F1ECFA]'
                      }`}
                    >
                      <span className="text-[#8E0E75] tabular-nums">{card.countLabel}</span>
                      {card.pendingCount > 0 && (
                        <span className="text-amber-800 tabular-nums">{card.pendingCount} sin descargar</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* SECCIÓN 2: MIS ARCHIVOS                                           */}
        {/* ================================================================= */}
        {section === 'archivos' && (
          <div className="space-y-4">
            {/* Breadcrumb + Buscador + Filtros + Descarga ZIP */}
            <div className="bg-white border border-[#D8CFF0] rounded-2xl p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Breadcrumb completo */}
                <nav aria-label="Ruta de carpetas" className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                  <button
                    type="button"
                    onClick={() => setCurrentFolderId(null)}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      !currentFolderId ? 'bg-[#191654] text-white' : 'text-[#191654] hover:bg-[#F8F6FC]'
                    }`}
                  >
                    Mis archivos
                  </button>
                  {breadcrumb.map((b) => (
                    <React.Fragment key={b.id}>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                      <button
                        type="button"
                        onClick={() => setCurrentFolderId(b.id)}
                        className={`px-2.5 py-1 rounded-lg transition-colors ${
                          currentFolderId === b.id
                            ? 'bg-[#8E0E75] text-white'
                            : 'text-[#191654] hover:bg-[#F8F6FC]'
                        }`}
                      >
                        {b.name}
                      </button>
                    </React.Fragment>
                  ))}
                </nav>

                {/* Acciones múltiples y carpeta en ZIP */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectMode((v) => !v);
                      setSelectedFileIds(new Set());
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                      selectMode
                        ? 'bg-[#191654] text-white border-[#191654]'
                        : 'bg-white text-[#191654] border-[#D8CFF0] hover:bg-[#F8F6FC]'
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
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] disabled:opacity-50"
                    >
                      <FileArchive className="h-4 w-4" />
                      {downloadingZip ? 'Preparando ZIP...' : `Descargar seleccionados (${selectedFileIds.size})`}
                    </button>
                  )}

                  {currentFolderId && (
                    <button
                      type="button"
                      disabled={downloadingZip}
                      onClick={() => {
                        const curr = folders.find((f) => f.id === currentFolderId);
                        handleDownloadZip({ folderId: currentFolderId }, `${company.client_code}_${curr?.name || 'carpeta'}`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-[#F8F6FC] border border-[#D8CFF0] text-[#8E0E75] hover:bg-[#EAE4F7] disabled:opacity-50"
                    >
                      <FileArchive className="h-4 w-4" />
                      Descargar carpeta
                    </button>
                  )}
                </div>
              </div>

              {/* Filtros Todos / Nuevos / Pendientes + Búsqueda */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EAE4F7]">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'new', label: `Nuevos (${summary.newCount})` },
                      { id: 'pending', label: `Pendientes (${summary.pendingDownloadCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFileFilter(f.id)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
                        fileFilter === f.id
                          ? 'bg-[#8E0E75] text-white'
                          : 'bg-[#F8F6FC] text-[#191654] hover:bg-[#EAE4F7]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="relative flex-1 max-w-sm">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por nombre o descripción..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:ring-2 focus:ring-[#8E0E75]"
                  />
                </div>
              </div>
            </div>

            {/* Subcarpetas del nivel actual con propagación de punto rojo + contador */}
            {!searchQuery.trim() && childFolders.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {childFolders.map((folder) => (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => setCurrentFolderId(folder.id)}
                    className="text-left bg-white border border-[#D8CFF0] hover:border-[#8E0E75] rounded-2xl p-3.5 shadow-sm transition-all flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-[#8E0E75]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Folder className="h-5 w-5 text-[#8E0E75] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#191654] truncate">{folder.name}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {folder.fileCount} {folder.fileCount === 1 ? 'archivo' : 'archivos'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {folder.newCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                          {folder.newCount}
                        </span>
                      )}
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Listado de archivos con botón Descargar siempre visible */}
            <div className="space-y-2.5">
              {visibleFiles.length === 0 ? (
                <div className="bg-white border border-[#D8CFF0] rounded-2xl p-10 text-center text-sm text-slate-500">
                  No hay archivos vigentes para mostrar con los filtros actuales.
                </div>
              ) : (
                visibleFiles.map((file) => {
                  const exp = describeRemainingExpiry(file.expires_at);
                  const checked = selectedFileIds.has(file.id);
                  return (
                    <div
                      key={file.id}
                      className={`bg-white border rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-4 transition-colors ${
                        checked ? 'border-[#8E0E75] bg-[#FAF8FE]' : 'border-[#D8CFF0]'
                      }`}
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
                            {checked ? <CheckSquare className="h-5 w-5" /> : <Square className="h-5 w-5 text-slate-400" />}
                          </button>
                        )}

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-[#191654] break-all">
                              {file.file_name}
                            </span>

                            {/* Doble codificación V3: Nuevo (rojo) separado de Pendiente de descarga (ámbar) */}
                            {file.is_new_for_account && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-50 text-rose-700 border border-rose-200">
                                <span className="w-2 h-2 rounded-full bg-rose-600" />
                                Nuevo
                              </span>
                            )}
                            {file.source_origin !== 'client' && file.is_pending_download && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                                <Clock className="h-3.5 w-3.5" />
                                Pendiente de descarga
                              </span>
                            )}
                            {file.source_origin !== 'client' && !file.is_pending_download && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Descargado
                              </span>
                            )}
                            {file.source_origin === 'client' && (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                Enviado por ti
                              </span>
                            )}
                          </div>

                          {/* Descripción literal de la PM */}
                          <p className="text-sm text-slate-700 leading-snug">{file.description}</p>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                            <span>{file.folder_path || 'Mis archivos'}</span>
                            <span>·</span>
                            <span className="tabular-nums">{formatFileSize(file.size_bytes)}</span>
                            <span>·</span>
                            <span className="tabular-nums">{formatMadridCompact(file.published_at)}</span>
                            {file.source_origin !== 'client' && (
                              <>
                                <span>·</span>
                                <span
                                  className={`font-bold ${
                                    exp.urgency === 'critical'
                                      ? 'text-rose-600'
                                      : exp.urgency === 'warning'
                                      ? 'text-amber-700'
                                      : 'text-[#8E0E75]'
                                  }`}
                                >
                                  {exp.label}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Botones siempre visibles y cómodos */}
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenPreview(file)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-[#F8F6FC] border border-[#D8CFF0] text-[#191654] hover:bg-[#EAE4F7] focus:outline-none focus:ring-2 focus:ring-[#8E0E75]"
                        >
                          <Eye className="h-4 w-4" />
                          Vista previa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadSingle(file)}
                          className="group/download inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-[#8E0E75]"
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
          </div>
        )}

        {/* ================================================================= */}
        {/* SECCIÓN 3: MATERIAL DEL CLIENTE                                   */}
        {/* ================================================================= */}
        {section === 'material' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Izquierda: Subcarpetas propias + Subida archivos/carpetas */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white border border-[#D8CFF0] rounded-2xl p-5 shadow-sm space-y-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#8E0E75]">
                    Material que envías a Brain Up Grup
                  </p>
                  <h2 className="text-lg font-extrabold text-[#191654]">
                    Subir archivos o carpetas completas
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Si subes una carpeta entera, conservaremos exactamente su estructura de subcarpetas.
                  </p>
                </div>

                {/* Subcarpetas propias con crear y renombrar */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {clientMaterialFolders.map((cf) => {
                      const active = activeMaterialFolderId === cf.id;
                      const isRoot = !cf.parent_id;
                      return (
                        <div
                          key={cf.id}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold border ${
                            active
                              ? 'bg-[#191654] text-white border-[#191654]'
                              : 'bg-[#F8F6FC] text-[#191654] border-[#D8CFF0]'
                          }`}
                        >
                          {renamingId === cf.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={renamingName}
                                onChange={(e) => setRenamingName(e.target.value)}
                                className="px-2 py-0.5 text-xs rounded bg-white text-[#191654] w-32"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => handleRenameClientSubfolder(cf.id)}
                                className="px-2 py-0.5 rounded bg-[#8E0E75] text-white text-[10px]"
                              >
                                OK
                              </button>
                              <button type="button" onClick={() => setRenamingId(null)} className="text-slate-300">
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setActiveMaterialFolderId(cf.id)}
                                className="inline-flex items-center gap-1.5"
                              >
                                <Folder className="h-3.5 w-3.5" />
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
                                  className="ml-1 opacity-75 hover:opacity-100"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <form onSubmit={handleCreateClientSubfolder} className="flex items-center gap-2 max-w-md">
                    <input
                      type="text"
                      value={newSubfolderName}
                      onChange={(e) => setNewSubfolderName(e.target.value)}
                      placeholder="Nueva subcarpeta propia (ej. Fotos producto 2026)..."
                      className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                    />
                    <button
                      type="submit"
                      disabled={!newSubfolderName.trim()}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-extrabold bg-[#F8F6FC] border border-[#D8CFF0] text-[#8E0E75] hover:bg-[#EAE4F7] disabled:opacity-40"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      Crear
                    </button>
                  </form>
                </div>

                {/* Zona de arrastre */}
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
                  className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
                    isDragging ? 'border-[#8E0E75] bg-[#F4EFFA]' : 'border-[#D8CFF0] bg-[#FAF8FE]'
                  }`}
                >
                  <CloudUpload className="h-8 w-8 text-[#8E0E75] mx-auto mb-2" />
                  <p className="text-sm font-extrabold text-[#191654]">
                    Arrastra aquí tus archivos o carpetas
                  </p>
                  <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C]"
                    >
                      <FileUp className="h-4 w-4" />
                      Seleccionar archivos
                    </button>
                    <button
                      type="button"
                      onClick={() => folderInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-white border border-[#D8CFF0] text-[#191654] hover:bg-[#F8F6FC]"
                    >
                      <FolderUp className="h-4 w-4 text-[#8E0E75]" />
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

                {/* Cola de subida con recuperación individual por archivo fallido */}
                {uploadQueue.length > 0 && (
                  <div className="space-y-2.5 pt-2 border-t border-[#EAE4F7]">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#191654]">
                        Archivos preparados ({uploadQueue.length})
                      </span>
                      <button
                        type="button"
                        disabled={isUploadingMaterial || uploadQueue.every((u) => u.status === 'done')}
                        onClick={handleStartClientUpload}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-[#191654] text-white hover:bg-[#26217A] disabled:opacity-40"
                      >
                        <CloudUpload className="h-4 w-4" />
                        {isUploadingMaterial ? 'Enviando...' : 'Enviar archivos'}
                      </button>
                    </div>

                    <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                      {uploadQueue.map((row) => (
                        <div key={row.localId} className="p-2.5 rounded-xl border border-[#EAE4F7] bg-[#FAF8FE] space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-[#191654] truncate">
                              {row.relativePath || row.file.name}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[11px] text-slate-500 tabular-nums">
                                {formatFileSize(row.file.size)}
                              </span>
                              {row.status === 'error' && (
                                <button
                                  type="button"
                                  onClick={() => uploadOneClientItem(row, `retry_${Date.now().toString(36)}`)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-rose-200 text-rose-700 text-[11px] font-bold"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  Reintentar
                                </button>
                              )}
                              {row.status === 'done' && (
                                <span className="text-[11px] font-extrabold text-emerald-700">Recibido</span>
                              )}
                            </div>
                          </div>
                          {row.error && (
                            <p className="text-[11px] text-rose-600 font-semibold flex items-center gap-1">
                              <AlertCircle className="h-3.5 w-3.5" />
                              {row.error}
                            </p>
                          )}
                          <div className="h-1.5 w-full rounded-full bg-[#EAE4F7] overflow-hidden">
                            <div
                              className={`h-full ${
                                row.status === 'done'
                                  ? 'bg-emerald-500'
                                  : row.status === 'error'
                                  ? 'bg-rose-500'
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
              </div>
            </div>

            {/* Derecha: Material ya enviado en esta carpeta */}
            <div className="lg:col-span-5 bg-white border border-[#D8CFF0] rounded-2xl p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-extrabold text-[#191654]">
                Archivos enviados en esta carpeta ({clientUploadedFiles.length})
              </h3>
              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {clientUploadedFiles.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    Todavía no has subido archivos en esta carpeta.
                  </p>
                ) : (
                  clientUploadedFiles.map((f) => (
                    <div
                      key={f.id}
                      className="p-3 rounded-xl border border-[#EAE4F7] bg-[#FAF8FE] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#191654] truncate">{f.file_name}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {formatFileSize(f.size_bytes)} · {formatMadridCompact(f.published_at)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadSingle(f)}
                        className="group/download px-2.5 py-1.5 rounded-lg bg-white border border-[#D8CFF0] text-xs font-bold text-[#191654] hover:bg-[#F8F6FC] inline-flex items-center gap-1 shrink-0"
                      >
                        <AnimatedDownloadIcon className="h-3.5 w-3.5 text-[#8E0E75]" />
                        Bajar
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* SECCIÓN 4: MI EMPRESA (Fiscal solo lectura + Teléfono/Cargo)      */}
        {/* ================================================================= */}
        {section === 'empresa' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            <div className="bg-white border border-[#D8CFF0] rounded-2xl p-5 shadow-sm space-y-3">
              <div className="pb-3 border-b border-[#EAE4F7]">
                <p className="text-xs font-bold uppercase tracking-wider text-[#8E0E75]">
                  Solo lectura · Gestionado por Brain Up Grup
                </p>
                <h2 className="text-base font-extrabold text-[#191654]">Datos de empresa y avisos</h2>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                {[
                  { label: 'Razón social', value: company.legal_name || company.name },
                  { label: 'Código de cliente', value: company.client_code },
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
                  <div key={item.label} className="p-3 rounded-xl bg-[#F8F6FC] border border-[#EAE4F7]">
                    <dt className="text-[11px] font-bold uppercase text-slate-500">{item.label}</dt>
                    <dd className="text-sm font-bold text-[#191654] mt-0.5 break-words">{item.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <form
              onSubmit={handleSaveContact}
              className="bg-white border border-[#D8CFF0] rounded-2xl p-5 shadow-sm space-y-4"
            >
              <div className="pb-3 border-b border-[#EAE4F7]">
                <p className="text-xs font-bold uppercase tracking-wider text-[#8E0E75]">
                  Datos editables de contacto
                </p>
                <h2 className="text-base font-extrabold text-[#191654]">Tu perfil de interlocutor</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Si necesitas modificar el correo de acceso o los datos fiscales, contacta con tu Project Manager.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Nombre completo (solo lectura)</label>
                <input
                  type="text"
                  value={account.full_name}
                  disabled
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#EAE4F7] bg-[#F8F6FC] text-slate-600"
                />
              </div>

              <div>
                <label htmlFor="cli-job" className="block text-sm font-bold text-[#191654] mb-1.5">
                  Cargo
                </label>
                <input
                  id="cli-job"
                  type="text"
                  value={jobTitleInput}
                  onChange={(e) => setJobTitleInput(e.target.value)}
                  placeholder="Ej. Responsable de Marketing"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:ring-2 focus:ring-[#8E0E75]"
                />
              </div>

              <div>
                <label htmlFor="cli-phone" className="block text-sm font-bold text-[#191654] mb-1.5">
                  Teléfono
                </label>
                <input
                  id="cli-phone"
                  type="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="+34 600 000 000"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:ring-2 focus:ring-[#8E0E75]"
                />
              </div>

              <button
                type="submit"
                disabled={savingContact}
                className="px-5 py-3 rounded-xl text-sm font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] transition-colors disabled:opacity-50"
              >
                {savingContact ? 'Guardando...' : 'Guardar contacto'}
              </button>
            </form>
          </div>
        )}
      </main>

      {/* =================================================================== */}
      {/* MODAL DE VISTA PREVIA: muestra descripción PM + caducidad + Descargar */}
      {/* =================================================================== */}
      {previewFile && (
        <div className="fixed inset-0 z-50 bg-[#191654]/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-4xl bg-white rounded-2xl border border-[#D8CFF0] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="bg-gradient-to-r from-[#191654] to-[#8E0E75] px-5 py-3.5 flex items-center justify-between text-white">
              <div className="min-w-0">
                <h2 className="text-base font-extrabold truncate">{previewFile.file_name}</h2>
                <p className="text-xs text-purple-100">
                  {previewFile.folder_path || 'Mis archivos'} · {formatFileSize(previewFile.size_bytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Descripción literal de la PM + Caducidad exacta junto al botón Descargar */}
            <div className="px-5 py-3.5 bg-[#F8F6FC] border-b border-[#D8CFF0] flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <p className="text-sm font-bold text-[#191654]">{previewFile.description}</p>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1 font-bold text-[#8E0E75]">
                    <CalendarClock className="h-3.5 w-3.5" />
                    Disponible hasta:{' '}
                    {previewFile.expires_at
                      ? formatMadridDateTime(previewFile.expires_at)
                      : 'Sin caducidad (Indefinido)'}
                  </span>
                  {previewFile.source_origin !== 'client' && previewFile.is_pending_download && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-100 text-amber-800">
                      Pendiente de descarga
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleDownloadSingle(previewFile)}
                className="group/download inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] shadow-sm shrink-0"
              >
                <AnimatedDownloadIcon className="h-4 w-4" />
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
