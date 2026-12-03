'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  Search,
  ShieldBan,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { AppSlideTabs } from '@/components/ui/app-slide-tabs';
import { CompanyLogo } from '@/components/ui/company-logo';
import { notify } from '@/lib/feedback';
import { ClientAreaCompany } from '@/types/client-area';
import { formatMadridCompact } from '@/lib/client-area/time';

export interface AccessPortfolioItem extends ClientAreaCompany {
  queueCount: number;
  publishedCount: number;
  pendingDownloadCount: number;
  clientUploadsCount: number;
  accountStatus: 'none' | 'invited' | 'active' | 'suspended' | 'revoked';
  accountEmail: string | null;
  accountName: string | null;
  accountJobTitle?: string | null;
  accountPhone?: string | null;
  hasPassword?: boolean;
  lastLoginAt?: string | null;
}

interface ClientAccessManagerProps {
  portfolio: AccessPortfolioItem[];
  onRefresh: () => Promise<void>;
  onOpenCompany: (companyId: string) => void;
}

const SUSPEND_REASONS = [
  'Impago / deuda pendiente',
  'Baja de servicio',
  'Cambio de interlocutor',
  'Motivo de seguridad',
];

export function generateStrongClientPassword(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  const numPart = Array.from(bytes.slice(0, 4), (b) => digits[b % digits.length]).join('');
  const alphaPart = Array.from(bytes.slice(4, 8), (b) => letters[b % letters.length]).join('');
  return `BU-${numPart}${alphaPart}`;
}

export function ClientAccessManager({
  portfolio,
  onRefresh,
  onOpenCompany,
}: ClientAccessManagerProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'none'>('all');

  // Modal Crear / Cambiar clave directa
  const [editTarget, setEditTarget] = useState<AccessPortfolioItem | null>(null);
  const [formEmail, setFormEmail] = useState('');
  const [formName, setFormName] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [showPwd, setShowPwd] = useState(true);
  const [sendEmail, setSendEmail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{
    companyName: string;
    email: string;
    password: string;
    loginUrl: string;
  } | null>(null);

  // Modal Retirar acceso al instante (impagos / baja)
  const [suspendTarget, setSuspendTarget] = useState<AccessPortfolioItem | null>(null);
  const [suspendReason, setSuspendReason] = useState(SUSPEND_REASONS[0]);
  const [suspending, setSuspending] = useState(false);

  const getLinkedEmail = (c: AccessPortfolioItem): string => {
    return (
      c.accountEmail ||
      c.contact_email ||
      c.notifications_email ||
      c.billing_email ||
      ''
    );
  };

  const openPasswordModal = (c: AccessPortfolioItem) => {
    setEditTarget(c);
    setFormEmail(getLinkedEmail(c));
    setFormName(c.accountName || c.contact_name || c.name);
    setFormPassword(generateStrongClientPassword());
    setShowPwd(true);
    setSendEmail(false);
    setCreatedCredentials(null);
  };

  const handleSaveDirectAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    if (!formEmail.trim() || !formEmail.includes('@')) {
      notify('Introduce un correo válido para el acceso del cliente.', { type: 'error' });
      return;
    }
    if (formPassword.trim().length < 8) {
      notify('La contraseña debe tener al menos 8 caracteres (letras y números).', { type: 'error' });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/client-area/pm/company/${encodeURIComponent(editTarget.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          interlocutor: {
            email: formEmail.trim().toLowerCase(),
            full_name: formName.trim() || editTarget.name,
            job_title: editTarget.accountJobTitle || null,
            phone: editTarget.accountPhone || null,
            password: formPassword.trim(),
            sendCredentialsEmail: sendEmail,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notify(data.error || 'No se pudo activar el acceso.', { type: 'error' });
        return;
      }

      const fallbackUrl =
        typeof window !== 'undefined' ? `${window.location.origin}/clientes/login` : '/clientes/login';
      setCreatedCredentials({
        companyName: editTarget.name,
        email: formEmail.trim().toLowerCase(),
        password: formPassword.trim(),
        loginUrl: data.portalLoginUrl || fallbackUrl,
      });

      notify(`Acceso activado al instante para ${editTarget.name}.`, { type: 'success' });
      await onRefresh();
    } catch {
      notify('Error de conexión guardando las credenciales.', { type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmSuspend = async () => {
    if (!suspendTarget) return;
    setSuspending(true);
    try {
      const res = await fetch(`/api/client-area/pm/company/${encodeURIComponent(suspendTarget.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountAction: 'suspend',
          suspendReason: suspendReason.trim() || 'Retirada manual de acceso',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        notify(data.error || 'No se pudo retirar el acceso.', { type: 'error' });
        return;
      }
      notify(
        `Acceso retirado instantáneamente a ${suspendTarget.name}. Cualquier sesión abierta ha sido revocada.`,
        { type: 'info' }
      );
      setSuspendTarget(null);
      await onRefresh();
    } catch {
      notify('Error de conexión al retirar el acceso.', { type: 'error' });
    } finally {
      setSuspending(false);
    }
  };

  const handleReactivate = async (c: AccessPortfolioItem) => {
    try {
      const res = await fetch(`/api/client-area/pm/company/${encodeURIComponent(c.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountAction: 'reactivate' }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        notify(`Acceso reactivado para ${c.name}.`, { type: 'success' });
        await onRefresh();
      }
    } catch {
      notify('Error reactivando el acceso.', { type: 'error' });
    }
  };

  const copyCredentialsMessage = (creds: NonNullable<typeof createdCredentials>) => {
    const text = [
      `Acceso al Área de Clientes de Brain Up Grup (${creds.companyName})`,
      `Enlace: ${creds.loginUrl}`,
      `Correo: ${creds.email}`,
      `Contraseña: ${creds.password}`,
    ].join('\n');
    navigator.clipboard.writeText(text);
    notify('Credenciales copiadas al portapapeles listas para enviar.', { type: 'success' });
  };

  const counts = useMemo(() => {
    return {
      active: portfolio.filter((p) => p.accountStatus === 'active').length,
      suspended: portfolio.filter((p) => p.accountStatus === 'suspended').length,
      none: portfolio.filter((p) => p.accountStatus === 'none' || p.accountStatus === 'revoked').length,
    };
  }, [portfolio]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return portfolio
      .filter((c) => {
        if (statusFilter === 'active' && c.accountStatus !== 'active') return false;
        if (statusFilter === 'suspended' && c.accountStatus !== 'suspended') return false;
        if (statusFilter === 'none' && !['none', 'revoked', 'invited'].includes(c.accountStatus)) return false;
        if (!q) return true;
        const email = getLinkedEmail(c).toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          c.client_code.toLowerCase().includes(q) ||
          email.includes(q)
        );
      })
      .sort((a, b) => {
        // Primero suspendidos (control) y activos, luego A-Z
        const rank = (s: AccessPortfolioItem['accountStatus']) =>
          s === 'suspended' ? 0 : s === 'active' ? 1 : s === 'invited' ? 2 : 3;
        if (rank(a.accountStatus) !== rank(b.accountStatus)) {
          return rank(a.accountStatus) - rank(b.accountStatus);
        }
        return a.name.localeCompare(b.name, 'es');
      });
  }, [portfolio, search, statusFilter]);

  return (
    <div className="flex-1 min-h-0 h-full bg-white border-2 border-[#D8CFF0] rounded-2xl p-5 shadow-sm flex flex-col gap-4 overflow-hidden">
      {/* Cabecera amplia + KPIs de control de accesos (DM-17) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EAE4F7] shrink-0">
        <div>
          <h2 className="text-xl font-extrabold text-[#191654] flex items-center gap-2">
            <KeyRound className="h-6 w-6 text-[#8E0E75]" />
            Gestión de claves y control de acceso de clientes
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Crea o cambia la contraseña usando el correo vinculado de cada empresa y retira el acceso al instante si es necesario.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm font-extrabold tabular-nums">
          <span className="px-3.5 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            Activos: {counts.active}
          </span>
          <span className="px-3.5 py-1.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
            Retirados: {counts.suspended}
          </span>
          <span className="px-3.5 py-1.5 rounded-full bg-[#F8F6FC] text-slate-700 border border-[#D8CFF0]">
            Sin acceso: {counts.none}
          </span>
        </div>
      </div>

      {/* Buscador y filtro deslizante (AppSlideTabs) */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="relative flex-1 min-w-[260px] max-w-lg">
          <Search className="h-5 w-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar empresa o correo..."
            className="w-full pl-11 pr-4 py-2.5 text-base rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
          />
        </div>

        <AppSlideTabs
          value={statusFilter}
          onChange={(next) => setStatusFilter(next)}
          variant="plum"
          size="md"
          options={[
            { value: 'all', label: `Todas (${portfolio.length})` },
            { value: 'active', label: 'Activos', badge: counts.active, badgeTone: counts.active > 0 ? 'green' : 'neutral' },
            { value: 'suspended', label: 'Retirados', badge: counts.suspended, badgeTone: counts.suspended > 0 ? 'rose' : 'neutral' },
            { value: 'none', label: 'Sin acceso', badge: counts.none, badgeTone: 'neutral' },
          ]}
        />
      </div>

      {/* Tabla amplia y legible con scroll interno confinado (DM-15 + DM-17) */}
      <div className="flex-1 min-h-0 overflow-auto rounded-xl border border-[#EAE4F7]">
        <table className="w-full text-left border-collapse text-base">
          <thead className="bg-[#191654] text-white sticky top-0 z-10">
            <tr className="text-sm font-extrabold uppercase tracking-wide border-b-2 border-[#8E0E75]">
              <th className="px-5 py-3.5">Empresa</th>
              <th className="px-4 py-3.5">Correo de acceso vinculado</th>
              <th className="px-4 py-3.5">Estado</th>
              <th className="px-4 py-3.5">Último acceso</th>
              <th className="px-5 py-3.5 text-right">Control de clave y acceso</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EAE4F7]">
            {filtered.map((c) => {
              const linkedEmail = getLinkedEmail(c);
              const isFromCompanyRecord = !c.accountEmail && Boolean(linkedEmail);
              return (
                <tr
                  key={c.id}
                  className={
                    c.accountStatus === 'suspended'
                      ? 'bg-rose-50/50 hover:bg-rose-50'
                      : 'hover:bg-[#F8F6FC]'
                  }
                >
                  <td className="px-5 py-3.5">
                    <button
                      type="button"
                      onClick={() => onOpenCompany(c.id)}
                      className="flex items-center gap-3.5 text-left group"
                    >
                      <CompanyLogo companyId={c.id} name={c.name} logoUrl={c.logo_url} size="md" />
                      <span className="text-lg font-extrabold text-[#191654] group-hover:text-[#8E0E75] transition-colors">
                        {c.name}
                      </span>
                    </button>
                  </td>

                  <td className="px-4 py-3.5">
                    {linkedEmail ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-semibold text-[#191654]">{linkedEmail}</span>
                        {isFromCompanyRecord && (
                          <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-[#F8F6FC] text-slate-600 border border-[#D8CFF0]">
                            De ficha empresa
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-base text-slate-400 italic">Sin correo asignado</span>
                    )}
                  </td>

                  <td className="px-4 py-3.5 whitespace-nowrap">
                    {c.accountStatus === 'active' && (
                      <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-sm font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        Acceso activo
                      </span>
                    )}
                    {c.accountStatus === 'suspended' && (
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-extrabold bg-rose-100 text-rose-800 border border-rose-300">
                        <ShieldBan className="h-4 w-4" />
                        Acceso retirado
                      </span>
                    )}
                    {c.accountStatus === 'invited' && (
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                        Pendiente de clave
                      </span>
                    )}
                    {(c.accountStatus === 'none' || c.accountStatus === 'revoked') && (
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-bold bg-slate-100 text-slate-600">
                        Sin acceso
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-3.5 whitespace-nowrap text-sm font-medium text-slate-600 tabular-nums">
                    {c.lastLoginAt ? formatMadridCompact(c.lastLoginAt) : '—'}
                  </td>

                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openPasswordModal(c)}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-extrabold transition-colors ${
                          c.accountStatus === 'active'
                            ? 'bg-[#F8F6FC] text-[#191654] border border-[#D8CFF0] hover:bg-[#EAE4F7]'
                            : 'bg-[#8E0E75] text-white hover:bg-[#700B5C]'
                        }`}
                      >
                        <KeyRound className="h-4 w-4" />
                        {c.accountStatus === 'active' ? 'Cambiar clave' : 'Crear clave'}
                      </button>

                      {(c.accountStatus === 'active' || c.accountStatus === 'invited') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSuspendTarget(c);
                            setSuspendReason(SUSPEND_REASONS[0]);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-extrabold bg-rose-600 text-white hover:bg-rose-700 transition-colors"
                        >
                          <ShieldBan className="h-4 w-4" />
                          Retirar acceso
                        </button>
                      )}

                      {c.accountStatus === 'suspended' && (
                        <button
                          type="button"
                          onClick={() => handleReactivate(c)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-extrabold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
                        >
                          <UserCheck className="h-4 w-4" />
                          Reactivar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* MODAL COMPACTO (DM-15 + DM-17): CREAR / ASIGNAR CONTRASEÑA DIRECTA */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-[#191654]/45 backdrop-blur-[2px] flex items-center justify-center p-3">
          <div className="w-full max-w-2xl bg-white rounded-2xl border border-[#D8CFF0] shadow-2xl overflow-hidden">
            <div className="bg-gradient-to-r from-[#191654] to-[#8E0E75] px-5 py-3.5 flex items-center justify-between text-white">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-purple-200">
                  Credenciales directas Área de Clientes
                </p>
                <h3 className="text-lg font-extrabold">
                  {editTarget.accountStatus === 'active' ? 'Cambiar clave de acceso' : 'Crear acceso'} · {editTarget.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-2 rounded-lg bg-white/15 hover:bg-white/25 text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createdCredentials ? (
              <div className="p-5 space-y-4">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                  <div className="flex items-center gap-2 text-emerald-900 font-extrabold text-base">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    Acceso activado al instante para {createdCredentials.companyName}
                  </div>
                  <p className="text-sm text-emerald-800">
                    La contraseña se ha guardado cifrada en la base de datos. Copia estos datos para facilitárselos al cliente:
                  </p>
                  <div className="bg-white rounded-xl border border-emerald-200 p-3.5 space-y-1.5 text-sm font-mono text-[#191654]">
                    <div>
                      <span className="font-sans font-bold text-slate-500">Enlace: </span>
                      {createdCredentials.loginUrl}
                    </div>
                    <div>
                      <span className="font-sans font-bold text-slate-500">Correo: </span>
                      {createdCredentials.email}
                    </div>
                    <div>
                      <span className="font-sans font-bold text-slate-500">Contraseña: </span>
                      <span className="font-extrabold text-[#8E0E75]">{createdCredentials.password}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => copyCredentialsMessage(createdCredentials)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C]"
                  >
                    <Copy className="h-4 w-4" />
                    Copiar credenciales para enviar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditTarget(null)}
                    className="px-4 py-2.5 rounded-xl text-sm font-bold border border-[#D8CFF0] text-[#191654]"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveDirectAccess} className="p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
                  <div className="md:col-span-6">
                    <label className="text-sm font-bold text-[#191654] block mb-1">
                      Correo vinculado del cliente (login)
                    </label>
                    <div className="relative">
                      <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={formEmail}
                        onChange={(e) => setFormEmail(e.target.value)}
                        placeholder="cliente@empresa.com"
                        className="w-full pl-10 pr-3 py-2.5 text-base rounded-xl border border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                      />
                    </div>
                  </div>

                  <div className="md:col-span-6">
                    <label className="text-sm font-bold text-[#191654] block mb-1">
                      Nombre del interlocutor
                    </label>
                    <input
                      type="text"
                      required
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="Ej. Persona de contacto"
                      className="w-full px-3.5 py-2.5 text-base rounded-xl border border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                    />
                  </div>

                  <div className="md:col-span-8">
                    <label className="text-sm font-bold text-[#191654] block mb-1">
                      Contraseña asignada por coordinación (mín. 8 caracteres)
                    </label>
                    <div className="relative">
                      <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPwd ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={formPassword}
                        onChange={(e) => setFormPassword(e.target.value)}
                        className="w-full pl-10 pr-10 py-2.5 text-base font-mono font-bold rounded-xl border border-[#D8CFF0] text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPwd((v) => !v)}
                        title={showPwd ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#191654]"
                      >
                        {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-4 flex items-end">
                    <button
                      type="button"
                      onClick={() => {
                        setFormPassword(generateStrongClientPassword());
                        setShowPwd(true);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-extrabold bg-[#F8F6FC] border border-[#D8CFF0] text-[#8E0E75] hover:bg-[#EAE4F7]"
                    >
                      <Sparkles className="h-4 w-4" />
                      Generar clave
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#EAE4F7]">
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#191654] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendEmail}
                      onChange={(e) => setSendEmail(e.target.checked)}
                      className="h-4 w-4 rounded border-[#D8CFF0] text-[#8E0E75] focus:ring-[#8E0E75]"
                    />
                    Enviar también estas credenciales por correo al cliente
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditTarget(null)}
                      className="px-4 py-2.5 rounded-xl text-sm font-bold border border-[#D8CFF0] text-[#191654]"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] disabled:opacity-40"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      {saving ? 'Activando...' : 'Activar acceso y guardar clave'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* MODAL KILL-SWITCH: RETIRAR ACCESO AL INSTANTE (IMPAGOS / BAJA) */}
      {suspendTarget && (
        <div className="fixed inset-0 z-50 bg-[#191654]/45 backdrop-blur-[2px] flex items-center justify-center p-3">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-rose-200 shadow-2xl overflow-hidden">
            <div className="bg-rose-600 px-5 py-3.5 flex items-center justify-between text-white">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5" />
                <h3 className="text-lg font-extrabold">Retirar acceso al instante</h3>
              </div>
              <button type="button" onClick={() => setSuspendTarget(null)} className="text-white/80 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                Vas a retirar el acceso del Área de Clientes a{' '}
                <strong className="text-[#191654]">{suspendTarget.name}</strong> ({suspendTarget.accountEmail}). Su
                sesión quedará cerrada <strong>al instante</strong> y no podrá ver ni descargar ningún archivo hasta que
                lo reactives.
              </p>

              <div className="space-y-2">
                <label className="text-sm font-bold text-[#191654] block">Motivo interno (auditoría):</label>
                <div className="flex flex-wrap gap-2">
                  {SUSPEND_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setSuspendReason(r)}
                      className={`px-3 py-1.5 rounded-xl text-sm font-bold border transition-colors ${
                        suspendReason === r
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-[#F8F6FC] text-[#191654] border-[#D8CFF0] hover:bg-rose-50'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSuspendTarget(null)}
                  className="px-4 py-2.5 rounded-xl text-sm font-bold border border-[#D8CFF0] text-[#191654]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={suspending}
                  onClick={handleConfirmSuspend}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-extrabold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-40"
                >
                  <ShieldBan className="h-4 w-4" />
                  {suspending ? 'Retirando...' : 'Confirmar y retirar acceso'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
