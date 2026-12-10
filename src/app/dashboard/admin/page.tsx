'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { confirmDialog, flagAccessDenied, friendlyError, notify } from '@/lib/feedback';
import { MOCK_PROFILES } from '@/lib/mock-data';
import type { Profile, ProfileStatus, UserRole } from '@/types/database';
import { isSuperAdminEmail, SUPER_ADMIN_EMAIL } from '@/lib/admin-identity';
import {
  Activity,
  Briefcase,
  RefreshCw,
  Server,
  Shield,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type { AdminTab, CreateUserPreset, OtpResetModalData } from '@/components/admin/admin-shared';

function AdminTabLoader() {
  return (
    <div className="bg-white border border-[#D8CFF0] rounded-2xl p-12 text-center text-xs font-bold text-[#4A4A4A]">
      Cargando módulo de administración...
    </div>
  );
}

const AdminUsersTab = dynamic(
  () => import('@/components/admin/admin-users-tab').then((mod) => mod.AdminUsersTab),
  { loading: () => <AdminTabLoader /> }
);
const AdminCreateUserTab = dynamic(
  () => import('@/components/admin/admin-create-user-tab').then((mod) => mod.AdminCreateUserTab),
  { loading: () => <AdminTabLoader /> }
);
const AdminAuditTab = dynamic(
  () => import('@/components/admin/admin-audit-tab').then((mod) => mod.AdminAuditTab),
  { loading: () => <AdminTabLoader /> }
);
const AdminHealthTab = dynamic(
  () => import('@/components/admin/admin-health-tab').then((mod) => mod.AdminHealthTab),
  { loading: () => <AdminTabLoader /> }
);
const AdminEditUserModal = dynamic(
  () => import('@/components/admin/admin-edit-user-modal').then((mod) => mod.AdminEditUserModal),
  { ssr: false }
);
const AdminOtpResetModal = dynamic(
  () => import('@/components/admin/admin-otp-reset-modal').then((mod) => mod.AdminOtpResetModal),
  { ssr: false }
);

export default function SuperAdminDashboardPage() {
  const router = useRouter();
  const { user, isLoading: authLoading, isSupabaseConnected } = useAuth();

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProfileStatus>('all');
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [createPreset, setCreatePreset] = useState<CreateUserPreset | null>(null);
  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [resetModalData, setResetModalData] = useState<OtpResetModalData | null>(null);
  const [isResettingId, setIsResettingId] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        router.replace('/login');
      } else if (user.role !== 'admin' && !isSuperAdminEmail(user.email)) {
        flagAccessDenied('La Subcapa Super Admin es exclusiva del Super Administrador.');
        router.replace(user.role === 'coordinator' ? '/dashboard/coordinator' : '/dashboard/employee');
      }
    }
  }, [user, authLoading, router]);

  // Cargar todos los perfiles de usuario
  const loadProfiles = async () => {
    setIsLoading(true);

    if (isSupabaseConnected) {
      try {
        const res = await fetch('/api/data/profiles', { cache: 'no-store' });
        const json = await res.json();

        if (res.ok && json?.success && Array.isArray(json.profiles)) {
          // Sanitización estricta: la cuenta maestra Super Admin SIEMPRE es rol 'admin' y NUNCA 'coordinator'
          const sanitized = (json.profiles as Profile[]).map((p) => {
            if (isSuperAdminEmail(p.email)) {
              return {
                ...p,
                role: 'admin' as UserRole,
                status: 'active' as ProfileStatus,
              };
            }
            return p;
          });

          setProfiles(sanitized);
          setIsLoading(false);
          return;
        }
      } catch (e) {
        console.warn('Error al cargar perfiles desde servidor:', e);
      }
    }

    // Fallback Local Storage y Mock Data
    let combined = [...MOCK_PROFILES];

    // Incluir cuenta super admin fija si no está
    if (!combined.some((p) => isSuperAdminEmail(p.email))) {
      combined.unshift({
        id: '00000000-0000-0000-0000-000000000001',
        full_name: 'Super Administrador',
        email: SUPER_ADMIN_EMAIL,
        role: 'admin',
        status: 'active',
        department: 'Sistemas & Seguridad',
        created_at: '2026-01-01T00:00:00Z',
      });
    }

    try {
      const storedPending = localStorage.getItem('bug_clockify_pending_users');
      if (storedPending) {
        const parsed = JSON.parse(storedPending) as Profile[];
        parsed.forEach((p) => {
          const idx = combined.findIndex((existing) => existing.id === p.id || existing.email.toLowerCase() === p.email.toLowerCase());
          if (idx >= 0) {
            combined[idx] = p;
          } else {
            combined.push(p);
          }
        });
      }

      const storedCustom = localStorage.getItem('bug_clockify_custom_profiles');
      if (storedCustom) {
        const parsed = JSON.parse(storedCustom) as Profile[];
        parsed.forEach((p) => {
          const idx = combined.findIndex((existing) => existing.id === p.id || existing.email.toLowerCase() === p.email.toLowerCase());
          if (idx >= 0) {
            combined[idx] = p;
          } else {
            combined.push(p);
          }
        });
      }
    } catch (e) {
      console.error('Error leyendo usuarios de localStorage:', e);
    }

    // Asegurar que la cuenta de Super Admin en combined sea estrictamente 'admin'
    combined = combined.map((p) => {
      if (isSuperAdminEmail(p.email)) {
        return { ...p, role: 'admin' as UserRole, status: 'active' as ProfileStatus };
      }
      return p;
    });

    setProfiles(combined);
    setIsLoading(false);
  };

  useEffect(() => {
    if (user?.role === 'admin' || isSuperAdminEmail(user?.email)) {
      loadProfiles();
    }
  }, [user, isSupabaseConnected]);

  // Cambio rápido de estado (Activar / Reactivar cuenta)
  const handleQuickStatusChange = async (profileId: string, newStatus: ProfileStatus) => {
    const target = profiles.find((p) => p.id === profileId);
    if (!target) return;

    const updated: Profile = { ...target, status: newStatus };

    if (isSupabaseConnected) {
      try {
        await fetch('/api/data/profiles', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: profileId, updates: { status: newStatus } }),
        });
      } catch (e) {
        console.error('Error actualizando estado en servidor:', e);
      }
    }

    try {
      const custom = JSON.parse(localStorage.getItem('bug_clockify_custom_profiles') || '[]') as Profile[];
      const idx = custom.findIndex((p) => p.id === profileId);
      if (idx >= 0) custom[idx].status = newStatus;
      else custom.push(updated);
      localStorage.setItem('bug_clockify_custom_profiles', JSON.stringify(custom));

      const pending = JSON.parse(localStorage.getItem('bug_clockify_pending_users') || '[]') as Profile[];
      const pIdx = pending.findIndex((p) => p.id === profileId);
      if (pIdx >= 0) pending[pIdx].status = newStatus;
      localStorage.setItem('bug_clockify_pending_users', JSON.stringify(pending));
    } catch (e) {
      console.error(e);
    }

    setProfiles((prev) => prev.map((p) => (p.id === profileId ? updated : p)));
    notify(`Estado cambiado a ${newStatus} para ${target.full_name}.`, { type: 'success' });
  };

  // Cambio rápido de rol (Nombrar Coordinador de Turno / Pasar a Empleado)
  const handleQuickRoleChange = async (profileId: string, newRole: UserRole) => {
    const target = profiles.find((p) => p.id === profileId);
    if (!target) return;
    if (isSuperAdminEmail(target.email)) {
      notify('La cuenta maestra de Super Administrador no puede cambiar de rol.', { type: 'warning' });
      return;
    }

    const updated: Profile = { ...target, role: newRole };

    if (isSupabaseConnected) {
      try {
        await fetch('/api/data/profiles', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: profileId, updates: { role: newRole } }),
        });
      } catch (e) {
        console.error('Error actualizando rol en servidor:', e);
      }
    }

    try {
      const custom = JSON.parse(localStorage.getItem('bug_clockify_custom_profiles') || '[]') as Profile[];
      const idx = custom.findIndex((p) => p.id === profileId);
      if (idx >= 0) custom[idx].role = newRole;
      else custom.push(updated);
      localStorage.setItem('bug_clockify_custom_profiles', JSON.stringify(custom));
    } catch (e) {
      console.error(e);
    }

    setProfiles((prev) => prev.map((p) => (p.id === profileId ? updated : p)));
    const roleLabel = newRole === 'coordinator' ? 'Coordinador/a de Turno' : 'Empleado';
    notify(`Rol actualizado: ${target.full_name} ahora es ${roleLabel}.`, { type: 'success' });
  };

  // Eliminar cuenta con confirmación de seguridad
  const handleDeleteUser = async (profileId: string, profileEmail: string) => {
    if (isSuperAdminEmail(profileEmail)) {
      notify('No es posible eliminar la cuenta principal de Super Administrador.', { type: 'warning' });
      return;
    }

    const ok = await confirmDialog({
      title: `¿Eliminar la cuenta de ${profileEmail}?`,
      message: 'Se eliminará de forma permanente del sistema IaiaHub y se revocarán todos sus accesos.',
      confirmLabel: 'Eliminar cuenta',
      danger: true,
    });
    if (!ok) return;

    if (isSupabaseConnected) {
      try {
        await fetch(`/api/data/profiles?id=${encodeURIComponent(profileId)}`, { method: 'DELETE' });
      } catch (e) {
        console.error('Error al eliminar en servidor:', e);
      }
    }

    try {
      const custom = JSON.parse(localStorage.getItem('bug_clockify_custom_profiles') || '[]') as Profile[];
      localStorage.setItem('bug_clockify_custom_profiles', JSON.stringify(custom.filter((p) => p.id !== profileId)));

      const pending = JSON.parse(localStorage.getItem('bug_clockify_pending_users') || '[]') as Profile[];
      localStorage.setItem('bug_clockify_pending_users', JSON.stringify(pending.filter((p) => p.id !== profileId)));
    } catch (e) {
      console.error(e);
    }

    setProfiles((prev) => prev.filter((p) => p.id !== profileId));
    notify(`Cuenta de ${profileEmail} eliminada correctamente.`, { type: 'success' });
  };

  // Copiar al portapapeles
  const handleCopyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  // Resetear contraseña de usuario generando clave temporal de un solo uso (OTP)
  const handleResetUserPassword = async (targetProfile: Profile) => {
    if (isSuperAdminEmail(targetProfile.email)) {
      notify('No se puede resetear la cuenta maestra de Super Administrador con OTP.', { type: 'warning' });
      return;
    }

    const ok = await confirmDialog({
      title: `Resetear contraseña de ${targetProfile.full_name}`,
      message: `Se generará una contraseña temporal de un solo uso para ${targetProfile.email} y se configurará en la base de datos como pendiente de reinicio (password_configured = false). En cuanto inicie sesión con esa cuenta se habilitará automáticamente la ventana de reinicio obligatorio.`,
      confirmLabel: 'Generar Clave de un Solo Uso',
      danger: false,
    });
    if (!ok) return;

    setIsResettingId(targetProfile.id);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'admin_reset',
          email: targetProfile.email,
          userId: targetProfile.id,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setResetModalData({
          email: targetProfile.email,
          fullName: targetProfile.full_name,
          tempPassword: data.tempPassword,
        });
        try {
          localStorage.removeItem(`bug_pwd_configured_${targetProfile.email.toLowerCase()}`);
        } catch {}
        notify('Contraseña temporal generada con éxito.', { type: 'success' });
        await loadProfiles();
      } else {
        notify(data.error || 'Error al resetear contraseña.', { type: 'error' });
      }
    } catch {
      notify('Error de red al conectar con el servicio de reseteo.', { type: 'error' });
    } finally {
      setIsResettingId(null);
    }
  };

  // Perfiles filtrados con asignación de rol estricta (Super Admin nunca es coordinador)
  const filteredProfiles = useMemo(() => {
    return profiles.filter((p) => {
      const isSuperAdmin = isSuperAdminEmail(p.email);
      const effectiveRole: UserRole = isSuperAdmin ? 'admin' : p.role;

      const matchesSearch =
        p.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.department && p.department.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesRole = roleFilter === 'all' || effectiveRole === roleFilter;
      const matchesStatus = statusFilter === 'all' || (p.status || 'active') === statusFilter;

      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [profiles, searchTerm, roleFilter, statusFilter]);

  // Coordinadores activos de turno (Excluyendo terminantemente al Super Admin)
  const activeCoordinators = useMemo(() => {
    return profiles.filter((p) => 
      p.role === 'coordinator' && 
      (p.status || 'active') === 'active' &&
      !isSuperAdminEmail(p.email)
    );
  }, [profiles]);

  // Contadores métricos precisos por rol real
  const totalCount = profiles.length;
  const coordinatorsCount = activeCoordinators.length;
  const employeesCount = profiles.filter((p) => 
    p.role === 'employee' && 
    (p.status || 'active') === 'active' &&
    !isSuperAdminEmail(p.email)
  ).length;
  const adminCount = profiles.filter((p) => 
    (p.role === 'admin' || isSuperAdminEmail(p.email)) &&
    (p.status || 'active') === 'active'
  ).length;
  const pendingCount = profiles.filter((p) => (p.status || 'active') === 'pending').length;


  return (
    <div className="flex-1 flex flex-col bg-[#F8F6FC] font-sans w-full">
      <main className="page-transition flex-1 w-full max-w-none px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        
        {/* Cabecera Principal del Super Admin */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-[#D8CFF0] p-6 rounded-2xl shadow-xs">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xl bg-[#8E0E75]/10 text-[#8E0E75] text-[11px] font-extrabold uppercase tracking-wider border border-[#8E0E75]/20">
                <ShieldCheck className="h-3.5 w-3.5 text-[#8E0E75]" />
                SUBCAPA MASTER SUPERADMIN
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold text-[#4A4A4A] bg-[#F8F6FC] border border-[#D8CFF0]">
                {user?.email || SUPER_ADMIN_EMAIL}
              </span>
            </div>
            <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#292929]">
              PANEL DE CONTROL <span className="text-[#8E0E75]">SUPER ADMIN</span>
            </h1>
            <p className="text-xs text-[#4A4A4A] font-light max-w-2xl">
              Control técnico total de IaiaHub: gestión y eliminación de usuarios, configuración directa de contraseñas, coordinación dual para jefes de turno y auditoría en tiempo real.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={loadProfiles}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#D8CFF0] bg-[#F8F6FC] hover:bg-white text-xs font-bold uppercase tracking-wider text-[#292929] transition-all cursor-pointer shadow-xs"
              title="Refrescar listado de cuentas"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#8E0E75] ${isLoading ? 'animate-spin' : ''}`} />
              <span>Sincronizar</span>
            </button>
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>{isSupabaseConnected ? 'Base de Datos Conectada' : 'Modo Seguro Local'}</span>
            </div>
          </div>
        </div>

        {/* Tarjetas de Métricas Ejecutivas de Cuentas */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A]">Total Cuentas</span>
              <p className="text-2xl font-extrabold text-[#292929] tabular-nums">{totalCount}</p>
            </div>
            <div className="p-3 bg-[#F8F6FC] text-[#8E0E75] border border-[#D8CFF0] rounded-lg">
              <Users className="h-5 w-5" />
            </div>
          </div>

          <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A]">Coordinadores</span>
              <p className="text-2xl font-extrabold text-[#8E0E75] tabular-nums">{coordinatorsCount}</p>
            </div>
            <div className="p-3 bg-[#8E0E75]/10 text-[#8E0E75] border border-[#8E0E75]/30 rounded-lg">
              <ShieldCheck className="h-5 w-5" />
            </div>
          </div>

          <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A]">Empleados Activos</span>
              <p className="text-2xl font-extrabold text-blue-700 tabular-nums">{employeesCount}</p>
            </div>
            <div className="p-3 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg">
              <Briefcase className="h-5 w-5" />
            </div>
          </div>

          <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A]">Super Admin</span>
                {pendingCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md text-[9px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300">
                    +{pendingCount} en espera
                  </span>
                )}
              </div>
              <p className="text-2xl font-extrabold text-[#8E0E75] tabular-nums">{adminCount}</p>
            </div>
            <div className="p-3 bg-[#8E0E75]/10 text-[#8E0E75] border border-[#8E0E75]/30 rounded-lg">
              <Shield className="h-5 w-5" />
            </div>
          </div>
        </div>

        {/* Barra de Pestañas Principales */}
        <div className="flex border-b border-[#D8CFF0] gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`flex items-center gap-2 px-5 py-3 text-xs uppercase tracking-wider rounded-t-xl transition-all cursor-pointer ${
              activeTab === 'users'
                ? 'bg-[#8E0E75] text-white font-extrabold shadow-sm scale-[1.02]'
                : 'text-[#4A4A4A] font-bold hover:text-[#8E0E75] hover:bg-[#F8F6FC]'
            }`}
          >
            <Users className={`h-4 w-4 ${activeTab === 'users' ? 'text-white' : 'text-[#8E0E75]'}`} />
            <span>Gestión de Cuentas & Turnos ({filteredProfiles.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('create_user')}
            className={`flex items-center gap-2 px-5 py-3 text-xs uppercase tracking-wider rounded-t-xl transition-all cursor-pointer ${
              activeTab === 'create_user'
                ? 'bg-[#8E0E75] text-white font-extrabold shadow-sm scale-[1.02]'
                : 'text-[#4A4A4A] font-bold hover:text-[#8E0E75] hover:bg-[#F8F6FC]'
            }`}
          >
            <UserPlus className={`h-4 w-4 ${activeTab === 'create_user' ? 'text-white' : 'text-[#8E0E75]'}`} />
            <span>Crear Usuario & Contraseñas</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`flex items-center gap-2 px-5 py-3 text-xs uppercase tracking-wider rounded-t-xl transition-all cursor-pointer ${
              activeTab === 'audit'
                ? 'bg-[#8E0E75] text-white font-extrabold shadow-sm scale-[1.02]'
                : 'text-[#4A4A4A] font-bold hover:text-[#8E0E75] hover:bg-[#F8F6FC]'
            }`}
          >
            <Activity className={`h-4 w-4 ${activeTab === 'audit' ? 'text-white' : 'text-[#8E0E75]'}`} />
            <span>Auditoría Global IaiaHub</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('health')}
            className={`flex items-center gap-2 px-5 py-3 text-xs uppercase tracking-wider rounded-t-xl transition-all cursor-pointer ${
              activeTab === 'health'
                ? 'bg-[#8E0E75] text-white font-extrabold shadow-sm scale-[1.02]'
                : 'text-[#4A4A4A] font-bold hover:text-[#8E0E75] hover:bg-[#F8F6FC]'
            }`}
          >
            <Server className={`h-4 w-4 ${activeTab === 'health' ? 'text-white' : 'text-[#8E0E75]'}`} />
            <span>Diagnóstico del Sistema</span>
          </button>
        </div>

        {/* Contenido Dinámico de Pestañas */}
        <div key={activeTab} className="tab-transition space-y-6">
          
          {activeTab === 'users' && (
            <AdminUsersTab
              isLoading={isLoading}
              searchTerm={searchTerm}
              setSearchTerm={setSearchTerm}
              roleFilter={roleFilter}
              setRoleFilter={setRoleFilter}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
              isResettingId={isResettingId}
              filteredProfiles={filteredProfiles}
              activeCoordinators={activeCoordinators}
              handleResetUserPassword={handleResetUserPassword}
              handleOpenEdit={(profile) => setEditingProfile(profile)}
              handleQuickStatusChange={handleQuickStatusChange}
              handleQuickRoleChange={handleQuickRoleChange}
              handleDeleteUser={handleDeleteUser}
              onCreateCoordinator={() => {
                setCreatePreset({
                  role: 'coordinator',
                  department: 'Coordinación & Dirección',
                  key: Date.now(),
                });
                setActiveTab('create_user');
              }}
            />
          )}

          {activeTab === 'create_user' && (
            <AdminCreateUserTab
              isSupabaseConnected={isSupabaseConnected}
              copiedKey={copiedKey}
              handleCopyText={handleCopyText}
              onUserCreated={(newProfile) =>
                setProfiles((prev) => [newProfile, ...prev.filter((p) => p.email.toLowerCase() !== newProfile.email.toLowerCase())])
              }
              preset={createPreset}
            />
          )}

          {activeTab === 'audit' && <AdminAuditTab isSupabaseConnected={isSupabaseConnected} />}

          {activeTab === 'health' && (
            <AdminHealthTab
              isSupabaseConnected={isSupabaseConnected}
              copiedKey={copiedKey}
              handleCopyText={handleCopyText}
            />
          )}
        </div>
      </main>

      {editingProfile && (
        <AdminEditUserModal
          profile={editingProfile}
          isSupabaseConnected={isSupabaseConnected}
          onClose={() => setEditingProfile(null)}
          onSaved={(updatedProfile) =>
            setProfiles((prev) => prev.map((p) => (p.id === updatedProfile.id ? updatedProfile : p)))
          }
        />
      )}

      {resetModalData && (
        <AdminOtpResetModal
          resetModalData={resetModalData}
          copiedKey={copiedKey}
          handleCopyText={handleCopyText}
          onClose={() => setResetModalData(null)}
        />
      )}
    </div>
  );
}
