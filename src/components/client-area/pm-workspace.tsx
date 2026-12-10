'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowLeft,
  Building2,
  Clock,
  ExternalLink,
  Eye,
  Folder,
  FolderCheck,
  HardDrive,
  History,
  KeyRound,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import type { SelectOption } from '@/components/ui/app-select';
import { AppSlideTabs } from '@/components/ui/app-slide-tabs';
import { CompanyLogo } from '@/components/ui/company-logo';
import { notify } from '@/lib/feedback';
import { uploadFileResumableV3 } from '@/lib/client-area/resumable-uploader';
import type {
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
  DirectCredentialsState,
  EnrichedQueueItem,
  FichaFormState,
  InterlocutorFormState,
  PERIOD_OPTIONS,
  PortfolioCompany,
  PreviewTargetState,
} from '@/components/client-area/pm-shared';

function TabViewLoader() {
  return (
    <div className="flex-1 min-h-[240px] bg-white border-2 border-[#D8CFF0] rounded-2xl p-10 flex items-center justify-center text-sm font-bold text-[#191654]">
      Cargando vista...
    </div>
  );
}

const PmPortfolioView = dynamic(
  () => import('@/components/client-area/pm-portfolio-view').then((mod) => mod.PmPortfolioView),
  { loading: () => <TabViewLoader /> }
);
const PmCompanyFilesTab = dynamic(
  () => import('@/components/client-area/pm-company-files-tab').then((mod) => mod.PmCompanyFilesTab),
  { loading: () => <TabViewLoader /> }
);
const PmCompanyMovementsTab = dynamic(
  () => import('@/components/client-area/pm-company-movements-tab').then((mod) => mod.PmCompanyMovementsTab),
  { loading: () => <TabViewLoader /> }
);
const PmCompanyProfileTab = dynamic(
  () => import('@/components/client-area/pm-company-profile-tab').then((mod) => mod.PmCompanyProfileTab),
  { loading: () => <TabViewLoader /> }
);
const ClientAccessManager = dynamic(
  () => import('@/components/client-area/client-access-manager').then((mod) => mod.ClientAccessManager),
  { loading: () => <TabViewLoader /> }
);
const PublishModal = dynamic(
  () => import('@/components/client-area/publish-modal').then((mod) => mod.PublishModal),
  { ssr: false }
);
const FilePreviewModal = dynamic(
  () => import('@/components/files-hub/file-preview-modal').then((mod) => mod.FilePreviewModal),
  { ssr: false }
);
const PmRepublishModal = dynamic(
  () => import('@/components/client-area/pm-republish-modal').then((mod) => mod.PmRepublishModal),
  { ssr: false }
);

interface PmWorkspaceProps {
  pmName: string;
  onPreviewEmployeeView?: () => void;
}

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

  const [previewTarget, setPreviewTarget] = useState<PreviewTargetState | null>(null);

  // Filtros Movimientos
  const [periodFilter, setPeriodFilter] = useState<string>('all');
  const [movementFilter, setMovementFilter] = useState<string>('all');
  const [partyFilter, setPartyFilter] = useState<string>('all');

  // Formulario Ficha
  const [fichaForm, setFichaForm] = useState<FichaFormState>({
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
  const [interlocutorForm, setInterlocutorForm] = useState<InterlocutorFormState>({
    full_name: '',
    email: '',
    job_title: '',
    phone: '',
  });
  const [directPasswordInput, setDirectPasswordInput] = useState<string>('');
  const [lastDirectCredentials, setLastDirectCredentials] = useState<DirectCredentialsState | null>(null);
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

  useEffect(() => {
    const handleStorageSync = () => {
      loadGlobalOverview();
      if (selectedCompanyId) {
        loadCompanyDetail(selectedCompanyId);
      }
    };
    window.addEventListener('bug_storage_realtime_sync', handleStorageSync);
    return () => window.removeEventListener('bug_storage_realtime_sync', handleStorageSync);
  }, [selectedCompanyId, loadGlobalOverview, loadCompanyDetail]);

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
              <PmCompanyFilesTab
                detailCompany={detailCompany}
                detailFolders={detailFolders}
                detailQueue={detailQueue}
                detailVersions={detailVersions}
                selectedQueueIds={selectedQueueIds}
                setSelectedQueueIds={setSelectedQueueIds}
                rightSubView={rightSubView}
                setRightSubView={setRightSubView}
                selectedFolderId={selectedFolderId}
                setSelectedFolderId={setSelectedFolderId}
                newFolderName={newFolderName}
                setNewFolderName={setNewFolderName}
                newFolderParentId={newFolderParentId}
                setNewFolderParentId={setNewFolderParentId}
                renamingFolderId={renamingFolderId}
                setRenamingFolderId={setRenamingFolderId}
                renamingFolderValue={renamingFolderValue}
                setRenamingFolderValue={setRenamingFolderValue}
                isDraggingDirect={isDraggingDirect}
                setIsDraggingDirect={setIsDraggingDirect}
                isUploadingDirect={isUploadingDirect}
                directFileRef={directFileRef}
                folderParentOptions={folderParentOptions}
                visibleVersionsInRightPanel={visibleVersionsInRightPanel}
                handleDirectPmUpload={handleDirectPmUpload}
                handleDiscardQueueItem={handleDiscardQueueItem}
                openPublishForItems={openPublishForItems}
                handleCreateFolder={handleCreateFolder}
                handleRenameFolder={handleRenameFolder}
                handlePublicationAction={handlePublicationAction}
                setRepublishTarget={setRepublishTarget}
                setRepublishDesc={setRepublishDesc}
                setRepublishExpiry={setRepublishExpiry}
                setPreviewTarget={setPreviewTarget}
              />
            )}

            {clientTab === 'movimientos' && (
              <PmCompanyMovementsTab
                detailCompany={detailCompany}
                periodFilter={periodFilter}
                setPeriodFilter={setPeriodFilter}
                movementFilter={movementFilter}
                setMovementFilter={setMovementFilter}
                partyFilter={partyFilter}
                setPartyFilter={setPartyFilter}
                filteredMovements={filteredMovements}
                periodLabel={periodLabel}
              />
            )}

            {clientTab === 'ficha' && (
              <PmCompanyProfileTab
                detailCompany={detailCompany}
                detailAccount={detailAccount}
                detailEmailLogs={detailEmailLogs}
                fichaForm={fichaForm}
                setFichaForm={setFichaForm}
                interlocutorForm={interlocutorForm}
                setInterlocutorForm={setInterlocutorForm}
                directPasswordInput={directPasswordInput}
                setDirectPasswordInput={setDirectPasswordInput}
                lastDirectCredentials={lastDirectCredentials}
                savingFicha={savingFicha}
                lastInviteUrl={lastInviteUrl}
                handleSaveFicha={handleSaveFicha}
                handleAccountToggleStatus={handleAccountToggleStatus}
              />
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
          <PmRepublishModal
            republishTarget={republishTarget}
            republishDesc={republishDesc}
            setRepublishDesc={setRepublishDesc}
            republishExpiry={republishExpiry}
            setRepublishExpiry={setRepublishExpiry}
            setRepublishTarget={setRepublishTarget}
            handlePublicationAction={handlePublicationAction}
          />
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


      {(topView === 'clients' || topView === 'pending') && (
        <PmPortfolioView
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          clientsViewMode={clientsViewMode}
          onChangeClientsViewMode={handleChangeClientsViewMode}
          loadingGlobal={loadingGlobal}
          filteredPortfolio={filteredPortfolio}
          topView={topView}
          totalPortfolioCount={portfolio.length}
          onShowAllClients={() => setTopView('clients')}
          setSelectedCompanyId={setSelectedCompanyId}
        />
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

