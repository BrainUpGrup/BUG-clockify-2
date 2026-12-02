'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  CloudUpload,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  History,
  Inbox,
  Mail,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { AppSelect, SelectOption } from '@/components/ui/app-select';
import { CompanyLogo } from '@/components/ui/company-logo';
import { AnimatedDownloadIcon } from '@/components/ui/animated-download-icon';
import { FilePreviewModal } from '@/components/files-hub/file-preview-modal';
import { PublishModal } from '@/components/client-area/publish-modal';
import { notify } from '@/lib/feedback';
import { uploadFileResumableV3 } from '@/lib/client-area/resumable-uploader';
import {
  ClientAreaCompany,
  ClientAreaDiagnostics,
  ClientEmailLog,
  ClientFileMovement,
  ClientFolder,
  ClientPublicationVersion,
  ClientQueueUpload,
  ExpiryPreset,
  PublicClientAccount,
} from '@/types/client-area';
import {
  describeRemainingExpiry,
  EXPIRY_PRESET_LABELS,
  formatFileSize,
  formatMadridCompact,
} from '@/lib/client-area/time';
import {
  exportMovementsToExcel,
  exportMovementsToPDF,
  MOVEMENT_EVENT_LABELS,
} from '@/lib/client-area/exports';

interface PortfolioCompany extends ClientAreaCompany {
  queueCount: number;
  publishedCount: number;
  pendingDownloadCount: number;
  clientUploadsCount: number;
  accountStatus: 'none' | 'invited' | 'active' | 'suspended' | 'revoked';
  accountEmail: string | null;
  accountName: string | null;
}

interface EnrichedQueueItem extends ClientQueueUpload {
  company_name?: string;
  client_code?: string;
}

interface PmWorkspaceProps {
  pmName: string;
  onPreviewEmployeeView?: () => void;
}

const PERIOD_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'Todo el historial' },
  { value: 'today', label: 'Hoy' },
  { value: '7d', label: 'Últimos 7 días' },
  { value: '30d', label: 'Últimos 30 días' },
  { value: 'month', label: 'Mes actual' },
];

const MOVEMENT_FILTER_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'Todos los movimientos' },
  { value: 'uploads', label: 'Subidas (cola y cliente)' },
  { value: 'published', label: 'Publicaciones y republicaciones' },
  { value: 'downloads', label: 'Descargas (iniciadas / completadas)' },
  { value: 'lifecycle', label: 'Caducidades y retiradas' },
  { value: 'emails', label: 'Correos y recordatorios' },
  { value: 'account', label: 'Carpetas y cambios de interlocutor' },
];

const ACTOR_PARTY_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'Todos (Brain Up y Cliente)' },
  { value: 'brainup', label: 'Brain Up Grup' },
  { value: 'client', label: 'Cliente' },
  { value: 'system', label: 'Sistema automático' },
];

const EXPIRY_CHANGE_OPTIONS: SelectOption[] = [
  { value: '24h', label: '24 horas' },
  { value: '7d', label: '7 días' },
  { value: '1m', label: '1 mes' },
  { value: 'indefinite', label: 'Indefinido' },
];

export function PmWorkspace({ pmName, onPreviewEmployeeView }: PmWorkspaceProps) {
  const [topView, setTopView] = useState<'clients' | 'queue'>('clients');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [clientTab, setClientTab] = useState<'archivos' | 'movimientos' | 'ficha'>('archivos');

  // Datos globales
  const [diagnostics, setDiagnostics] = useState<ClientAreaDiagnostics | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioCompany[]>([]);
  const [globalQueue, setGlobalQueue] = useState<EnrichedQueueItem[]>([]);
  const [loadingGlobal, setLoadingGlobal] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [queueCompanyFilter, setQueueCompanyFilter] = useState<string>('all');

  // Datos del cliente abierto
  const [detailCompany, setDetailCompany] = useState<ClientAreaCompany | null>(null);
  const [detailAccount, setDetailAccount] = useState<PublicClientAccount | null>(null);
  const [detailFolders, setDetailFolders] = useState<ClientFolder[]>([]);
  const [detailQueue, setDetailQueue] = useState<ClientQueueUpload[]>([]);
  const [detailVersions, setDetailVersions] = useState<ClientPublicationVersion[]>([]);
  const [detailMovements, setDetailMovements] = useState<ClientFileMovement[]>([]);
  const [detailEmailLogs, setDetailEmailLogs] = useState<ClientEmailLog[]>([]);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);

  // Interacción en pestaña Archivos
  const [selectedQueueIds, setSelectedQueueIds] = useState<Set<string>>(new Set());
  const [rightSubView, setRightSubView] = useState<'folders' | 'published'>('published');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState<string>('');
  const [newFolderParentId, setNewFolderParentId] = useState<string>('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renamingFolderValue, setRenamingFolderValue] = useState<string>('');
  const [isDraggingDirect, setIsDraggingDirect] = useState<boolean>(false);
  const [isUploadingDirect, setIsUploadingDirect] = useState<boolean>(false);
  const directFileRef = useRef<HTMLInputElement>(null);

  // Modales
  const [publishModalData, setPublishModalData] = useState<{
    company: ClientAreaCompany;
    account: PublicClientAccount | null;
    folders: ClientFolder[];
    items: ClientQueueUpload[];
  } | null>(null);

  const [republishTarget, setRepublishTarget] = useState<ClientPublicationVersion | null>(null);
  const [republishDesc, setRepublishDesc] = useState<string>('');
  const [republishExpiry, setRepublishExpiry] = useState<ExpiryPreset>('7d');

  const [previewTarget, setPreviewTarget] = useState<{
    title: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    contentUrl: string;
    folderPath?: string;
  } | null>(null);

  // Filtros Movimientos
  const [periodFilter, setPeriodFilter] = useState<string>('all');
  const [movementFilter, setMovementFilter] = useState<string>('all');
  const [partyFilter, setPartyFilter] = useState<string>('all');

  // Formulario Ficha
  const [fichaForm, setFichaForm] = useState({
    client_code: '',
    legal_name: '',
    cif: '',
    fiscal_address: '',
    postal_code: '',
    city: '',
    province: '',
    billing_email: '',
    notifications_email: '',
    internal_inbox_email: '',
    account_manager: '',
    internal_notes: '',
  });
  const [interlocutorForm, setInterlocutorForm] = useState({
    full_name: '',
    email: '',
    job_title: '',
    phone: '',
  });
  const [savingFicha, setSavingFicha] = useState<boolean>(false);
  const [lastInviteUrl, setLastInviteUrl] = useState<string | null>(null);

  const loadGlobalOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/client-area/pm/overview', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setDiagnostics(data.diagnostics || null);
        setPortfolio(data.portfolio || []);
        setGlobalQueue(data.queue || []);
      }
    } catch {
      notify('Error cargando la cartera de clientes.', { type: 'error' });
    } finally {
      setLoadingGlobal(false);
    }
  }, []);

  const loadCompanyDetail = useCallback(async (companyId: string) => {
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/client-area/pm/overview?companyId=${encodeURIComponent(companyId)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        const comp = data.company as ClientAreaCompany;
        const acc = (data.account as PublicClientAccount | null) || null;
        setDiagnostics(data.diagnostics || null);
        setDetailCompany(comp);
        setDetailAccount(acc);
        setDetailFolders(data.folders || []);
        setDetailQueue(data.queueUploads || []);
        setDetailVersions(data.versions || []);
        setDetailMovements(data.movements || []);
        setDetailEmailLogs(data.emailLogs || []);
        setSelectedQueueIds(new Set());
        setFichaForm({
          client_code: comp.client_code || '',
          legal_name: comp.legal_name || comp.name || '',
          cif: comp.cif || '',
          fiscal_address: comp.fiscal_address || '',
          postal_code: comp.postal_code || '',
          city: comp.city || '',
          province: comp.province || '',
          billing_email: comp.billing_email || '',
          notifications_email: comp.notifications_email || '',
          internal_inbox_email: comp.internal_inbox_email || '',
          account_manager: comp.account_manager || '',
          internal_notes: comp.internal_notes || '',
        });
        setInterlocutorForm({
          full_name: acc?.full_name || comp.contact_name || '',
          email: acc?.email || comp.contact_email || '',
          job_title: acc?.job_title || '',
          phone: acc?.phone || '',
        });
      }
    } catch {
      notify('Error cargando los datos del cliente.', { type: 'error' });
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    loadGlobalOverview();
  }, [loadGlobalOverview]);

  useEffect(() => {
    if (selectedCompanyId) {
      setLastInviteUrl(null);
      loadCompanyDetail(selectedCompanyId);
    }
  }, [selectedCompanyId, loadCompanyDetail]);

  const filteredPortfolio = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = !q
      ? [...portfolio]
      : portfolio.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.client_code.toLowerCase().includes(q) ||
            (c.accountEmail || '').toLowerCase().includes(q)
        );

    // Prioridad dinámica: clientes con archivos en cola o pendientes de descarga primero;
    // al resolverse ambos a 0, vuelven automáticamente a su posición alfabética A-Z.
    return list.sort((a, b) => {
      const aHasWork = a.queueCount > 0 || a.pendingDownloadCount > 0 ? 1 : 0;
      const bHasWork = b.queueCount > 0 || b.pendingDownloadCount > 0 ? 1 : 0;
      if (aHasWork !== bHasWork) return bHasWork - aHasWork;

      if (aHasWork && bHasWork) {
        if (b.queueCount !== a.queueCount) return b.queueCount - a.queueCount;
        if (b.pendingDownloadCount !== a.pendingDownloadCount) {
          return b.pendingDownloadCount - a.pendingDownloadCount;
        }
      }

      return a.name.localeCompare(b.name, 'es');
    });
  }, [portfolio, searchQuery]);

  const filteredGlobalQueue = useMemo(() => {
    if (queueCompanyFilter === 'all') return globalQueue;
    return globalQueue.filter((q) => q.company_id === queueCompanyFilter);
  }, [globalQueue, queueCompanyFilter]);

  const queueFilterOptions: SelectOption[] = useMemo(() => {
    const opts: SelectOption[] = [{ value: 'all', label: `Todos los clientes (${globalQueue.length})` }];
    const counts = new Map<string, number>();
    globalQueue.forEach((q) => counts.set(q.company_id, (counts.get(q.company_id) || 0) + 1));
    portfolio.forEach((c) => {
      const cnt = counts.get(c.id) || 0;
      if (cnt > 0) {
        opts.push({ value: c.id, label: `${c.client_code} · ${c.name} (${cnt})` });
      }
    });
    return opts;
  }, [portfolio, globalQueue]);

  // Subida directa PM a la cola del cliente abierto
  const handleDirectPmUpload = async (files: FileList | File[]) => {
    if (!detailCompany) return;
    const arr = Array.from(files);
    if (arr.length === 0) return;

    setIsUploadingDirect(true);
    let okCount = 0;
    for (const file of arr) {
      try {
        await uploadFileResumableV3({
          file,
          companyId: detailCompany.id,
          targetScope: 'pm_direct',
        });
        okCount++;
      } catch (err: unknown) {
        notify(err instanceof Error ? err.message : `Error subiendo ${file.name}`, { type: 'error' });
      }
    }
    setIsUploadingDirect(false);
    if (okCount > 0) {
      notify(`${okCount} archivo${okCount === 1 ? '' : 's'} añadido${okCount === 1 ? '' : 's'} a la cola de ${detailCompany.name}.`, {
        type: 'success',
      });
      await Promise.all([loadCompanyDetail(detailCompany.id), loadGlobalOverview()]);
    }
  };

  const handleDiscardQueueItem = async (queueId: string) => {
    try {
      const res = await fetch(`/api/client-area/pm/overview?queueUploadId=${encodeURIComponent(queueId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        notify('No se pudo descartar el archivo.', { type: 'error' });
        return;
      }
      notify('Archivo descartado de la cola privada.', { type: 'info' });
      if (detailCompany) await loadCompanyDetail(detailCompany.id);
      await loadGlobalOverview();
    } catch {
      notify('Error descartando el archivo.', { type: 'error' });
    }
  };

  // Abrir modal de publicación (desde vista global de Cola o desde vista de Cliente)
  const openPublishForItems = async (companyId: string, items: ClientQueueUpload[]) => {
    if (items.length === 0) return;
    if (detailCompany && detailCompany.id === companyId) {
      setPublishModalData({
        company: detailCompany,
        account: detailAccount,
        folders: detailFolders,
        items,
      });
      return;
    }

    const res = await fetch(`/api/client-area/pm/overview?companyId=${encodeURIComponent(companyId)}`, {
      cache: 'no-store',
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      setPublishModalData({
        company: data.company,
        account: data.account,
        folders: data.folders || [],
        items,
      });
    }
  };

  // Gestión de carpetas compartidas
  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailCompany || !newFolderName.trim()) return;
    try {
      const res = await fetch('/api/client-area/pm/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId: detailCompany.id,
          parentId: newFolderParentId || null,
          name: newFolderName.trim(),
          folderKind: newFolderParentId ? 'custom' : 'project',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notify(data.error || 'Error creando carpeta.', { type: 'error' });
        return;
      }
      setNewFolderName('');
      setDetailFolders(data.folders || []);
      notify('Carpeta creada correctamente.', { type: 'success' });
    } catch {
      notify('Error creando carpeta.', { type: 'error' });
    }
  };

  const handleRenameFolder = async (folderId: string) => {
    if (!detailCompany || !renamingFolderValue.trim()) return;
    try {
      const res = await fetch('/api/client-area/pm/folders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId: detailCompany.id,
          folderId,
          name: renamingFolderValue.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setDetailFolders(data.folders || []);
        setRenamingFolderId(null);
        notify('Carpeta renombrada.', { type: 'success' });
      }
    } catch {
      notify('Error renombrando carpeta.', { type: 'error' });
    }
  };

  // Control de publicaciones (Retirar, Cambiar caducidad, Reenviar aviso, Republicar)
  const handlePublicationAction = async (
    versionId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    try {
      const res = await fetch(`/api/client-area/pm/publications/${encodeURIComponent(versionId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notify(data.error || 'No se pudo aplicar la acción.', { type: 'error' });
        return;
      }
      notify(successMsg, { type: 'success' });
      if (detailCompany) await loadCompanyDetail(detailCompany.id);
      await loadGlobalOverview();
    } catch {
      notify('Error de conexión al actualizar la publicación.', { type: 'error' });
    }
  };

  // Guardar Ficha o invitar/cambiar interlocutor
  const handleSaveFicha = async (includeInterlocutor: boolean, sendInvite = false) => {
    if (!detailCompany) return;
    setSavingFicha(true);
    try {
      const body: Record<string, unknown> = {
        companyPatch: fichaForm,
      };
      if (includeInterlocutor) {
        body.interlocutor = {
          ...interlocutorForm,
          sendInvite,
        };
      }
      const res = await fetch(`/api/client-area/pm/company/${encodeURIComponent(detailCompany.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notify(data.error || 'Error guardando la ficha.', { type: 'error' });
        return;
      }
      if (data.inviteUrl) {
        setLastInviteUrl(data.inviteUrl);
      }
      notify(
        sendInvite
          ? 'Interlocutor guardado e invitación generada y enviada.'
          : 'Ficha de empresa actualizada correctamente.',
        { type: 'success' }
      );
      await Promise.all([loadCompanyDetail(detailCompany.id), loadGlobalOverview()]);
    } catch {
      notify('Error de conexión guardando la ficha.', { type: 'error' });
    } finally {
      setSavingFicha(false);
    }
  };

  const handleAccountToggleStatus = async (action: 'suspend' | 'reactivate') => {
    if (!detailCompany) return;
    setSavingFicha(true);
    try {
      const res = await fetch(`/api/client-area/pm/company/${encodeURIComponent(detailCompany.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountAction: action }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        notify(
          action === 'suspend'
            ? 'Acceso del interlocutor suspendido y sesión revocada al instante.'
            : 'Acceso del interlocutor reactivado.',
          { type: 'info' }
        );
        await Promise.all([loadCompanyDetail(detailCompany.id), loadGlobalOverview()]);
      }
    } finally {
      setSavingFicha(false);
    }
  };

  // Movimientos filtrados
  const filteredMovements = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return detailMovements.filter((m) => {
      const ts = Date.parse(m.created_at);
      if (periodFilter === 'today' && ts < startOfToday) return false;
      if (periodFilter === '7d' && ts < now.getTime() - 7 * 86400 * 1000) return false;
      if (periodFilter === '30d' && ts < now.getTime() - 30 * 86400 * 1000) return false;
      if (periodFilter === 'month' && ts < startOfMonth) return false;

      if (partyFilter !== 'all' && m.party !== partyFilter) return false;

      if (movementFilter === 'uploads' && !['queue_upload', 'pm_direct_upload', 'client_upload'].includes(m.event_type)) {
        return false;
      }
      if (movementFilter === 'published' && !['published', 'republished'].includes(m.event_type)) {
        return false;
      }
      if (
        movementFilter === 'downloads' &&
        !['download_requested', 'download_started', 'download_completed', 'download_failed'].includes(m.event_type)
      ) {
        return false;
      }
      if (movementFilter === 'lifecycle' && !['expiry_changed', 'expired', 'withdrawn', 'deleted'].includes(m.event_type)) {
        return false;
      }
      if (movementFilter === 'emails' && !['email_sent', 'email_failed'].includes(m.event_type)) {
        return false;
      }
      if (movementFilter === 'account' && !['folder_created', 'folder_renamed', 'account_changed'].includes(m.event_type)) {
        return false;
      }
      return true;
    });
  }, [detailMovements, periodFilter, movementFilter, partyFilter]);

  const folderParentOptions: SelectOption[] = useMemo(() => {
    const opts: SelectOption[] = [{ value: '', label: 'Raíz de empresa (Nuevo proyecto)' }];
    detailFolders
      .filter((f) => f.folder_kind !== 'client_material')
      .forEach((f) => opts.push({ value: f.id, label: `Dentro de: ${f.name}` }));
    return opts;
  }, [detailFolders]);

  const visibleVersionsInRightPanel = useMemo(() => {
    if (rightSubView === 'folders' && selectedFolderId) {
      return detailVersions.filter((v) => v.folder_id === selectedFolderId);
    }
    return detailVersions;
  }, [detailVersions, rightSubView, selectedFolderId]);

  const periodLabel = PERIOD_OPTIONS.find((p) => p.value === periodFilter)?.label || 'Todo el historial';

  // =========================================================================
  // VISTA CLIENTE ABIERTO (Cabecera fija + 3 pestañas: Archivos / Movimientos / Ficha)
  // =========================================================================
  if (selectedCompanyId && detailCompany) {
    const selectedQueueItems = detailQueue.filter((q) => selectedQueueIds.has(q.id));

    return (
      <div className="w-full space-y-4">
        {/* Cabecera fija del cliente seleccionado */}
        <div className="bg-white border border-[#D8CFF0] rounded-2xl px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedCompanyId(null);
                setClientTab('archivos');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-[#F8F6FC] text-[#191654] border border-[#D8CFF0] hover:bg-[#EAE4F7] transition-colors shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Cambiar cliente
            </button>

            <CompanyLogo
              companyId={detailCompany.id}
              name={detailCompany.name}
              logoUrl={detailCompany.logo_url}
              size="md"
              interactive
              welcomeTrigger
            />

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#191654] text-white tabular-nums">
                  {detailCompany.client_code}
                </span>
                <h2 className="text-base font-extrabold text-[#191654] truncate">
                  {detailCompany.name}
                </h2>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {detailAccount
                  ? `Interlocutor: ${detailAccount.full_name} (${detailAccount.email}) · ${
                      detailAccount.status === 'active'
                        ? 'Activo'
                        : detailAccount.status === 'invited'
                        ? 'Invitado pendiente'
                        : 'Suspendido'
                    }`
                  : 'Sin interlocutor invitado todavía (configúralo en Ficha)'}
              </p>
            </div>
          </div>

          {/* 3 Pestañas exactas V3 */}
          <div className="flex items-center gap-1 bg-[#F8F6FC] p-1 rounded-xl border border-[#D8CFF0]">
            {(
              [
                { id: 'archivos', label: 'Archivos', icon: Folder, badge: detailQueue.length || undefined },
                { id: 'movimientos', label: 'Movimientos', icon: History },
                { id: 'ficha', label: 'Ficha', icon: UserCheck },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = clientTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setClientTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-[#191654] to-[#8E0E75] text-white shadow-sm'
                      : 'text-[#191654] hover:bg-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                  {'badge' in t && t.badge ? (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold tabular-nums ${
                        active ? 'bg-white/25 text-white' : 'bg-[#8E0E75] text-white'
                      }`}
                    >
                      {t.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {loadingDetail ? (
          <div className="bg-white border border-[#D8CFF0] rounded-2xl p-10 text-center text-xs font-bold text-slate-500">
            Cargando espacio de {detailCompany.name}...
          </div>
        ) : (
          <>
            {/* PESTAÑA 1: ARCHIVOS (2 columnas compactas DM-15) */}
            {clientTab === 'archivos' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Columna Izquierda: Pendientes en la cola */}
                <div className="lg:col-span-5 bg-white border border-[#D8CFF0] rounded-2xl p-4 shadow-sm flex flex-col max-h-[calc(100vh-220px)]">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EAE4F7]">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#191654] flex items-center gap-1.5">
                        <Inbox className="h-4 w-4 text-[#8E0E75]" />
                        Pendientes en la cola ({detailQueue.length})
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Solo visibles para Brain Up hasta que los publiques.
                      </p>
                    </div>
                    {selectedQueueItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openPublishForItems(detailCompany.id, selectedQueueItems)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C]"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Publicar ({selectedQueueItems.length})
                      </button>
                    )}
                  </div>

                  {/* Mini-zona de carga directa PM */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingDirect(true);
                    }}
                    onDragLeave={() => setIsDraggingDirect(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingDirect(false);
                      if (e.dataTransfer.files?.length) handleDirectPmUpload(e.dataTransfer.files);
                    }}
                    className={`mt-3 p-3 rounded-xl border-2 border-dashed flex items-center justify-between gap-2 transition-colors ${
                      isDraggingDirect
                        ? 'border-[#8E0E75] bg-[#F4EFFA]'
                        : 'border-[#D8CFF0] bg-[#FAF8FE]'
                    }`}
                  >
                    <div className="text-[11px] text-slate-600">
                      <span className="font-bold text-[#191654]">Carga directa PM:</span> arrastra archivos aquí
                    </div>
                    <button
                      type="button"
                      disabled={isUploadingDirect}
                      onClick={() => directFileRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white border border-[#D8CFF0] text-[#8E0E75] hover:bg-[#F8F6FC] shrink-0"
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      {isUploadingDirect ? 'Subiendo...' : 'Subir'}
                    </button>
                    <input
                      ref={directFileRef}
                      type="file"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files) handleDirectPmUpload(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </div>

                  {/* Lista de pendientes en cola */}
                  <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1">
                    {detailQueue.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">
                        No hay archivos pendientes en la cola privada de este cliente.
                      </div>
                    ) : (
                      detailQueue.map((item) => {
                        const checked = selectedQueueIds.has(item.id);
                        return (
                          <div
                            key={item.id}
                            className={`p-2.5 rounded-xl border transition-colors ${
                              checked
                                ? 'border-[#8E0E75] bg-[#F8F6FC]'
                                : 'border-[#EAE4F7] bg-white hover:border-[#D8CFF0]'
                            }`}
                          >
                            <div className="flex items-start gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const next = new Set(selectedQueueIds);
                                  if (e.target.checked) next.add(item.id);
                                  else next.delete(item.id);
                                  setSelectedQueueIds(next);
                                }}
                                className="mt-0.5 rounded border-[#D8CFF0] text-[#8E0E75] focus:ring-[#8E0E75]"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-extrabold text-[#191654] truncate" title={item.file_name}>
                                  {item.file_name}
                                </p>
                                <p className="text-[10px] text-slate-500">
                                  {formatFileSize(item.size_bytes)} · {item.uploaded_by_name} ·{' '}
                                  {formatMadridCompact(item.created_at)}
                                </p>
                                {item.internal_note && (
                                  <p className="mt-1 text-[10px] text-[#8E0E75] bg-[#F8F6FC] px-2 py-0.5 rounded">
                                    Nota interna: {item.internal_note}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="mt-2 flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewTarget({
                                    title: item.file_name,
                                    fileName: item.file_name,
                                    mimeType: item.mime_type,
                                    sizeBytes: item.size_bytes,
                                    contentUrl: `/api/client-area/download/${item.id}?source=queue&disposition=inline`,
                                    folderPath: 'Cola privada PM',
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-[#F8F6FC] text-[#191654] hover:bg-[#EAE4F7]"
                              >
                                <Eye className="h-3 w-3" />
                                Ver
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDiscardQueueItem(item.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-rose-50 text-rose-700 hover:bg-rose-100"
                              >
                                <Trash2 className="h-3 w-3" />
                                Descartar
                              </button>
                              <button
                                type="button"
                                onClick={() => openPublishForItems(detailCompany.id, [item])}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C]"
                              >
                                <Send className="h-3 w-3" />
                                Preparar publicación
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Columna Derecha: Carpetas compartidas y Archivos publicados */}
                <div className="lg:col-span-7 bg-white border border-[#D8CFF0] rounded-2xl p-4 shadow-sm flex flex-col max-h-[calc(100vh-220px)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EAE4F7]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRightSubView('published');
                          setSelectedFolderId(null);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
                          rightSubView === 'published'
                            ? 'bg-[#191654] text-white'
                            : 'bg-[#F8F6FC] text-[#191654] hover:bg-[#EAE4F7]'
                        }`}
                      >
                        Archivos publicados ({detailVersions.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRightSubView('folders')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
                          rightSubView === 'folders'
                            ? 'bg-[#191654] text-white'
                            : 'bg-[#F8F6FC] text-[#191654] hover:bg-[#EAE4F7]'
                        }`}
                      >
                        Carpetas compartidas ({detailFolders.length})
                      </button>
                    </div>
                  </div>

                  {/* Gestor compacto de carpetas cuando rightSubView === 'folders' */}
                  {rightSubView === 'folders' && (
                    <div className="mt-3 space-y-3 overflow-y-auto pr-1">
                      <form
                        onSubmit={handleCreateFolder}
                        className="p-3 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                      >
                        <div className="sm:col-span-5">
                          <AppSelect
                            value={newFolderParentId}
                            onChange={setNewFolderParentId}
                            options={folderParentOptions}
                            placeholder="Ubicación"
                            searchable={false}
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <input
                            type="text"
                            value={newFolderName}
                            onChange={(e) => setNewFolderName(e.target.value)}
                            placeholder="Nombre de carpeta o proyecto..."
                            className="w-full px-3 py-2 text-xs rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <button
                            type="submit"
                            disabled={!newFolderName.trim()}
                            className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] disabled:opacity-40"
                          >
                            <FolderPlus className="h-3.5 w-3.5" />
                            Crear
                          </button>
                        </div>
                      </form>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {detailFolders.map((f) => {
                          const countInFolder = detailVersions.filter((v) => v.folder_id === f.id).length;
                          const isSelected = selectedFolderId === f.id;
                          return (
                            <div
                              key={f.id}
                              className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                                isSelected
                                  ? 'border-[#8E0E75] bg-[#F8F6FC]'
                                  : 'border-[#EAE4F7] bg-white hover:border-[#D8CFF0]'
                              }`}
                            >
                              {renamingFolderId === f.id ? (
                                <div className="flex items-center gap-1.5 flex-1">
                                  <input
                                    type="text"
                                    value={renamingFolderValue}
                                    onChange={(e) => setRenamingFolderValue(e.target.value)}
                                    className="flex-1 px-2 py-1 text-xs rounded-lg border border-[#8E0E75]"
                                    autoFocus
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleRenameFolder(f.id)}
                                    className="px-2 py-1 rounded-lg bg-[#8E0E75] text-white text-[10px] font-bold"
                                  >
                                    Guardar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRenamingFolderId(null)}
                                    className="p-1 text-slate-400"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedFolderId(isSelected ? null : f.id)}
                                    className="flex items-center gap-2 min-w-0 text-left flex-1"
                                  >
                                    <Folder className="h-4 w-4 text-[#8E0E75] shrink-0" />
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold text-[#191654] truncate">{f.name}</p>
                                      <p className="text-[10px] text-slate-500">
                                        {countInFolder} {countInFolder === 1 ? 'archivo' : 'archivos'} ·{' '}
                                        {f.folder_kind === 'client_material' ? 'Material del cliente' : 'Compartida'}
                                      </p>
                                    </div>
                                  </button>
                                  {f.created_by_role !== 'system' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenamingFolderId(f.id);
                                        setRenamingFolderValue(f.name);
                                      }}
                                      title="Renombrar carpeta"
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-[#8E0E75] hover:bg-[#F8F6FC]"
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
                    </div>
                  )}

                  {/* Listado de publicaciones / archivos de carpeta */}
                  <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1">
                    {visibleVersionsInRightPanel.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        {selectedFolderId
                          ? 'Esta carpeta todavía no contiene archivos publicados.'
                          : 'Aún no hay archivos publicados ni material enviado por este cliente.'}
                      </div>
                    ) : (
                      visibleVersionsInRightPanel.map((ver) => {
                        const isClientUpload = ver.source_origin === 'client';
                        const expInfo = describeRemainingExpiry(ver.expires_at);
                        const isPublished = ver.status === 'published';
                        return (
                          <div
                            key={ver.id}
                            className="p-3 rounded-xl border border-[#EAE4F7] bg-[#FAF8FE] space-y-2"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-extrabold text-[#191654] truncate">
                                    {ver.file_name}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-white border border-[#D8CFF0] text-[#191654]">
                                    v{ver.version_number}
                                  </span>
                                  {isClientUpload ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200">
                                      Enviado por cliente
                                    </span>
                                  ) : ver.status === 'withdrawn' ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-600">
                                      Retirado
                                    </span>
                                  ) : ver.status === 'expired' ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200">
                                      Caducado
                                    </span>
                                  ) : ver.download_confirmed_at ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      Descargado ({ver.download_count})
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                                      Pendiente de descarga
                                    </span>
                                  )}
                                </div>

                                <p className="text-[11px] text-slate-700 mt-1">{ver.description}</p>
                                <p className="text-[10px] text-slate-500 mt-0.5">
                                  {ver.folder_path || 'Mis archivos'} · {formatFileSize(ver.size_bytes)} ·{' '}
                                  {isClientUpload ? 'Subido' : 'Publicado'} {formatMadridCompact(ver.published_at)}
                                  {!isClientUpload && (
                                    <span className="ml-1.5 font-bold text-[#8E0E75]">
                                      · {EXPIRY_PRESET_LABELS[ver.expiry_preset]} ({expInfo.label})
                                    </span>
                                  )}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewTarget({
                                      title: ver.file_name,
                                      fileName: ver.file_name,
                                      mimeType: ver.mime_type,
                                      sizeBytes: ver.size_bytes,
                                      contentUrl: `/api/client-area/download/${ver.id}?actor=pm&disposition=inline`,
                                      folderPath: ver.folder_path,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-white border border-[#D8CFF0] text-[#191654] hover:bg-[#F8F6FC]"
                                >
                                  <Eye className="h-3 w-3" />
                                  Ver
                                </button>
                                <a
                                  href={`/api/client-area/download/${ver.id}?actor=pm`}
                                  className="group/download inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-white border border-[#D8CFF0] text-[#191654] hover:bg-[#F8F6FC]"
                                >
                                  <AnimatedDownloadIcon className="h-3 w-3 text-[#8E0E75]" />
                                  Bajar
                                </a>

                                {!isClientUpload && isPublished && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handlePublicationAction(
                                          ver.id,
                                          { action: 'resend_email' },
                                          'Aviso por correo reenviado al cliente.'
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-white border border-[#D8CFF0] text-[#8E0E75] hover:bg-[#F4EFFA]"
                                    >
                                      <Mail className="h-3 w-3" />
                                      Reenviar aviso
                                    </button>
                                    <div className="w-28">
                                      <AppSelect
                                        value={ver.expiry_preset}
                                        onChange={(nextPreset) =>
                                          handlePublicationAction(
                                            ver.id,
                                            { action: 'change_expiry', expiryPreset: nextPreset },
                                            'Caducidad actualizada.'
                                          )
                                        }
                                        options={EXPIRY_CHANGE_OPTIONS}
                                        searchable={false}
                                      />
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handlePublicationAction(
                                          ver.id,
                                          { action: 'withdraw' },
                                          'Archivo retirado del Área de Clientes.'
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-rose-50 text-rose-700 hover:bg-rose-100"
                                    >
                                      Retirar
                                    </button>
                                  </>
                                )}

                                {!isClientUpload && !isPublished && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRepublishTarget(ver);
                                      setRepublishDesc(ver.description);
                                      setRepublishExpiry('7d');
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C]"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    Preparar republicación
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* PESTAÑA 2: MOVIMIENTOS (Filtros AppSelect + Tabla Europe/Madrid + Excel/PDF) */}
            {clientTab === 'movimientos' && (
              <div className="bg-white border border-[#D8CFF0] rounded-2xl p-4 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EAE4F7]">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1 min-w-[260px] max-w-3xl">
                    <AppSelect
                      value={periodFilter}
                      onChange={setPeriodFilter}
                      options={PERIOD_OPTIONS}
                      searchable={false}
                    />
                    <AppSelect
                      value={movementFilter}
                      onChange={setMovementFilter}
                      options={MOVEMENT_FILTER_OPTIONS}
                      searchable={false}
                    />
                    <AppSelect
                      value={partyFilter}
                      onChange={setPartyFilter}
                      options={ACTOR_PARTY_OPTIONS}
                      searchable={false}
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        exportMovementsToExcel({
                          company: detailCompany,
                          movements: filteredMovements,
                          periodLabel,
                        })
                      }
                      className="group/download inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-[#3BB54A] text-white hover:bg-[#2F9E3D] transition-colors"
                    >
                      <AnimatedDownloadIcon className="h-3.5 w-3.5" />
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      Excel
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportMovementsToPDF({
                          company: detailCompany,
                          movements: filteredMovements,
                          periodLabel,
                        })
                      }
                      className="group/download inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-[#191654] text-white hover:bg-[#26217A] transition-colors"
                    >
                      <AnimatedDownloadIcon className="h-3.5 w-3.5" />
                      <FileText className="h-3.5 w-3.5" />
                      PDF
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-[calc(100vh-300px)] overflow-y-auto rounded-xl border border-[#EAE4F7]">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#191654] text-white sticky top-0 z-10">
                      <tr className="text-[11px] font-extrabold uppercase tracking-wide">
                        <th className="px-3 py-2.5">Fecha (Europe/Madrid)</th>
                        <th className="px-3 py-2.5">Movimiento</th>
                        <th className="px-3 py-2.5">Realizado por</th>
                        <th className="px-3 py-2.5">Archivo</th>
                        <th className="px-3 py-2.5">Carpeta / Detalle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE4F7] text-xs">
                      {filteredMovements.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                            No hay movimientos que coincidan con los filtros seleccionados.
                          </td>
                        </tr>
                      ) : (
                        filteredMovements.map((m) => (
                          <tr key={m.id} className="hover:bg-[#F8F6FC]">
                            <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px] text-slate-600 tabular-nums">
                              {formatMadridCompact(m.created_at)}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap font-bold text-[#8E0E75]">
                              {MOVEMENT_EVENT_LABELS[m.event_type] || m.event_type}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span className="font-bold text-[#191654]">{m.actor_name}</span>
                              <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#F8F6FC] text-slate-600 border border-[#EAE4F7]">
                                {m.party === 'client' ? 'Cliente' : m.party === 'system' ? 'Sistema' : 'Brain Up'}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-semibold text-[#191654] max-w-[200px] truncate">
                              {m.file_name || '—'}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {m.folder_path ? <span className="font-semibold text-[#191654]">{m.folder_path} · </span> : null}
                              {typeof m.details?.summary === 'string' ? m.details.summary : '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* PESTAÑA 3: FICHA (2 tarjetas paralelas DM-15) */}
            {clientTab === 'ficha' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                {/* Tarjeta 1: Empresa e Interlocutor */}
                <div className="bg-white border border-[#D8CFF0] rounded-2xl p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between pb-2.5 border-b border-[#EAE4F7]">
                    <h3 className="text-sm font-extrabold text-[#191654] flex items-center gap-1.5">
                      <Building2 className="h-4 w-4 text-[#8E0E75]" />
                      Empresa e interlocutor único
                    </h3>
                    {detailAccount && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          detailAccount.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : detailAccount.status === 'invited'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {detailAccount.status === 'active'
                          ? 'Acceso activo'
                          : detailAccount.status === 'invited'
                          ? 'Invitación pendiente'
                          : 'Suspendido'}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-4">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">Código cliente</label>
                      <input
                        type="text"
                        value={fichaForm.client_code}
                        onChange={(e) => setFichaForm({ ...fichaForm, client_code: e.target.value })}
                        className="mt-0.5 w-full px-2.5 py-1.5 text-xs font-bold rounded-xl border border-[#D8CFF0] text-[#191654]"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">Razón social</label>
                      <input
                        type="text"
                        value={fichaForm.legal_name}
                        onChange={(e) => setFichaForm({ ...fichaForm, legal_name: e.target.value })}
                        className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">NIF / CIF</label>
                      <input
                        type="text"
                        value={fichaForm.cif}
                        onChange={(e) => setFichaForm({ ...fichaForm, cif: e.target.value })}
                        className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">Dirección fiscal</label>
                      <input
                        type="text"
                        value={fichaForm.fiscal_address}
                        onChange={(e) => setFichaForm({ ...fichaForm, fiscal_address: e.target.value })}
                        className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">CP</label>
                      <input
                        type="text"
                        value={fichaForm.postal_code}
                        onChange={(e) => setFichaForm({ ...fichaForm, postal_code: e.target.value })}
                        className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">Ciudad / Prov.</label>
                      <input
                        type="text"
                        value={fichaForm.city}
                        onChange={(e) => setFichaForm({ ...fichaForm, city: e.target.value })}
                        className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                      />
                    </div>
                  </div>

                  {/* Bloque Interlocutor */}
                  <div className="pt-2.5 border-t border-[#EAE4F7] space-y-2.5">
                    <p className="text-[11px] font-extrabold text-[#8E0E75] uppercase">
                      Interlocutor con acceso al portal (/clientes)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase">Nombre completo</label>
                        <input
                          type="text"
                          value={interlocutorForm.full_name}
                          onChange={(e) => setInterlocutorForm({ ...interlocutorForm, full_name: e.target.value })}
                          placeholder="Ej. Laura Domènech"
                          className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase">Correo de acceso (login)</label>
                        <input
                          type="email"
                          value={interlocutorForm.email}
                          onChange={(e) => setInterlocutorForm({ ...interlocutorForm, email: e.target.value })}
                          placeholder="cliente@empresa.com"
                          className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase">Cargo</label>
                        <input
                          type="text"
                          value={interlocutorForm.job_title}
                          onChange={(e) => setInterlocutorForm({ ...interlocutorForm, job_title: e.target.value })}
                          placeholder="Dirección / Marketing"
                          className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase">Teléfono</label>
                        <input
                          type="text"
                          value={interlocutorForm.phone}
                          onChange={(e) => setInterlocutorForm({ ...interlocutorForm, phone: e.target.value })}
                          placeholder="+34 600 000 000"
                          className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                        />
                      </div>
                    </div>

                    <p className="text-[10px] text-slate-500">
                      Si cambias el correo de acceso, la sesión del interlocutor anterior se revoca al instante.
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={savingFicha}
                        onClick={() => handleSaveFicha(true, true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] disabled:opacity-40"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Guardar y enviar invitación
                      </button>

                      {detailAccount && detailAccount.status !== 'suspended' && (
                        <button
                          type="button"
                          disabled={savingFicha}
                          onClick={() => handleAccountToggleStatus('suspend')}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                        >
                          <UserX className="h-3.5 w-3.5" />
                          Suspender acceso
                        </button>
                      )}
                      {detailAccount && detailAccount.status === 'suspended' && (
                        <button
                          type="button"
                          disabled={savingFicha}
                          onClick={() => handleAccountToggleStatus('reactivate')}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Reactivar acceso
                        </button>
                      )}
                    </div>

                    {lastInviteUrl && (
                      <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
                        <p className="text-[11px] font-extrabold text-emerald-900">
                          Enlace de activación listo (también enviado por correo):
                        </p>
                        <div className="flex items-center gap-2">
                          <code className="text-[10px] text-emerald-800 break-all flex-1 bg-white px-2 py-1 rounded border border-emerald-200">
                            {lastInviteUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(lastInviteUrl);
                              notify('Enlace de invitación copiado.', { type: 'success' });
                            }}
                            className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shrink-0"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Tarjeta 2: Avisos por correo + Notas privadas + Auditoría correos */}
                <div className="bg-white border border-[#D8CFF0] rounded-2xl p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between pb-2.5 border-b border-[#EAE4F7]">
                    <h3 className="text-sm font-extrabold text-[#191654] flex items-center gap-1.5">
                      <Mail className="h-4 w-4 text-[#8E0E75]" />
                      Avisos por correo y gestión interna
                    </h3>
                    <button
                      type="button"
                      disabled={savingFicha}
                      onClick={() => handleSaveFicha(false, false)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-[#191654] text-white hover:bg-[#26217A]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Guardar ficha
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase">
                        Correo de avisos de archivos (cliente)
                      </label>
                      <input
                        type="email"
                        value={fichaForm.notifications_email}
                        onChange={(e) => setFichaForm({ ...fichaForm, notifications_email: e.target.value })}
                        placeholder="Independiente del login si se desea"
                        className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase">
                        Correo de facturación
                      </label>
                      <input
                        type="email"
                        value={fichaForm.billing_email}
                        onChange={(e) => setFichaForm({ ...fichaForm, billing_email: e.target.value })}
                        placeholder="facturacion@empresa.com"
                        className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase">
                        Buzón interno Brain Up (recibe descargas)
                      </label>
                      <input
                        type="email"
                        value={fichaForm.internal_inbox_email}
                        onChange={(e) => setFichaForm({ ...fichaForm, internal_inbox_email: e.target.value })}
                        placeholder="pm@brainupgrup.com"
                        className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase">
                        Project Manager asignada
                      </label>
                      <input
                        type="text"
                        value={fichaForm.account_manager}
                        onChange={(e) => setFichaForm({ ...fichaForm, account_manager: e.target.value })}
                        placeholder="Nombre de la PM"
                        className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase">
                      Notas internas privadas (nunca visibles para el cliente)
                    </label>
                    <textarea
                      rows={2}
                      value={fichaForm.internal_notes}
                      onChange={(e) => setFichaForm({ ...fichaForm, internal_notes: e.target.value })}
                      placeholder="Preferencias de entrega, horarios de contacto, notas de cuenta..."
                      className="mt-0.5 w-full px-2.5 py-1.5 text-xs rounded-xl border border-[#D8CFF0] text-[#191654] resize-none"
                    />
                  </div>

                  {/* Registro reciente de envíos de correo */}
                  <div className="pt-2 border-t border-[#EAE4F7]">
                    <p className="text-[10px] font-extrabold uppercase text-slate-500 mb-1.5">
                      Últimos correos enviados ({detailEmailLogs.length})
                    </p>
                    <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                      {detailEmailLogs.length === 0 ? (
                        <p className="text-[11px] text-slate-400">Sin correos registrados todavía.</p>
                      ) : (
                        detailEmailLogs.slice(0, 8).map((log) => (
                          <div
                            key={log.id}
                            className="px-2.5 py-1.5 rounded-lg bg-[#F8F6FC] border border-[#EAE4F7] flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-[#191654] truncate">{log.subject}</p>
                              <p className="text-[10px] text-slate-500 truncate">
                                Para: {log.recipient_email} · {formatMadridCompact(log.created_at)}
                              </p>
                            </div>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold shrink-0 ${
                                log.status === 'sent'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {log.status === 'sent' ? 'Enviado' : 'Error'}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* Modal Publicar */}
        {publishModalData && (
          <PublishModal
            company={publishModalData.company}
            account={publishModalData.account}
            folders={publishModalData.folders}
            queueItems={publishModalData.items}
            pmName={pmName}
            defaultFolderId={selectedFolderId || undefined}
            onClose={() => setPublishModalData(null)}
            onPublished={async () => {
              setPublishModalData(null);
              if (detailCompany) await loadCompanyDetail(detailCompany.id);
              await loadGlobalOverview();
            }}
          />
        )}

        {/* Modal Compacto Republicación */}
        {republishTarget && (
          <div className="fixed inset-0 z-50 bg-[#191654]/45 backdrop-blur-[2px] flex items-center justify-center p-3">
            <div className="w-full max-w-lg bg-white rounded-2xl border border-[#D8CFF0] shadow-xl overflow-hidden">
              <div className="bg-gradient-to-r from-[#191654] to-[#8E0E75] px-4 py-3 flex items-center justify-between text-white">
                <h3 className="text-sm font-extrabold">Preparar republicación · {republishTarget.file_name}</h3>
                <button type="button" onClick={() => setRepublishTarget(null)} className="text-white/80 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-4 space-y-3">
                <div>
                  <label className="text-[11px] font-bold text-[#191654] block mb-1">Nueva caducidad</label>
                  <AppSelect
                    value={republishExpiry}
                    onChange={(v) => setRepublishExpiry(v as ExpiryPreset)}
                    options={EXPIRY_CHANGE_OPTIONS}
                    searchable={false}
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] font-bold mb-1">
                    <span className="text-[#191654]">Descripción literal (1-300)</span>
                    <span className="text-[#8E0E75]">{republishDesc.length}/300</span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={300}
                    value={republishDesc}
                    onChange={(e) => setRepublishDesc(e.target.value.slice(0, 300))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#D8CFF0] text-[#191654]"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRepublishTarget(null)}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold border border-[#D8CFF0] text-[#191654]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={republishDesc.trim().length < 1}
                    onClick={async () => {
                      await handlePublicationAction(
                        republishTarget.id,
                        { action: 'republish', description: republishDesc.trim(), expiryPreset: republishExpiry },
                        'Archivo republicado y aviso enviado al cliente.'
                      );
                      setRepublishTarget(null);
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] disabled:opacity-40"
                  >
                    Republicar ahora
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Modal Visor de archivo */}
        {previewTarget && (
          <FilePreviewModal
            isOpen={true}
            onClose={() => setPreviewTarget(null)}
            title={previewTarget.title}
            fileName={previewTarget.fileName}
            mimeType={previewTarget.mimeType}
            sizeBytes={previewTarget.sizeBytes}
            contentUrl={previewTarget.contentUrl}
            folderPath={previewTarget.folderPath}
          />
        )}
      </div>
    );
  }

  // =========================================================================
  // VISTA PRINCIPAL PM: 2 VISTAS ("Clientes" y "Cola de archivos")
  // =========================================================================
  return (
    <div className="w-full space-y-4">
      {/* Barra superior compacta de 2 vistas + estado Google Drive 5 TB */}
      <div className="bg-white border border-[#D8CFF0] rounded-2xl px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-[#F8F6FC] p-1 rounded-xl border border-[#D8CFF0]">
          <button
            type="button"
            onClick={() => setTopView('clients')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
              topView === 'clients'
                ? 'bg-gradient-to-r from-[#191654] to-[#8E0E75] text-white shadow-sm'
                : 'text-[#191654] hover:bg-white'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Clientes ({portfolio.length})
          </button>
          <button
            type="button"
            onClick={() => setTopView('queue')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
              topView === 'queue'
                ? 'bg-gradient-to-r from-[#191654] to-[#8E0E75] text-white shadow-sm'
                : 'text-[#191654] hover:bg-white'
            }`}
          >
            <Inbox className="h-3.5 w-3.5" />
            Cola de archivos
            {globalQueue.length > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold tabular-nums ${
                  topView === 'queue' ? 'bg-white/25 text-white' : 'bg-[#8E0E75] text-white'
                }`}
              >
                {globalQueue.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
              diagnostics?.storageMode === 'google_drive'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-[#F8F6FC] text-[#191654] border-[#D8CFF0]'
            }`}
          >
            <HardDrive className="h-3.5 w-3.5 text-[#8E0E75]" />
            {diagnostics?.storageMode === 'google_drive' ? 'Google Drive 5 TB Activo' : 'Almacenamiento Local (Pendiente Drive JSON)'}
          </span>
          <Link
            href="/clientes/login"
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white border border-[#D8CFF0] text-[#191654] hover:bg-[#F8F6FC]"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#8E0E75]" />
            Portal Cliente
          </Link>
          {onPreviewEmployeeView && (
            <button
              type="button"
              onClick={onPreviewEmployeeView}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white border border-[#D8CFF0] text-[#191654] hover:bg-[#F8F6FC]"
            >
              <Eye className="h-3.5 w-3.5 text-[#8E0E75]" />
              Ver como empleado
            </button>
          )}
          <button
            type="button"
            onClick={loadGlobalOverview}
            title="Actualizar datos"
            className="p-1.5 rounded-xl bg-white border border-[#D8CFF0] text-[#191654] hover:bg-[#F8F6FC]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* VISTA 1: CARTERA DE CLIENTES */}
      {topView === 'clients' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar cliente por nombre, código BU-xxx o correo..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
              />
            </div>

            {globalQueue.length > 0 && (
              <button
                type="button"
                onClick={() => setTopView('queue')}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-[#F4EFFA] text-[#8E0E75] border border-[#D8CFF0] hover:bg-[#EAE4F7]"
              >
                <Clock className="h-3.5 w-3.5" />
                {globalQueue.length} {globalQueue.length === 1 ? 'archivo espera' : 'archivos esperan'} tu publicación
              </button>
            )}
          </div>

          {loadingGlobal ? (
            <div className="bg-white border border-[#D8CFF0] rounded-2xl p-10 text-center text-xs font-bold text-slate-500">
              Cargando cartera de empresas...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
              {filteredPortfolio.map((c) => {
                const hasAttention = c.queueCount > 0 || c.pendingDownloadCount > 0;
                return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCompanyId(c.id)}
                  className={`text-left border rounded-2xl p-3.5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3 group ${
                    hasAttention
                      ? 'bg-gradient-to-br from-[#FAF5FF] to-[#F3E8FC] border-[#8E0E75]/60 hover:border-[#8E0E75]'
                      : 'bg-white border-[#D8CFF0] hover:border-[#8E0E75]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CompanyLogo
                        companyId={c.id}
                        name={c.name}
                        logoUrl={c.logo_url}
                        size="sm"
                        interactive
                      />
                      <div className="min-w-0">
                        <span className="text-[10px] font-extrabold text-[#8E0E75] tabular-nums">
                          {c.client_code}
                        </span>
                        <p className="text-xs font-extrabold text-[#191654] truncate group-hover:text-[#8E0E75] transition-colors">
                          {c.name}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[10px] tabular-nums">
                    <div
                      className={`px-2 py-1 rounded-lg border ${
                        c.queueCount > 0
                          ? 'bg-[#F4EFFA] border-[#8E0E75]/30 text-[#8E0E75] font-extrabold'
                          : 'bg-[#F8F6FC] border-[#EAE4F7] text-slate-500 font-semibold'
                      }`}
                    >
                      Cola: {c.queueCount}
                    </div>
                    <div
                      className={`px-2 py-1 rounded-lg border ${
                        c.pendingDownloadCount > 0
                          ? 'bg-amber-50 border-amber-200 text-amber-800 font-extrabold'
                          : 'bg-[#F8F6FC] border-[#EAE4F7] text-slate-500 font-semibold'
                      }`}
                    >
                      Pend.: {c.pendingDownloadCount}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[10px] pt-1.5 border-t border-[#F1ECFA]">
                    <span className="text-slate-500 truncate">
                      {c.accountEmail ? c.accountEmail : 'Sin interlocutor'}
                    </span>
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        c.accountStatus === 'active'
                          ? 'bg-emerald-500'
                          : c.accountStatus === 'invited'
                          ? 'bg-amber-400'
                          : 'bg-slate-300'
                      }`}
                    />
                  </div>
                </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VISTA 2: COLA GLOBAL DE ARCHIVOS */}
      {topView === 'queue' && (
        <div className="bg-white border border-[#D8CFF0] rounded-2xl p-4 shadow-sm space-y-3">
          {/* Aviso superior literal V3 */}
          <div className="p-3 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="h-4 w-4 text-[#8E0E75] shrink-0" />
              <p className="text-xs font-extrabold text-[#191654]">
                {globalQueue.length}{' '}
                {globalQueue.length === 1
                  ? 'archivo espera tu publicación. El cliente aún no lo ve.'
                  : 'archivos esperan tu publicación. Los clientes aún no los ven.'}
              </p>
            </div>
            <div className="w-64">
              <AppSelect
                value={queueCompanyFilter}
                onChange={setQueueCompanyFilter}
                options={queueFilterOptions}
                searchable
              />
            </div>
          </div>

          {filteredGlobalQueue.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No hay archivos pendientes en la cola privada.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[calc(100vh-280px)] overflow-y-auto rounded-xl border border-[#EAE4F7]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#191654] text-white sticky top-0">
                  <tr className="text-[11px] font-extrabold uppercase">
                    <th className="px-3 py-2.5">Cliente</th>
                    <th className="px-3 py-2.5">Archivo</th>
                    <th className="px-3 py-2.5">Subido por</th>
                    <th className="px-3 py-2.5">Tamaño</th>
                    <th className="px-3 py-2.5">Recibido</th>
                    <th className="px-3 py-2.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE4F7]">
                  {filteredGlobalQueue.map((q) => (
                    <tr key={q.id} className="hover:bg-[#F8F6FC]">
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedCompanyId(q.company_id)}
                          className="font-extrabold text-[#191654] hover:text-[#8E0E75] text-left"
                        >
                          <span className="text-[#8E0E75] mr-1">{q.client_code}</span>
                          {q.company_name}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 font-bold text-[#191654] max-w-[240px] truncate">
                        {q.file_name}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{q.uploaded_by_name}</td>
                      <td className="px-3 py-2.5 text-slate-600 tabular-nums">
                        {formatFileSize(q.size_bytes)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 tabular-nums">
                        {formatMadridCompact(q.created_at)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewTarget({
                                title: q.file_name,
                                fileName: q.file_name,
                                mimeType: q.mime_type,
                                sizeBytes: q.size_bytes,
                                contentUrl: `/api/client-area/download/${q.id}?source=queue&disposition=inline`,
                                folderPath: 'Cola privada PM',
                              })
                            }
                            className="px-2 py-1 rounded-lg bg-[#F8F6FC] text-[#191654] font-bold text-[11px] hover:bg-[#EAE4F7]"
                          >
                            Ver
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDiscardQueueItem(q.id)}
                            className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 font-bold text-[11px] hover:bg-rose-100"
                          >
                            Descartar
                          </button>
                          <button
                            type="button"
                            onClick={() => openPublishForItems(q.company_id, [q])}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#8E0E75] text-white font-extrabold text-[11px] hover:bg-[#700B5C]"
                          >
                            <Send className="h-3 w-3" />
                            Preparar envío
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal de publicación desde vista de Cola */}
      {publishModalData && (
        <PublishModal
          company={publishModalData.company}
          account={publishModalData.account}
          folders={publishModalData.folders}
          queueItems={publishModalData.items}
          pmName={pmName}
          onClose={() => setPublishModalData(null)}
          onPublished={async () => {
            setPublishModalData(null);
            await loadGlobalOverview();
          }}
        />
      )}

      {previewTarget && (
        <FilePreviewModal
          isOpen={true}
          onClose={() => setPreviewTarget(null)}
          title={previewTarget.title}
          fileName={previewTarget.fileName}
          mimeType={previewTarget.mimeType}
          sizeBytes={previewTarget.sizeBytes}
          contentUrl={previewTarget.contentUrl}
          folderPath={previewTarget.folderPath}
        />
      )}
    </div>
  );
}
