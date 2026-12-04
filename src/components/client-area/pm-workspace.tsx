'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  CloudUpload,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderCheck,
  FolderPlus,
  HardDrive,
  History,
  Inbox,
  KeyRound,
  LayoutGrid,
  List,
  Mail,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldBan,
  Sparkles,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { AppSelect, SelectOption } from '@/components/ui/app-select';
import { AppSlideTabs } from '@/components/ui/app-slide-tabs';
import { CompanyLogo, useResolvedCompanyLogoSrc } from '@/components/ui/company-logo';
import { AnimatedDownloadIcon } from '@/components/ui/animated-download-icon';
import { FilePreviewModal } from '@/components/files-hub/file-preview-modal';
import { PublishModal } from '@/components/client-area/publish-modal';
import {
  AccessPortfolioItem,
  ClientAccessManager,
  generateStrongClientPassword,
} from '@/components/client-area/client-access-manager';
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

type PortfolioCompany = AccessPortfolioItem;

function getCompanyMonogram(name: string): string {
  const words = (name || 'EM').trim().split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function CompanyAvatarTile({
  companyId,
  name,
  logoUrl,
  variant = 'card',
}: {
  companyId: string;
  name: string;
  logoUrl?: string | null;
  variant?: 'card' | 'row';
}) {
  const { src, hasError } = useResolvedCompanyLogoSrc({ companyId, name, logoUrl });
  const boxCls = variant === 'card' ? 'w-16 h-16 rounded-2xl' : 'w-11 h-11 rounded-xl';
  const textCls = variant === 'card' ? 'text-xl' : 'text-sm';

  if (src && !hasError) {
    return (
      <div
        className={`${boxCls} bg-white border border-[#EAE4F7] p-2 flex items-center justify-center shrink-0 shadow-xs overflow-visible`}
      >
        <CompanyLogo
          companyId={companyId}
          name={name}
          logoUrl={logoUrl}
          size="lg"
          interactive
        />
      </div>
    );
  }

  return (
    <div
      className={`${boxCls} bg-gradient-to-br from-[#191654] to-[#8E0E75] text-white ${textCls} font-extrabold flex items-center justify-center shrink-0 shadow-xs select-none`}
    >
      {getCompanyMonogram(name)}
    </div>
  );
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
  const [topView, setTopView] = useState<'clients' | 'pending' | 'access'>('clients');
  const [clientsViewMode, setClientsViewMode] = useState<'cards' | 'list'>('cards');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [clientTab, setClientTab] = useState<'archivos' | 'movimientos' | 'ficha'>('archivos');

  // Datos globales
  const [diagnostics, setDiagnostics] = useState<ClientAreaDiagnostics | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioCompany[]>([]);
  const [, setGlobalQueue] = useState<EnrichedQueueItem[]>([]);
  const [loadingGlobal, setLoadingGlobal] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');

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
  const [directPasswordInput, setDirectPasswordInput] = useState<string>('');
  const [lastDirectCredentials, setLastDirectCredentials] = useState<{
    email: string;
    password: string;
    loginUrl: string;
  } | null>(null);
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
    try {
      const saved = localStorage.getItem('iaiahub_client_area_view_mode');
      if (saved === 'list' || saved === 'cards') {
        setClientsViewMode(saved);
      }
    } catch {
      // ignore
    }
  }, [loadGlobalOverview]);

  const handleChangeClientsViewMode = (mode: 'cards' | 'list') => {
    setClientsViewMode(mode);
    try {
      localStorage.setItem('iaiahub_client_area_view_mode', mode);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (selectedCompanyId) {
      setLastInviteUrl(null);
      setDirectPasswordInput('');
      setLastDirectCredentials(null);
      loadCompanyDetail(selectedCompanyId);
    }
  }, [selectedCompanyId, loadCompanyDetail]);

  const pendingCompaniesCount = useMemo(
    () => portfolio.filter((c) => c.queueCount > 0 || c.pendingDownloadCount > 0).length,
    [portfolio]
  );

  const filteredPortfolio = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base =
      topView === 'pending'
        ? portfolio.filter((c) => c.queueCount > 0 || c.pendingDownloadCount > 0)
        : portfolio;

    const list = !q
      ? [...base]
      : base.filter(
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
  }, [portfolio, searchQuery, topView]);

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

  // Guardar Ficha, asignar contraseña directa o invitar interlocutor
  const handleSaveFicha = async (
    includeInterlocutor: boolean,
    sendInvite = false,
    useDirectPassword = false
  ) => {
    if (!detailCompany) return;
    if (useDirectPassword && directPasswordInput.trim().length < 8) {
      notify('Introduce o genera una contraseña de al menos 8 caracteres (letras y números).', {
        type: 'error',
      });
      return;
    }

    setSavingFicha(true);
    try {
      const body: Record<string, unknown> = {
        companyPatch: fichaForm,
      };
      if (includeInterlocutor) {
        body.interlocutor = {
          ...interlocutorForm,
          sendInvite,
          ...(useDirectPassword ? { password: directPasswordInput.trim() } : {}),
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
      if (useDirectPassword) {
        const loginUrl =
          data.portalLoginUrl ||
          (typeof window !== 'undefined' ? `${window.location.origin}/clientes/login` : '/clientes/login');
        setLastDirectCredentials({
          email: interlocutorForm.email.trim().toLowerCase(),
          password: directPasswordInput.trim(),
          loginUrl,
        });
        setDirectPasswordInput('');
      }
      notify(
        useDirectPassword
          ? 'Clave guardada y acceso activado al instante para el cliente.'
          : sendInvite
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
      <div className="w-full flex-1 min-h-0 h-full flex flex-col gap-3.5 overflow-hidden">
        {/* Cabecera fija del cliente seleccionado con degradado corporativo (DM-13 + DM-17) */}
        <div className="bg-gradient-to-r from-[#191654] via-[#3D1260] to-[#8E0E75] border-2 border-[#700B5C] rounded-2xl px-5 py-3 shadow-md flex flex-wrap items-center justify-between gap-4 text-white shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedCompanyId(null);
                setClientTab('archivos');
              }}
              className="inline-flex items-center gap-2 h-11 px-4 rounded-xl text-sm font-extrabold bg-white text-[#191654] border-2 border-white hover:bg-[#EFE6FB] shadow-xs transition-colors shrink-0"
            >
              <ArrowLeft className="h-4 w-4 text-[#8E0E75]" />
              Cambiar cliente
            </button>

            <div className="w-12 h-12 rounded-xl bg-white border-2 border-white/80 p-1.5 flex items-center justify-center shrink-0 shadow-sm">
              <CompanyLogo
                companyId={detailCompany.id}
                name={detailCompany.name}
                logoUrl={detailCompany.logo_url}
                size="lg"
                interactive
                welcomeTrigger
              />
            </div>

            <div className="min-w-0">
              <h2 className="text-3xl sm:text-4xl font-extrabold text-white leading-tight truncate">
                {detailCompany.name}
              </h2>
              <p className="text-sm font-semibold text-purple-100 truncate">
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

          {/* 3 Pestañas exactas V3 (formato deslizante grande sobre blanco) */}
          <AppSlideTabs
            value={clientTab}
            onChange={(next) => setClientTab(next)}
            size="md"
            variant="gradient"
            surface="white"
            className="border-white/80 shadow-sm"
            options={[
              {
                value: 'archivos',
                label: 'Archivos',
                icon: <Folder className="h-4 w-4" />,
                badge: detailQueue.length > 0 ? detailQueue.length : undefined,
                badgeTone: detailQueue.length > 0 ? 'rose' : 'neutral',
              },
              {
                value: 'movimientos',
                label: 'Movimientos',
                icon: <History className="h-4 w-4" />,
              },
              {
                value: 'ficha',
                label: 'Ficha',
                icon: <UserCheck className="h-4 w-4" />,
              },
            ]}
          />
        </div>

        {loadingDetail ? (
          <div className="bg-white border-2 border-[#D8CFF0] rounded-2xl p-12 text-center text-base font-bold text-slate-500">
            Cargando espacio de {detailCompany.name}...
          </div>
        ) : (
          <>
            {/* PESTAÑA 1: ARCHIVOS (DM-15 Zero-Scroll: 3 recuadros con scroll interno, página 100% estática) */}
            {clientTab === 'archivos' && (
              <div className="flex-1 min-h-0 flex flex-col gap-3.5 overflow-hidden">
                {/* FILA SUPERIOR: 2 recuadros paralelos con altura equilibrada */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch shrink-0">
                  {/* RECUADRO 1 (Arriba Izquierda): Archivos pendientes de confirmar */}
                  <div className="lg:col-span-7 bg-amber-50/75 border-2 border-amber-400 rounded-2xl overflow-hidden shadow-md flex flex-col lg:h-[265px]">
                    <div className="bg-gradient-to-r from-amber-600 to-amber-500 px-5 py-3.5 text-white flex items-center justify-between gap-3 shrink-0">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
                          <Inbox className="h-5 w-5 text-white" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-xl sm:text-2xl font-extrabold leading-tight flex items-center gap-2.5">
                            <span>Archivos pendientes de confirmar</span>
                            <span className="px-3 py-0.5 rounded-full text-base font-extrabold bg-white text-amber-700 tabular-nums">
                              {detailQueue.length}
                            </span>
                          </h3>
                          <p className="text-xs sm:text-sm text-amber-50 font-medium">
                            Solo visibles para Brain Up hasta que los confirmes y publiques.
                          </p>
                        </div>
                      </div>
                      {selectedQueueItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => openPublishForItems(detailCompany.id, selectedQueueItems)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-white text-amber-700 hover:bg-amber-50 shadow-sm shrink-0"
                        >
                          <Send className="h-4 w-4" />
                          Publicar ({selectedQueueItems.length})
                        </button>
                      )}
                    </div>

                    <div className="p-4 flex-1 flex flex-col min-h-0">
                      <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                        {detailQueue.length === 0 ? (
                          <div className="py-7 px-4 text-center rounded-xl bg-white/85 border-2 border-amber-200 text-sm font-semibold text-amber-900/75">
                            No hay archivos pendientes de confirmar para este cliente.
                          </div>
                        ) : (
                          detailQueue.map((item) => {
                            const checked = selectedQueueIds.has(item.id);
                            return (
                              <div
                                key={item.id}
                                className={`p-3 rounded-xl border-2 transition-colors ${
                                  checked
                                    ? 'border-[#8E0E75] bg-white shadow-sm'
                                    : 'border-amber-300 bg-white hover:border-amber-500'
                                }`}
                              >
                                <div className="flex items-start gap-2.5">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      const next = new Set(selectedQueueIds);
                                      if (e.target.checked) next.add(item.id);
                                      else next.delete(item.id);
                                      setSelectedQueueIds(next);
                                    }}
                                    className="mt-1 h-4 w-4 rounded border-amber-400 text-[#8E0E75] focus:ring-[#8E0E75]"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-sm sm:text-base font-extrabold text-[#191654] truncate" title={item.file_name}>
                                      {item.file_name}
                                    </p>
                                    <p className="text-xs font-semibold text-slate-600 mt-0.5">
                                      {formatFileSize(item.size_bytes)} · {item.uploaded_by_name} ·{' '}
                                      {formatMadridCompact(item.created_at)}
                                    </p>
                                    {item.internal_note && (
                                      <p className="mt-1 text-xs font-semibold text-[#8E0E75] bg-[#F8F6FC] border border-[#D8CFF0] px-2.5 py-0.5 rounded-lg truncate">
                                        Nota interna: {item.internal_note}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="mt-2.5 flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewTarget({
                                        title: item.file_name,
                                        fileName: item.file_name,
                                        mimeType: item.mime_type,
                                        sizeBytes: item.size_bytes,
                                        contentUrl: `/api/client-area/download/${item.id}?source=queue&disposition=inline`,
                                        folderPath: 'Cola privada Project Manager',
                                      })
                                    }
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-[#F8F6FC] border border-[#D8CFF0] text-[#191654] hover:bg-[#EAE4F7]"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    Ver
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDiscardQueueItem(item.id)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Descartar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openPublishForItems(detailCompany.id, [item])}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] shadow-xs"
                                  >
                                    <Send className="h-3.5 w-3.5" />
                                    Preparar publicación
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>

                  {/* RECUADRO 2 (Arriba Derecha): Subir archivos */}
                  <div className="lg:col-span-5 bg-[#FAF5FF] border-2 border-[#8E0E75]/55 rounded-2xl overflow-hidden shadow-md flex flex-col lg:h-[265px]">
                    <div className="bg-gradient-to-r from-[#8E0E75] to-[#6B106A] px-5 py-3.5 text-white flex items-center gap-3 shrink-0">
                      <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
                        <CloudUpload className="h-5 w-5 text-white" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-xl sm:text-2xl font-extrabold leading-tight">Subir archivos</h3>
                        <p className="text-xs sm:text-sm text-purple-100 font-medium">
                          Carga directa Project Manager a la cola de {detailCompany.name}
                        </p>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-center min-h-0">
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
                        className={`p-5 rounded-2xl border-2 border-dashed text-center flex flex-col items-center justify-center gap-3 transition-colors h-full min-h-[190px] ${
                          isDraggingDirect
                            ? 'border-[#8E0E75] bg-[#EFE6FB]'
                            : 'border-[#CBB5EC] bg-white hover:border-[#8E0E75]'
                        }`}
                      >
                        <div className="w-12 h-12 rounded-2xl bg-[#EFE6FB] text-[#8E0E75] flex items-center justify-center">
                          <CloudUpload className="h-6 w-6" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-lg font-extrabold text-[#191654]">
                            Arrastra aquí tus archivos
                          </p>
                          <p className="text-sm font-medium text-slate-600">
                            Se añadirán a pendientes de confirmar antes de publicarse
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isUploadingDirect}
                          onClick={() => directFileRef.current?.click()}
                          className="mt-1 inline-flex items-center gap-2 px-6 py-3 rounded-xl text-base font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] shadow-sm transition-colors disabled:opacity-50"
                        >
                          <CloudUpload className="h-5 w-5" />
                          {isUploadingDirect ? 'Subiendo archivos...' : 'Seleccionar archivos'}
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
                    </div>
                  </div>
                </div>

                {/* RECUADRO 3 (Parte baja de punta a punta con SCROLL INTERNO DM-15): Archivos publicados y Carpetas compartidas */}
                <div className="w-full flex-1 min-h-0 bg-white border-2 border-[#191654]/35 rounded-2xl overflow-hidden shadow-md flex flex-col">
                  <div className="bg-gradient-to-r from-[#191654] to-[#2B2580] px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <AppSlideTabs
                      value={rightSubView}
                      onChange={(next) => {
                        setRightSubView(next);
                        if (next === 'published') setSelectedFolderId(null);
                      }}
                      size="lg"
                      variant="indigo"
                      surface="white"
                      options={[
                        { value: 'published', label: `Archivos publicados (${detailVersions.length})` },
                        { value: 'folders', label: `Carpetas compartidas (${detailFolders.length})` },
                      ]}
                    />
                  </div>

                  <div className="p-4 flex-1 min-h-0 flex flex-col overflow-hidden">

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
                                    <div className="w-36">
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
              </div>
            )}

            {/* PESTAÑA 2: MOVIMIENTOS (Filtros AppSelect + Tabla Europe/Madrid + Excel/PDF con scroll interno) */}
            {clientTab === 'movimientos' && (
              <div className="flex-1 min-h-0 bg-white border-2 border-[#D8CFF0] rounded-2xl p-4 shadow-sm flex flex-col gap-3 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EAE4F7] shrink-0">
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

                <div className="flex-1 min-h-0 overflow-auto rounded-xl border border-[#EAE4F7]">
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

            {/* PESTAÑA 3: FICHA (2 tarjetas paralelas a pantalla estática DM-15 + DM-17) */}
            {clientTab === 'ficha' && (
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch overflow-hidden">
                {/* Tarjeta 1: Empresa e Interlocutor */}
                <div className="h-full min-h-0 bg-white border-2 border-[#CBB5EC] rounded-2xl overflow-hidden shadow-md flex flex-col">
                  <div className="bg-gradient-to-r from-[#191654] to-[#2B2580] px-6 py-3.5 text-white flex items-center justify-between gap-3 shrink-0">
                    <h3 className="text-xl font-extrabold flex items-center gap-2.5">
                      <Building2 className="h-6 w-6 text-purple-200" />
                      Empresa e interlocutor único
                    </h3>
                    {detailAccount && (
                      <span
                        className={`px-3.5 py-1 rounded-full text-sm font-extrabold ${
                          detailAccount.status === 'active'
                            ? 'bg-[#3BB54A] text-white'
                            : detailAccount.status === 'invited'
                            ? 'bg-amber-400 text-[#191654]'
                            : 'bg-rose-600 text-white'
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

                  <div className="p-5 flex-1 min-h-0 overflow-y-auto flex flex-col justify-between gap-4">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                      <div className="sm:col-span-4">
                        <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                          Código cliente
                        </label>
                        <input
                          type="text"
                          value={fichaForm.client_code}
                          onChange={(e) => setFichaForm({ ...fichaForm, client_code: e.target.value })}
                          className="mt-1 w-full px-3.5 py-2.5 text-base font-extrabold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                        />
                      </div>
                      <div className="sm:col-span-5">
                        <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                          Razón social
                        </label>
                        <input
                          type="text"
                          value={fichaForm.legal_name}
                          onChange={(e) => setFichaForm({ ...fichaForm, legal_name: e.target.value })}
                          className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                          NIF / CIF
                        </label>
                        <input
                          type="text"
                          value={fichaForm.cif}
                          onChange={(e) => setFichaForm({ ...fichaForm, cif: e.target.value })}
                          className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                          Dirección fiscal
                        </label>
                        <input
                          type="text"
                          value={fichaForm.fiscal_address}
                          onChange={(e) => setFichaForm({ ...fichaForm, fiscal_address: e.target.value })}
                          className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">CP</label>
                        <input
                          type="text"
                          value={fichaForm.postal_code}
                          onChange={(e) => setFichaForm({ ...fichaForm, postal_code: e.target.value })}
                          className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                          Ciudad / Prov.
                        </label>
                        <input
                          type="text"
                          value={fichaForm.city}
                          onChange={(e) => setFichaForm({ ...fichaForm, city: e.target.value })}
                          className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                        />
                      </div>
                    </div>

                    {/* Bloque Interlocutor */}
                    <div className="pt-5 border-t-2 border-[#EAE4F7] space-y-4">
                      <p className="text-sm font-extrabold text-[#8E0E75] uppercase tracking-wide">
                        Interlocutor con acceso al portal (/clientes)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                            Nombre completo
                          </label>
                          <input
                            type="text"
                            value={interlocutorForm.full_name}
                            onChange={(e) => setInterlocutorForm({ ...interlocutorForm, full_name: e.target.value })}
                            placeholder="Ej. Laura Domènech"
                            className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                            Correo de acceso (login)
                          </label>
                          <input
                            type="email"
                            value={interlocutorForm.email}
                            onChange={(e) => setInterlocutorForm({ ...interlocutorForm, email: e.target.value })}
                            placeholder="cliente@empresa.com"
                            className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">Cargo</label>
                          <input
                            type="text"
                            value={interlocutorForm.job_title}
                            onChange={(e) => setInterlocutorForm({ ...interlocutorForm, job_title: e.target.value })}
                            placeholder="Dirección / Marketing"
                            className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                            Teléfono
                          </label>
                          <input
                            type="text"
                            value={interlocutorForm.phone}
                            onChange={(e) => setInterlocutorForm({ ...interlocutorForm, phone: e.target.value })}
                            placeholder="+34 600 000 000"
                            className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                          />
                        </div>
                      </div>

                      {/* Asignación directa de contraseña por Coordinación */}
                      <div className="p-4 rounded-2xl bg-[#F7F2FD] border-2 border-[#CBB5EC] space-y-2.5">
                        <label className="text-xs font-extrabold text-[#191654] uppercase tracking-wide block">
                          Contraseña directa asignada al cliente
                        </label>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <input
                            type="text"
                            value={directPasswordInput}
                            onChange={(e) => setDirectPasswordInput(e.target.value)}
                            placeholder="Escribe o genera una clave (ej. BU-4829Kxyz)"
                            className="flex-1 min-w-[200px] px-3.5 py-2.5 text-base font-mono font-bold rounded-xl border-2 border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                          />
                          <button
                            type="button"
                            onClick={() => setDirectPasswordInput(generateStrongClientPassword())}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-extrabold bg-white border-2 border-[#D8CFF0] text-[#8E0E75] hover:bg-[#EFE6FB]"
                          >
                            <Sparkles className="h-4 w-4" />
                            Generar clave
                          </button>
                          <button
                            type="button"
                            disabled={savingFicha || directPasswordInput.trim().length < 8}
                            onClick={() => handleSaveFicha(true, false, true)}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] disabled:opacity-40 shadow-sm"
                          >
                            <KeyRound className="h-4 w-4" />
                            Activar con esta clave
                          </button>
                        </div>
                      </div>

                      {lastDirectCredentials && (
                        <div className="p-3.5 rounded-xl bg-emerald-50 border-2 border-emerald-300 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-extrabold text-emerald-900">
                              Clave activada al instante (lista para entregar al cliente):
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                const msg = [
                                  `Acceso Área de Clientes Brain Up Grup (${detailCompany.name})`,
                                  `Enlace: ${lastDirectCredentials.loginUrl}`,
                                  `Correo: ${lastDirectCredentials.email}`,
                                  `Contraseña: ${lastDirectCredentials.password}`,
                                ].join('\n');
                                navigator.clipboard.writeText(msg);
                                notify('Credenciales copiadas al portapapeles.', { type: 'success' });
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              Copiar credenciales
                            </button>
                          </div>
                          <div className="text-sm font-mono text-emerald-900 bg-white px-3 py-2 rounded-lg border border-emerald-200">
                            {lastDirectCredentials.email} · <strong>{lastDirectCredentials.password}</strong>
                          </div>
                        </div>
                      )}

                      <p className="text-xs font-medium text-slate-600">
                        Si cambias el correo o retiras el acceso, la sesión del cliente se corta al instante.
                      </p>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          disabled={savingFicha}
                          onClick={() => handleSaveFicha(true, true, false)}
                          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-extrabold bg-white border-2 border-[#D8CFF0] text-[#191654] hover:border-[#8E0E75] hover:bg-[#F8F6FC] disabled:opacity-40"
                        >
                          <Mail className="h-4 w-4 text-[#8E0E75]" />
                          Enviar invitación por correo
                        </button>

                        {detailAccount && detailAccount.status !== 'suspended' && (
                          <button
                            type="button"
                            disabled={savingFicha}
                            onClick={() => handleAccountToggleStatus('suspend')}
                            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-extrabold bg-rose-600 text-white hover:bg-rose-700 shadow-sm"
                          >
                            <ShieldBan className="h-4 w-4" />
                            Retirar acceso al instante
                          </button>
                        )}
                        {detailAccount && detailAccount.status === 'suspended' && (
                          <button
                            type="button"
                            disabled={savingFicha}
                            onClick={() => handleAccountToggleStatus('reactivate')}
                            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-extrabold bg-[#3BB54A] text-white hover:bg-[#2F9E3D] shadow-sm"
                          >
                            <UserCheck className="h-4 w-4" />
                            Reactivar acceso
                          </button>
                        )}
                      </div>

                      {lastInviteUrl && (
                        <div className="p-3.5 rounded-xl bg-emerald-50 border-2 border-emerald-300 space-y-1.5">
                          <p className="text-sm font-extrabold text-emerald-900">
                            Enlace de activación listo (también enviado por correo):
                          </p>
                          <div className="flex items-center gap-2">
                            <code className="text-xs text-emerald-800 break-all flex-1 bg-white px-2.5 py-1.5 rounded-lg border border-emerald-200">
                              {lastInviteUrl}
                            </code>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(lastInviteUrl);
                                notify('Enlace de invitación copiado.', { type: 'success' });
                              }}
                              className="p-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 shrink-0"
                            >
                              <Copy className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Tarjeta 2: Avisos por correo + Notas privadas + Auditoría correos */}
                <div className="h-full min-h-0 bg-white border-2 border-[#CBB5EC] rounded-2xl overflow-hidden shadow-md flex flex-col">
                  <div className="bg-gradient-to-r from-[#8E0E75] to-[#6B106A] px-6 py-3.5 text-white flex items-center justify-between gap-3 shrink-0">
                    <h3 className="text-xl font-extrabold flex items-center gap-2.5">
                      <Mail className="h-6 w-6 text-purple-200" />
                      Avisos por correo y gestión interna
                    </h3>
                    <button
                      type="button"
                      disabled={savingFicha}
                      onClick={() => handleSaveFicha(false, false)}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm sm:text-base font-extrabold bg-white text-[#191654] hover:bg-[#EFE6FB] shadow-sm transition-colors"
                    >
                      <CheckCircle2 className="h-5 w-5 text-[#3BB54A]" />
                      Guardar ficha
                    </button>
                  </div>

                  <div className="p-5 flex-1 min-h-0 flex flex-col gap-4 overflow-y-auto">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 shrink-0">
                      <div>
                        <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                          Correo de avisos de archivos (cliente)
                        </label>
                        <input
                          type="email"
                          value={fichaForm.notifications_email}
                          onChange={(e) => setFichaForm({ ...fichaForm, notifications_email: e.target.value })}
                          placeholder="Independiente del login si se desea"
                          className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                          Correo de facturación
                        </label>
                        <input
                          type="email"
                          value={fichaForm.billing_email}
                          onChange={(e) => setFichaForm({ ...fichaForm, billing_email: e.target.value })}
                          placeholder="facturacion@empresa.com"
                          className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                          Buzón interno Brain Up (recibe descargas)
                        </label>
                        <input
                          type="email"
                          value={fichaForm.internal_inbox_email}
                          onChange={(e) => setFichaForm({ ...fichaForm, internal_inbox_email: e.target.value })}
                          placeholder="coordinacion@brainupgrup.com"
                          className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                          Project Manager asignada
                        </label>
                        <input
                          type="text"
                          value={fichaForm.account_manager}
                          onChange={(e) => setFichaForm({ ...fichaForm, account_manager: e.target.value })}
                          placeholder="Nombre de Project Manager"
                          className="mt-1 w-full px-3.5 py-2.5 text-base font-semibold rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                        />
                      </div>
                    </div>

                    <div className="shrink-0">
                      <label className="text-xs font-extrabold text-slate-600 uppercase tracking-wide">
                        Notas internas privadas (nunca visibles para el cliente)
                      </label>
                      <textarea
                        rows={4}
                        value={fichaForm.internal_notes}
                        onChange={(e) => setFichaForm({ ...fichaForm, internal_notes: e.target.value })}
                        placeholder="Preferencias de entrega, horarios de contacto, notas de cuenta..."
                        className="mt-1 w-full px-4 py-3 text-base font-medium rounded-xl border-2 border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75] resize-none"
                      />
                    </div>

                    {/* Registro reciente de envíos de correo ocupando el espacio restante con scroll interno */}
                    <div className="pt-4 border-t-2 border-[#EAE4F7] flex-1 flex flex-col min-h-0">
                      <p className="text-sm font-extrabold uppercase tracking-wide text-[#191654] mb-3 shrink-0">
                        Últimos correos enviados ({detailEmailLogs.length})
                      </p>
                      <div className="flex-1 max-h-[260px] overflow-y-auto space-y-2.5 pr-1">
                        {detailEmailLogs.length === 0 ? (
                          <div className="py-8 text-center rounded-xl bg-[#F8F6FC] border border-[#EAE4F7] text-sm font-semibold text-slate-500">
                            Sin correos registrados todavía.
                          </div>
                        ) : (
                          detailEmailLogs.slice(0, 12).map((log) => (
                            <div
                              key={log.id}
                              className="px-4 py-3 rounded-xl bg-[#F8F6FC] border-2 border-[#EAE4F7] flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-extrabold text-[#191654] truncate">{log.subject}</p>
                                <p className="text-xs font-semibold text-slate-600 truncate mt-0.5">
                                  Para: {log.recipient_email} · {formatMadridCompact(log.created_at)}
                                </p>
                              </div>
                              <span
                                className={`px-3 py-1 rounded-full text-xs font-extrabold shrink-0 ${
                                  log.status === 'sent'
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                    : 'bg-rose-100 text-rose-800 border border-rose-300'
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
  // VISTA PRINCIPAL PM: PANTALLA ESTÁTICA ZERO-SCROLL CON SCROLL INTERNO EN LISTAS
  // =========================================================================
  return (
    <div className="w-full flex-1 min-h-0 h-full flex flex-col gap-3.5 overflow-hidden">
      {/* Cabecera corporativa Área Cliente (DM-17: tipografía y controles grandes y descansados) */}
      <div className="bg-white border-2 border-[#D8CFF0] rounded-2xl overflow-hidden shadow-md shrink-0">
        <div className="bg-gradient-to-r from-[#191654] to-[#8E0E75] px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-white">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-white/15 border-2 border-white/25 flex items-center justify-center shrink-0">
              <FolderCheck className="h-7 w-7 text-white" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                Área Cliente
              </h1>
              <p className="text-sm sm:text-base text-purple-100 mt-0.5 font-medium">
                Gestión de entregas, cola privada de Project Manager, accesos y almacenamiento Google Drive 5 TB
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-2 h-12 px-4 rounded-xl text-sm sm:text-base font-extrabold border-2 ${
                diagnostics?.storageMode === 'google_drive'
                  ? 'bg-emerald-500/20 text-emerald-100 border-emerald-300/50'
                  : 'bg-white/15 text-purple-100 border-white/30'
              }`}
            >
              <HardDrive className="h-5 w-5" />
              {diagnostics?.storageMode === 'google_drive'
                ? 'Google Drive 5 TB Activo'
                : 'Almacenamiento Local (Pendiente Drive JSON)'}
            </span>
            <Link
              href="/clientes/login"
              target="_blank"
              className="inline-flex items-center gap-2 h-12 px-5 rounded-xl text-base font-extrabold bg-white text-[#191654] hover:bg-[#F8F6FC] shadow-sm transition-colors"
            >
              <ExternalLink className="h-5 w-5 text-[#8E0E75]" />
              Portal Cliente
            </Link>
            {onPreviewEmployeeView && (
              <button
                type="button"
                onClick={onPreviewEmployeeView}
                className="inline-flex items-center gap-2 h-12 px-5 rounded-xl text-base font-extrabold bg-white/15 border-2 border-white/30 text-white hover:bg-white/25 transition-colors"
              >
                <Eye className="h-5 w-5" />
                Ver como empleado
              </button>
            )}
            <button
              type="button"
              onClick={loadGlobalOverview}
              title="Actualizar datos"
              className="h-12 w-12 inline-flex items-center justify-center rounded-xl bg-white/15 border-2 border-white/30 text-white hover:bg-white/25 transition-colors"
            >
              <RefreshCw className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Pestañas de navegación del módulo Área Cliente (formato deslizante GRANDE) */}
        <div className="px-6 py-4 bg-white flex flex-wrap items-center justify-between gap-3">
          <AppSlideTabs
            value={topView}
            onChange={(next) => setTopView(next)}
            variant="gradient"
            size="lg"
            options={[
              {
                value: 'clients',
                label: `Clientes (${portfolio.length})`,
                icon: <Building2 className="h-5 w-5" />,
              },
              {
                value: 'pending',
                label: 'Pendientes',
                icon: <Clock className="h-5 w-5" />,
                badge: pendingCompaniesCount,
                badgeTone: pendingCompaniesCount > 0 ? 'rose' : 'neutral',
              },
              {
                value: 'access',
                label: 'Accesos clientes',
                icon: <KeyRound className="h-5 w-5" />,
                badge: portfolio.filter((p) => p.accountStatus === 'active').length,
                badgeTone: 'neutral',
              },
            ]}
          />
        </div>
      </div>

      {/* VISTA 1 & 2: CARTERA DE CLIENTES (TODOS O FILTRO PENDIENTES) */}
      {(topView === 'clients' || topView === 'pending') && (
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="relative flex-1 min-w-[260px] max-w-xl">
              <Search className="h-5 w-5 text-slate-500 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar cliente por nombre o correo..."
                className="w-full h-12 pl-12 pr-4 text-base font-medium rounded-xl border-2 border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
              />
            </div>

            {/* Selector deslizante de formato GRANDE: Tarjetas / Lista */}
            <AppSlideTabs
              value={clientsViewMode}
              onChange={(next) => handleChangeClientsViewMode(next)}
              variant="plum"
              size="lg"
              surface="white"
              options={[
                {
                  value: 'cards',
                  label: 'Tarjetas',
                  icon: <LayoutGrid className="h-5 w-5" />,
                },
                {
                  value: 'list',
                  label: 'Lista',
                  icon: <List className="h-5 w-5" />,
                },
              ]}
            />
          </div>

          {loadingGlobal ? (
            <div className="bg-white border border-[#D8CFF0] rounded-2xl p-12 text-center text-sm font-bold text-slate-500">
              Cargando cartera de empresas...
            </div>
          ) : filteredPortfolio.length === 0 ? (
            <div className="bg-white border border-[#D8CFF0] rounded-2xl p-12 text-center space-y-2">
              <p className="text-base font-extrabold text-[#191654]">
                {topView === 'pending'
                  ? 'No hay empresas con archivos pendientes ahora mismo.'
                  : 'No se encontraron empresas con ese criterio de búsqueda.'}
              </p>
              {topView === 'pending' && (
                <button
                  type="button"
                  onClick={() => setTopView('clients')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-extrabold bg-[#F8F6FC] text-[#8E0E75] border border-[#D8CFF0] hover:bg-[#EFE8FA]"
                >
                  Ver todos los clientes ({portfolio.length})
                </button>
              )}
            </div>
          ) : clientsViewMode === 'list' ? (
            /* FORMATO LISTA AMPLIA Y LEGIBLE CON SCROLL INTERNO (DM-15 + DM-17) */
            <div className="flex-1 min-h-0 bg-white border-2 border-[#D8CFF0] rounded-2xl overflow-hidden shadow-sm flex flex-col">
              <div className="flex-1 min-h-0 overflow-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="bg-[#191654] text-white sticky top-0 z-10">
                    <tr className="text-xs font-extrabold uppercase tracking-wide border-b-2 border-[#8E0E75]">
                      <th className="px-4 py-3">Empresa</th>
                      <th className="px-3 py-3 text-center">En cola</th>
                      <th className="px-3 py-3 text-center">Pend. descarga</th>
                      <th className="px-3 py-3 text-center">Publicados</th>
                      <th className="px-3 py-3">Interlocutor / Acceso</th>
                      <th className="px-4 py-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE4F7]">
                    {filteredPortfolio.map((c) => {
                      const pendingTotal = c.queueCount + c.pendingDownloadCount;
                      const hasAttention = pendingTotal > 0;
                      return (
                        <tr
                          key={c.id}
                          onClick={() => setSelectedCompanyId(c.id)}
                          className={`cursor-pointer transition-colors ${
                            hasAttention
                              ? 'bg-[#FAF5FF] hover:bg-[#F3E8FC]'
                              : 'bg-white hover:bg-[#F8F6FC]'
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3.5">
                              <CompanyAvatarTile
                                companyId={c.id}
                                name={c.name}
                                logoUrl={c.logo_url}
                                variant="row"
                              />
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="text-xl font-extrabold text-[#191654] leading-tight">
                                  {c.name}
                                </span>
                                {pendingTotal > 0 && (
                                  <span
                                    title={`${pendingTotal} pendientes`}
                                    className="w-6 h-6 rounded-full bg-red-600 text-white text-xs font-extrabold inline-flex items-center justify-center shadow-xs tabular-nums shrink-0"
                                  >
                                    {pendingTotal}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-center tabular-nums">
                            <span
                              className={`inline-block min-w-[40px] px-2.5 py-1 rounded-full text-sm font-extrabold ${
                                c.queueCount > 0
                                  ? 'bg-[#8E0E75] text-white'
                                  : 'bg-[#F8F6FC] text-slate-400 border border-[#EAE4F7]'
                              }`}
                            >
                              {c.queueCount}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-center tabular-nums">
                            <span
                              className={`inline-block min-w-[40px] px-2.5 py-1 rounded-full text-sm font-extrabold ${
                                c.pendingDownloadCount > 0
                                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                  : 'bg-[#F8F6FC] text-slate-400 border border-[#EAE4F7]'
                              }`}
                            >
                              {c.pendingDownloadCount}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-center text-base font-extrabold text-emerald-700 tabular-nums">
                            {c.publishedCount}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                                  c.accountStatus === 'active'
                                    ? 'bg-[#3BB54A]'
                                    : c.accountStatus === 'suspended'
                                    ? 'bg-rose-500'
                                    : c.accountStatus === 'invited'
                                    ? 'bg-amber-400'
                                    : 'bg-slate-300'
                                }`}
                              />
                              <span className="text-sm text-slate-600 truncate max-w-[230px]">
                                {c.accountEmail || 'Sin interlocutor'}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-[#F8F6FC] text-[#8E0E75] border border-[#D8CFF0]">
                              Abrir
                              <ChevronRight className="h-4 w-4" />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* FORMATO TARJETAS GRANDES DE 5 COLUMNAS CON SCROLL INTERNO (DM-15 + DM-17) */
            <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm shrink-0">
                <span className="text-slate-600">
                  Mostrando <strong className="text-[#191654]">{filteredPortfolio.length}</strong> empresas
                </span>
                <span className="text-xs font-bold text-[#8E0E75]">
                  5 tarjetas grandes por fila para máxima legibilidad
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto pr-1 pt-3 pb-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
                {filteredPortfolio.map((c) => {
                  const pendingTotal = c.queueCount + c.pendingDownloadCount;
                  const hasAttention = pendingTotal > 0;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCompanyId(c.id)}
                      className={`relative hover:z-20 text-left rounded-2xl p-4 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-4 group ${
                        hasAttention
                          ? 'bg-gradient-to-br from-[#F7F0FD] to-[#EFE2FA] border-2 border-[#8E0E75] shadow-md'
                          : 'bg-white border border-[#D8CFF0] hover:border-[#8E0E75]'
                      }`}
                    >
                      {/* Burbuja roja dentro de la tarjeta arriba a la derecha con márgenes limpios */}
                      {pendingTotal > 0 && (
                        <span
                          title={`${pendingTotal} archivo${pendingTotal === 1 ? '' : 's'} pendiente${pendingTotal === 1 ? '' : 's'}`}
                          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-red-600 text-white text-sm font-extrabold flex items-center justify-center shadow-sm ring-2 ring-white tabular-nums"
                        >
                          {pendingTotal}
                        </span>
                      )}

                      {/* Logo grande (64x64) + Nombre MUY GRANDE sin código BU-xxx */}
                      <div className={`flex items-center gap-3.5 min-w-0 ${pendingTotal > 0 ? 'pr-10' : ''}`}>
                        <CompanyAvatarTile
                          companyId={c.id}
                          name={c.name}
                          logoUrl={c.logo_url}
                          variant="card"
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-xl sm:text-2xl font-extrabold text-[#191654] leading-tight line-clamp-2 group-hover:text-[#8E0E75] transition-colors"
                            title={c.name}
                          >
                            {c.name}
                          </p>
                        </div>
                      </div>

                      {/* 3 cajones verticales grandes (COLA / PEND. / PUB.) */}
                      <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                        <div
                          className={`rounded-xl py-2 px-1.5 border ${
                            c.queueCount > 0
                              ? 'bg-[#8E0E75] border-[#8E0E75] text-white'
                              : 'bg-[#F8F6FC] border-[#EAE4F7] text-[#191654]'
                          }`}
                        >
                          <div
                            className={`text-[11px] font-extrabold uppercase tracking-wider ${
                              c.queueCount > 0 ? 'text-purple-100' : 'text-slate-500'
                            }`}
                          >
                            COLA
                          </div>
                          <div className="text-xl font-extrabold leading-tight mt-0.5">{c.queueCount}</div>
                        </div>

                        <div
                          className={`rounded-xl py-2 px-1.5 border ${
                            c.pendingDownloadCount > 0
                              ? 'bg-amber-50 border-amber-300 text-amber-800'
                              : 'bg-[#FAF7FD] border-[#EAE4F7] text-[#8E0E75]'
                          }`}
                        >
                          <div
                            className={`text-[11px] font-extrabold uppercase tracking-wider ${
                              c.pendingDownloadCount > 0 ? 'text-amber-700' : 'text-slate-500'
                            }`}
                          >
                            PEND.
                          </div>
                          <div className="text-xl font-extrabold leading-tight mt-0.5">
                            {c.pendingDownloadCount}
                          </div>
                        </div>

                        <div className="rounded-xl py-2 px-1.5 border bg-emerald-50/90 border-emerald-200/80 text-emerald-700">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                            PUB.
                          </div>
                          <div className="text-xl font-extrabold leading-tight mt-0.5">{c.publishedCount}</div>
                        </div>
                      </div>
                    </button>
                  );
                })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VISTA 3: ACCESOS Y CLAVES DE CLIENTES (CREAR CLAVES + RETIRADA INSTANTÁNEA) */}
      {topView === 'access' && (
        <ClientAccessManager
          portfolio={portfolio}
          onRefresh={loadGlobalOverview}
          onOpenCompany={(companyId) => {
            setSelectedCompanyId(companyId);
            setClientTab('ficha');
          }}
        />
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
