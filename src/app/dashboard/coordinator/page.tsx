'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useAuth } from '@/context/auth-context';
import { notify, flagAccessDenied } from '@/lib/feedback';
import {
  MOCK_COMPANIES,
  MOCK_PROFILES,
  MOCK_TIME_ENTRIES
} from '@/lib/mock-data';
import { Company, Profile, TimeEntry, ClientType, UserRole, CompanyQuotaActivity } from '@/types/database';
import {
  BarChart3,
  Building2,
  Users,
  ShieldCheck,
  Sliders,
  Clock,
  ArrowRight
} from 'lucide-react';
import { safeSetLocalStorage, safeGetLocalStorage } from '@/lib/utils';
import { ParsedCompanyItem } from '@/lib/company-csv-service';

function TabLoadingFallback({ label }: { label: string }) {
  return (
    <div className="w-full p-10 text-center text-xs font-bold uppercase tracking-wider text-[#8E0E75] bg-white rounded-2xl border-2 border-[#D8CFF0] flex items-center justify-center gap-3">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#D8CFF0] border-t-[#8E0E75]" />
      <span>{label}</span>
    </div>
  );
}

const MonthlyReports = dynamic(
  () => import('@/components/coordinator/monthly-reports').then((m) => m.MonthlyReports),
  { loading: () => <TabLoadingFallback label="Cargando estadísticas e informes..." /> }
);
const CompanyCrud = dynamic(
  () => import('@/components/coordinator/company-crud').then((m) => m.CompanyCrud),
  { loading: () => <TabLoadingFallback label="Cargando gestión de empresas..." /> }
);
const UserManagement = dynamic(
  () => import('@/components/coordinator/user-management').then((m) => m.UserManagement),
  { loading: () => <TabLoadingFallback label="Cargando gestión de usuarios..." /> }
);
const HubPermissionsMatrix = dynamic(
  () => import('@/components/coordinator/hub-permissions-matrix').then((m) => m.HubPermissionsMatrix),
  { loading: () => <TabLoadingFallback label="Cargando matriz de permisos..." /> }
);

export default function CoordinatorDashboardPage() {
  const router = useRouter();
  const { user, isLoading: authLoading, isSupabaseConnected } = useAuth();

  const [activeTab, setActiveTab] = useState<'reports' | 'companies' | 'users' | 'permissions'>('reports');
  const tabsContainerRef = useRef<HTMLDivElement>(null);
  const [pillStyle, setPillStyle] = useState<{ left: number; top: number; width: number; height: number; opacity: number }>({ left: 0, top: 0, width: 0, height: 0, opacity: 0 });
  const [hoveredTab, setHoveredTab] = useState<string | null>(null);

  const targetTab = hoveredTab || activeTab;

  useEffect(() => {
    const updatePill = () => {
      if (!tabsContainerRef.current) return;
      const targetEl = tabsContainerRef.current.querySelector(`[data-tab-id="${targetTab}"]`) as HTMLElement;
      if (targetEl) {
        // top/height para que la pastilla siga a la pestaña aunque la barra salte de línea
        setPillStyle({
          left: targetEl.offsetLeft,
          top: targetEl.offsetTop,
          width: targetEl.offsetWidth,
          height: targetEl.offsetHeight,
          opacity: 1,
        });
      }
    };
    updatePill();
    window.addEventListener('resize', updatePill);
    return () => window.removeEventListener('resize', updatePill);
    // user/authLoading: la barra no existe durante la pantalla de carga; hay que medir al aparecer
  }, [targetTab, activeTab, user, authLoading]);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [employees, setEmployees] = useState<Profile[]>([]);
  const [allEntries, setAllEntries] = useState<TimeEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Protección de ruta: solo Coordinador o Superadmin; Admin (Amo de llaves) va a su Panel de Claves
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        router.replace('/login');
      } else if (user.role !== 'coordinator' && user.role !== 'superadmin') {
        flagAccessDenied(
          user.role === 'admin'
            ? 'El rol Admin (Amo de llaves) está dedicado a claves y cuentas en el Panel Admin.'
            : 'El panel de Coordinación es solo para coordinadores y Superadmin. Te hemos llevado a tu registro de horas.'
        );
        router.replace(user.role === 'admin' ? '/dashboard/admin' : '/dashboard/employee');
      }
    }
  }, [user, authLoading, router]);

  // Cargar todos los datos clasificados por empresa y empleados en paralelo y con caché instantánea
  useEffect(() => {
    if (!user || (user.role !== 'coordinator' && user.role !== 'superadmin')) return;

    // 1. Restaurar instantáneamente de caché local para 0ms de espera
    try {
      const cachedComp = safeGetLocalStorage<Company[] | null>('bug_clockify_cache_companies', null);
      const cachedProf = safeGetLocalStorage<Profile[] | null>('bug_clockify_cache_profiles', null);
      const cachedEntr = safeGetLocalStorage<TimeEntry[] | null>('bug_clockify_cache_entries', null);
      if (cachedComp) setCompanies(cachedComp);
      if (cachedProf) setEmployees(cachedProf);
      if (cachedEntr) setAllEntries(cachedEntr);
      if (cachedComp || cachedProf) setIsLoading(false);
    } catch (e) {
      console.warn('Cache read notice:', e);
    }

    async function loadCoordinatorData() {
      if (isSupabaseConnected) {
        try {
          // Ejecución en paralelo mediante endpoints autenticados de servidor
          const [compRes, profRes, entriesRes] = await Promise.all([
            fetch('/api/data/companies?includeInactive=1', { cache: 'no-store' }).then((r) => r.json()),
            fetch('/api/data/profiles', { cache: 'no-store' }).then((r) => r.json()),
            fetch('/api/data/time-entries?scope=all&limit=2500', { cache: 'no-store' }).then((r) => r.json()),
          ]);

          if (compRes?.success && Array.isArray(compRes.companies) && compRes.companies.length > 0) {
            const localActivitiesMap = safeGetLocalStorage<Record<string, CompanyQuotaActivity[]>>(
              'bug_clockify_company_activities_local',
              {}
            );
            const hydratedCompanies = (compRes.companies as Company[]).map((c) => {
              const hasRemote = Array.isArray(c.quota_activities) && c.quota_activities.length > 0;
              if (!hasRemote && Array.isArray(localActivitiesMap[c.id]) && localActivitiesMap[c.id].length > 0) {
                return { ...c, quota_activities: localActivitiesMap[c.id] };
              }
              return c;
            });
            setCompanies(hydratedCompanies);
            safeSetLocalStorage('bug_clockify_cache_companies', hydratedCompanies);
          }
          if (profRes?.success && Array.isArray(profRes.profiles) && profRes.profiles.length > 0) {
            setEmployees(profRes.profiles as Profile[]);
            safeSetLocalStorage('bug_clockify_cache_profiles', profRes.profiles);
          }
          if (entriesRes?.success && Array.isArray(entriesRes.entries)) {
            setAllEntries(entriesRes.entries as TimeEntry[]);
            // Guardar solo los 300 más recientes en caché para respetar los 5 MB de LocalStorage
            safeSetLocalStorage('bug_clockify_cache_entries', entriesRes.entries, 300);
          }
        } catch (err) {
          console.error('Error cargando datos del servidor, usando fallback:', err);
          setCompanies(MOCK_COMPANIES);
          setEmployees(MOCK_PROFILES);
          setAllEntries(MOCK_TIME_ENTRIES);
        }
      } else {
        // Fallback datos locales sin proyectos
        let allProfiles = [...MOCK_PROFILES];
        try {
          const storedPending = localStorage.getItem('bug_clockify_pending_users');
          if (storedPending) {
            const parsed = JSON.parse(storedPending) as Profile[];
            const existingIds = new Set(allProfiles.map((p) => p.id));
            parsed.forEach((p) => {
              if (!existingIds.has(p.id)) allProfiles.push(p);
            });
          }
        } catch (e) {
          console.error(e);
        }

        setCompanies(MOCK_COMPANIES);
        setEmployees(allProfiles);
        setAllEntries(MOCK_TIME_ENTRIES);
      }

      setIsLoading(false);
    }

    loadCoordinatorData();
  }, [user, isSupabaseConnected]);

  // Manejar creación rápida de empresas (soporta clientes cuota con horas y clientes puntuales)
  const handleCreateCompany = async (
    name: string,
    clientType: ClientType = 'cuota',
    quotaHours: number | null = 15,
    cif?: string,
    contactName?: string,
    contactEmail?: string
  ) => {
    if (isSupabaseConnected) {
      try {
        const res = await fetch('/api/data/companies', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name,
            client_type: clientType,
            monthly_hours_quota: clientType === 'cuota' ? quotaHours : null,
            cif: cif || null,
            contact_name: contactName || null,
            contact_email: contactEmail || null,
          }),
        });
        const json = await res.json();

        if (res.ok && json?.company) {
          const newComp = json.company as Company;
          setCompanies((prev) => {
            const next = [...prev, newComp];
            safeSetLocalStorage('bug_clockify_cache_companies', next);
            return next;
          });
          notify('Empresa creada correctamente.', { type: 'success' });
        } else {
          notify('Error al crear la empresa: ' + (json?.error || res.status), { type: 'error' });
        }
      } catch (err) {
        console.error(err);
        notify('Error al crear la empresa.', { type: 'error' });
      }
    } else {
      const newComp: Company = {
        id: `c_${Date.now()}`,
        name,
        client_type: clientType,
        monthly_hours_quota: clientType === 'cuota' ? quotaHours : null,
        cif: cif || 'B-87654321',
        contact_name: contactName || 'Dirección de Marketing',
        contact_email: contactEmail || 'contacto@empresa.com',
        account_manager: 'Alejandro Ramos',
        is_active: true,
        created_at: new Date().toISOString(),
      };
      setCompanies((prev) => {
        const next = [...prev, newComp];
        safeSetLocalStorage('bug_clockify_cache_companies', next);
        return next;
      });
      notify('Empresa creada (modo local).', { type: 'success' });
    }
  };

  // Manejar aprobación de empleado registrado vía enlace de empresa
  const handleApproveUser = async (id: string) => {
    if (isSupabaseConnected) {
      try {
        const res = await fetch('/api/data/profiles', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, updates: { status: 'active' } }),
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          notify('No se pudo aprobar la cuenta en el servidor: ' + (json?.error || res.status), { type: 'error' });
          return;
        }
      } catch (err) {
        console.error(err);
        notify('Error inesperado al aprobar la cuenta.', { type: 'error' });
        return;
      }
    }

    // Actualizar también en localStorage si estaba guardado allí
    try {
      const stored = localStorage.getItem('bug_clockify_pending_users');
      if (stored) {
        const list = JSON.parse(stored) as Profile[];
        const updated = list.map((u) => (u.id === id ? { ...u, status: 'active' as const } : u));
        localStorage.setItem('bug_clockify_pending_users', JSON.stringify(updated));
      }
    } catch (e) {
      console.error(e);
    }

    setEmployees((prev) => {
      const next = prev.map((u) => (u.id === id ? { ...u, status: 'active' as const } : u));
      safeSetLocalStorage('bug_clockify_cache_profiles', next);
      return next;
    });
    notify('Empleado aprobado y activado con éxito. Ya puede iniciar sesión.', { type: 'success' });
  };

  // Manejar rechazo de solicitud de empleado
  const handleRejectUser = async (id: string) => {
    if (isSupabaseConnected) {
      try {
        const res = await fetch(`/api/data/profiles?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          notify(errJson?.error || 'No se pudo rechazar y eliminar la solicitud.', { type: 'error' });
          return;
        }
      } catch (err) {
        console.error(err);
        notify('Error de conexión al rechazar la solicitud.', { type: 'error' });
        return;
      }
    }

    try {
      const stored = localStorage.getItem('bug_clockify_pending_users');
      if (stored) {
        const list = JSON.parse(stored) as Profile[];
        const filtered = list.filter((u) => u.id !== id);
        localStorage.setItem('bug_clockify_pending_users', JSON.stringify(filtered));
      }
    } catch (e) {
      console.error(e);
    }

    setEmployees((prev) => {
      const next = prev.filter((u) => u.id !== id);
      safeSetLocalStorage('bug_clockify_cache_profiles', next);
      return next;
    });
    notify('Solicitud rechazada y eliminada.', { type: 'info' });
  };

  // Manejar eliminación de usuario
  const handleDeleteUser = async (id: string) => {
    if (isSupabaseConnected) {
      try {
        const res = await fetch(`/api/data/profiles?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          notify(errJson?.error || 'No se pudo eliminar la cuenta de usuario.', { type: 'error' });
          return;
        }
      } catch (err) {
        console.error(err);
        notify('Error de conexión al eliminar la cuenta.', { type: 'error' });
        return;
      }
    }
    setEmployees((prev) => {
      const next = prev.filter((u) => u.id !== id);
      safeSetLocalStorage('bug_clockify_cache_profiles', next);
      return next;
    });
    notify('Cuenta eliminada correctamente.', { type: 'success' });
  };

  // Manejar toggle de estado de empresa (activar/archivar)
  const handleToggleCompanyStatus = async (id: string, currentStatus: boolean) => {
    const nextStatus = !currentStatus;
    if (isSupabaseConnected) {
      try {
        const res = await fetch('/api/data/companies', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, updates: { is_active: nextStatus } }),
        });

        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          notify('No se pudo actualizar el estado de la empresa: ' + (json?.error || res.status), { type: 'error' });
          return;
        }
      } catch (err) {
        console.error(err);
        notify('Error inesperado al actualizar el estado de la empresa.', { type: 'error' });
        return;
      }
    }
    setCompanies((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, is_active: nextStatus } : c));
      safeSetLocalStorage('bug_clockify_cache_companies', next);
      return next;
    });
    notify(
      nextStatus
        ? 'Empresa reactivada. Ya aparece en Activos.'
        : 'Empresa archivada. Puedes consultarla o reactivarla en el filtro Archivados.',
      { type: 'success' }
    );
  };

  // Manejar edición de empresa desde el panel de coordinadora
  const handleUpdateCompany = async (
    id: string,
    updates: {
      name: string;
      client_type: ClientType;
      monthly_hours_quota: number | null;
      cif?: string | null;
      contact_name?: string | null;
      contact_email?: string | null;
      is_active?: boolean;
      logo_url?: string | null;
      quota_activities?: CompanyQuotaActivity[];
    }
  ) => {
    const persistLocalActivitiesFallback = (companyId: string, list?: CompanyQuotaActivity[]) => {
      if (list === undefined) return;
      const map = safeGetLocalStorage<Record<string, CompanyQuotaActivity[]>>(
        'bug_clockify_company_activities_local',
        {}
      );
      map[companyId] = list;
      safeSetLocalStorage('bug_clockify_company_activities_local', map);
    };

    const syncCompanyLocally = (updated: Company) => {
      persistLocalActivitiesFallback(id, updated.quota_activities || undefined);
      setCompanies((prev) => {
        const next = prev.map((c) => (c.id === id ? updated : c));
        safeSetLocalStorage('bug_clockify_cache_companies', next);
        return next;
      });
      setAllEntries((prev) =>
        prev.map((e) =>
          e.company_id === id
            ? { ...e, company: { ...(e.company || {}), ...updated } as Company }
            : e
        )
      );
      try {
        if (localStorage.getItem('bug_clockify_active_company_id') === id) {
          localStorage.setItem('bug_clockify_active_company_obj', JSON.stringify(updated));
        }
        window.dispatchEvent(new CustomEvent('bug-company-updated', { detail: updated }));
      } catch { }
    };

    if (isSupabaseConnected) {
      try {
        const res = await fetch('/api/data/companies', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id,
            updates: {
              name: updates.name,
              client_type: updates.client_type,
              monthly_hours_quota: updates.client_type === 'cuota' ? updates.monthly_hours_quota : null,
              cif: updates.cif || null,
              contact_name: updates.contact_name || null,
              contact_email: updates.contact_email || null,
              ...(typeof updates.is_active === 'boolean' ? { is_active: updates.is_active } : {}),
              ...(updates.logo_url !== undefined ? { logo_url: updates.logo_url || null } : {}),
              ...(updates.quota_activities !== undefined
                ? { quota_activities: updates.quota_activities }
                : {}),
            },
          }),
        });
        const json = await res.json();

        if (!res.ok || !json?.company) {
          notify('Error al guardar cambios: ' + (json?.error || res.status), { type: 'error' });
          return;
        }

        const missingLogoColumn = Boolean(json.missingLogoColumn);
        const missingQuotaActivitiesColumn = Boolean(json.missingQuotaActivitiesColumn);
        const updated: Company = {
          ...(json.company as Company),
          ...(missingLogoColumn ? { logo_url: updates.logo_url ?? undefined } : {}),
          ...(missingQuotaActivitiesColumn
            ? { quota_activities: updates.quota_activities ?? [] }
            : {}),
        };
        syncCompanyLocally(updated);

        if (missingQuotaActivitiesColumn) {
          notify(
            'Actividades guardadas en local. Ejecuta migration_company_quota_activities.sql en Supabase para guardarlas en la nube.',
            { type: 'warning' }
          );
        } else if (missingLogoColumn) {
          notify('Cambios guardados. Ejecuta migration_company_logo.sql en Supabase para guardar el logo en la nube.', {
            type: 'warning',
          });
        } else {
          notify('Empresa actualizada correctamente.', { type: 'success' });
        }
      } catch (err) {
        console.error('Excepción al actualizar empresa:', err);
        notify('Error inesperado al actualizar la empresa.', { type: 'error' });
      }
    } else {
      const existing = companies.find((c) => c.id === id);
      const updated: Company = {
        ...(existing || ({ id, created_at: new Date().toISOString() } as Company)),
        name: updates.name,
        client_type: updates.client_type,
        monthly_hours_quota: updates.client_type === 'cuota' ? updates.monthly_hours_quota : null,
        cif: updates.cif ?? existing?.cif,
        contact_name: updates.contact_name ?? existing?.contact_name,
        contact_email: updates.contact_email ?? existing?.contact_email,
        is_active: typeof updates.is_active === 'boolean' ? updates.is_active : (existing?.is_active ?? true),
        ...(updates.logo_url !== undefined ? { logo_url: updates.logo_url || undefined } : {}),
        ...(updates.quota_activities !== undefined
          ? { quota_activities: updates.quota_activities }
          : {}),
      };
      syncCompanyLocally(updated);
      notify('Empresa actualizada (modo local).', { type: 'success' });
    }
  };

  // Manejar eliminación definitiva de empresa (incluye borrado de todas sus horas registradas tras doble confirmación)
  const handleDeleteCompany = async (id: string) => {
    if (isSupabaseConnected) {
      try {
        const res = await fetch(`/api/data/companies?id=${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          notify('Error al eliminar la empresa: ' + (json?.error || res.status), { type: 'error' });
          return;
        }
      } catch (err) {
        console.error('Excepción al eliminar empresa:', err);
        notify('Error inesperado al eliminar la empresa.', { type: 'error' });
        return;
      }
    }

    setCompanies((prev) => {
      const next = prev.filter((c) => c.id !== id);
      safeSetLocalStorage('bug_clockify_cache_companies', next);
      return next;
    });
    setAllEntries((prev) => prev.filter((e) => e.company_id !== id));

    try {
      if (user?.id) {
        const cacheKey = `bug_clockify_cache_entries_${user.id}`;
        const localEntries = safeGetLocalStorage<TimeEntry[] | null>(cacheKey, null);
        if (localEntries) {
          safeSetLocalStorage(
            cacheKey,
            localEntries.filter((e) => e.company_id !== id),
            200
          );
        }
      }
      if (localStorage.getItem('bug_clockify_active_company_id') === id) {
        localStorage.removeItem('bug_clockify_active_company_id');
        localStorage.removeItem('bug_clockify_active_company_obj');
      }
    } catch { }

    notify('Empresa y todas sus horas asociadas eliminadas definitivamente.', { type: 'success' });
  };

  // Manejar importación masiva de empresas desde archivo CSV
  const handleBatchImportCompanies = async (
    importedCompanies: ParsedCompanyItem[],
    replaceAll: boolean
  ) => {
    if (importedCompanies.length === 0) return;

    if (isSupabaseConnected) {
      try {
        const res = await fetch('/api/data/companies', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'batch_import',
            companies: importedCompanies,
            replaceAll,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json?.success) {
          notify('Error al sincronizar empresas: ' + (json?.error || res.status), { type: 'error' });
          return;
        }

        if (Array.isArray(json.companies)) {
          setCompanies(json.companies as Company[]);
          safeSetLocalStorage('bug_clockify_cache_companies', json.companies);
        }
        notify(`Importación completada: ${importedCompanies.length} empresas procesadas con éxito.`, { type: 'success' });
      } catch (err) {
        console.error('Error en handleBatchImportCompanies:', err);
        notify('Ocurrió un error al sincronizar las empresas con la base de datos.', { type: 'error' });
      }
    } else {
      // Modo local
      setCompanies((prev) => {
        let baseList = replaceAll ? [] : [...prev];
        const byName = new Map<string, Company>();
        baseList.forEach((c) => byName.set(c.name.trim().toLowerCase(), c));

        importedCompanies.forEach((item) => {
          const key = item.name.trim().toLowerCase();
          const existing = byName.get(key);
          if (existing && !replaceAll) {
            Object.assign(existing, {
              client_type: item.client_type,
              monthly_hours_quota: item.client_type === 'cuota' ? item.monthly_hours_quota : null,
              cif: item.cif ?? existing.cif,
              contact_name: item.contact_name ?? existing.contact_name,
              contact_email: item.contact_email ?? existing.contact_email,
              is_active: item.is_active,
            });
          } else {
            const newComp: Company = {
              id: `c_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
              name: item.name.trim(),
              client_type: item.client_type,
              monthly_hours_quota: item.client_type === 'cuota' ? item.monthly_hours_quota : null,
              cif: item.cif || 'B-87654321',
              contact_name: item.contact_name || 'Contacto Oficial',
              contact_email: item.contact_email || 'contacto@empresa.com',
              account_manager: item.account_manager || 'Alejandro Ramos',
              is_active: item.is_active,
              created_at: new Date().toISOString(),
            };
            byName.set(key, newComp);
          }
        });

        const next = Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
        safeSetLocalStorage('bug_clockify_cache_companies', next);
        return next;
      });
      notify(`Importación completada (modo local): ${importedCompanies.length} empresas procesadas.`, { type: 'success' });
    }
  };

  if (authLoading || !user || (user.role !== 'coordinator' && user.role !== 'superadmin')) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F5F7]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#D8CFF0] border-t-[#8E0E75]" />
          <p className="text-xs font-bold uppercase tracking-wider text-[#292929]">
            Verificando permisos de coordinación...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-[#F4F5F7] w-full font-sans min-w-0 max-w-full overflow-x-hidden">
      {/* Contenedor Líquido a Pantalla Completa con Animación de Entrada */}
      <main className="flex-1 w-full max-w-full px-3 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 sm:space-y-6 page-transition min-w-0 overflow-x-hidden">
        {/* Cabecera del Panel Líquida con Degradado Sedoso y Relieve Fino */}
        <div className="w-full rounded-2xl bg-gradient-to-r from-white/95 via-[#F8F6FC]/90 to-white/80 border-2 border-[#D0C4EB] p-4 sm:p-5 shadow-sm flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0 flex-1">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#292929] flex items-center gap-2.5">
                <BarChart3 className="h-6 w-6 text-[#8E0E75] shrink-0" />
                <span>Panel de <span className="text-[#8E0E75]">Coordinación</span></span>
              </h1>
              <p className="text-xs sm:text-sm text-[#4A4A4A] mt-0.5">
                Control de cuotas pactadas, estadísticas profesionales, gestión de clientes y altas de usuarios
              </p>
            </div>

            {/* Acceso directo a Registro de Horas Clientes (DM-05 Rol Dual Perpetuo) */}
            <Link
              href="/dashboard/employee"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border-2 border-[#D8CFF0] hover:border-[#8E0E75] hover:bg-[#F8F6FC] text-[#8E0E75] text-xs sm:text-sm font-extrabold shadow-2xs hover:shadow-sm transition-all cursor-pointer shrink-0 self-start 2xl:self-auto"
              title="Ir a registro de horas clientes"
            >
              <Clock className="h-4 w-4 text-[#8E0E75]" />
              <span>Registro de Horas Clientes</span>
              <ArrowRight className="h-3.5 w-3.5 text-[#8E0E75]" />
            </Link>
          </div>

          {/* Navegación por Pestañas con Pastilla Morada Deslizante Fluida */}
          <div
            ref={tabsContainerRef}
            onMouseLeave={() => setHoveredTab(null)}
            className="relative flex items-center flex-wrap sm:flex-nowrap overflow-x-auto max-w-full rounded-2xl bg-[#F8F6FC] p-1.5 border-2 border-[#D8CFF0] text-xs font-bold gap-1 sm:gap-1.5 shadow-2xs select-none no-scrollbar shrink-0"
          >
            {/* Pastilla morada que se desliza con física fluida */}
            <div
              className="absolute rounded-xl bg-[#8E0E75] shadow-md shadow-[#8E0E75]/35 pointer-events-none transition-all duration-300 ease-[cubic-bezier(0.25,1,0.5,1)]"
              style={{
                left: `${pillStyle.left}px`,
                width: `${pillStyle.width}px`,
                top: `${pillStyle.top}px`,
                height: `${pillStyle.height}px`,
                opacity: pillStyle.opacity,
              }}
            />

            <button
              type="button"
              data-tab-id="reports"
              onClick={() => setActiveTab('reports')}
              onMouseEnter={() => setHoveredTab('reports')}
              className={`relative z-10 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl uppercase tracking-tight text-xs font-extrabold transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 ${targetTab === 'reports'
                ? 'text-white'
                : 'text-[#4A4A4A] hover:text-[#8E0E75]'
                }`}
            >
              <BarChart3 className={`h-4 w-4 shrink-0 transition-transform ${targetTab === 'reports' ? 'scale-110 text-white' : 'text-[#8E0E75]'}`} />
              <span>Estadísticas e Informes</span>
            </button>

            <button
              type="button"
              data-tab-id="companies"
              onClick={() => setActiveTab('companies')}
              onMouseEnter={() => setHoveredTab('companies')}
              className={`relative z-10 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl uppercase tracking-tight text-xs font-extrabold transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 ${targetTab === 'companies'
                ? 'text-white'
                : 'text-[#4A4A4A] hover:text-[#8E0E75]'
                }`}
            >
              <Building2 className={`h-4 w-4 shrink-0 transition-transform ${targetTab === 'companies' ? 'scale-110 text-white' : 'text-[#8E0E75]'}`} />
              <span>Gestión de Empresas</span>
            </button>

            <button
              type="button"
              data-tab-id="users"
              onClick={() => setActiveTab('users')}
              onMouseEnter={() => setHoveredTab('users')}
              className={`relative z-10 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl uppercase tracking-tight text-xs font-extrabold transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 ${targetTab === 'users'
                ? 'text-white'
                : 'text-[#4A4A4A] hover:text-[#8E0E75]'
                }`}
            >
              <Users className={`h-4 w-4 shrink-0 transition-transform ${targetTab === 'users' ? 'scale-110 text-white' : 'text-[#8E0E75]'}`} />
              <span>Gestión de Usuarios</span>
            </button>

            <button
              type="button"
              data-tab-id="permissions"
              onClick={() => setActiveTab('permissions')}
              onMouseEnter={() => setHoveredTab('permissions')}
              className={`relative z-10 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl uppercase tracking-tight text-xs font-extrabold transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 ${targetTab === 'permissions'
                ? 'text-white'
                : 'text-[#4A4A4A] hover:text-[#8E0E75]'
                }`}
            >
              <ShieldCheck className={`h-4 w-4 shrink-0 transition-transform ${targetTab === 'permissions' ? 'scale-110 text-white' : 'text-[#8E0E75]'}`} />
              <span>Permisos del HUB</span>
            </button>
          </div>
        </div>

        {/* Contenido según la pestaña activa con transición animada suave */}
        <div key={activeTab} className="tab-transition">
          {isLoading ? (
            <div className="w-full p-12 text-center text-sm text-[#4A4A4A] bg-white rounded-2xl border border-[#D8CFF0]">
              Cargando datos del panel de coordinador...
            </div>
          ) : activeTab === 'reports' ? (
            <MonthlyReports
              entries={allEntries}
              companies={companies}
              employees={employees}
            />
          ) : activeTab === 'companies' ? (
            <CompanyCrud
              companies={companies}
              entries={allEntries}
              onCreateCompany={handleCreateCompany}
              onUpdateCompany={handleUpdateCompany}
              onBatchImportCompanies={handleBatchImportCompanies}
              onToggleCompanyStatus={handleToggleCompanyStatus}
              onDeleteCompany={handleDeleteCompany}
            />
          ) : activeTab === 'users' ? (
            <UserManagement
              employees={employees}
              entries={allEntries}
              currentUserId={user?.id}
              currentUserRole={user?.role}
              onApproveUser={handleApproveUser}
              onRejectUser={handleRejectUser}
              onDeleteUser={handleDeleteUser}
            />
          ) : (
            <HubPermissionsMatrix employees={employees} />
          )}
        </div>
      </main>
    </div>
  );
}
