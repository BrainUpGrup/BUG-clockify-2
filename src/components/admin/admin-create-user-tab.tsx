'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Key,
  Lock,
  Mail,
  RefreshCw,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { AppSelect } from '@/components/ui/app-select';
import type { Profile, UserRole } from '@/types/database';
import {
  CREATE_ROLE_OPTIONS,
  CreateUserPreset,
  generatePassword,
} from './admin-shared';

export interface AdminCreateUserTabProps {
  isSupabaseConnected: boolean;
  copiedKey: string | null;
  handleCopyText: (text: string, key: string) => void;
  onUserCreated: (profile: Profile) => void;
  preset?: CreateUserPreset | null;
}

/** Pestaña de alta directa de usuarios con asignación de contraseña definitiva. */
export function AdminCreateUserTab({
  isSupabaseConnected,
  copiedKey,
  handleCopyText,
  onUserCreated,
  preset,
}: AdminCreateUserTabProps) {
  const [createFullName, setCreateFullName] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createRole, setCreateRole] = useState<UserRole>('employee');
  const [createPassword, setCreatePassword] = useState('');
  const [createDepartment, setCreateDepartment] = useState('Creatividad & Operaciones');
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [createFeedback, setCreateFeedback] = useState<{ success?: string; error?: string } | null>(null);

  useEffect(() => {
    if (preset) {
      setCreateRole(preset.role);
      setCreateDepartment(preset.department);
    }
  }, [preset]);

  const handleRoleSelectChange = (newRole: UserRole) => {
    setCreateRole(newRole);
    if (newRole === 'coordinator') {
      setCreateDepartment('Coordinación & Dirección');
    } else if (newRole === 'admin') {
      setCreateDepartment('Sistemas & Seguridad');
    } else {
      setCreateDepartment('Creatividad & Operaciones');
    }
  };

  // Crear cuenta universal (Empleado, Coordinador/a o Admin) con contraseña directa
  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateFeedback(null);

    const cleanEmail = createEmail.trim().toLowerCase();
    const cleanName = createFullName.trim();
    const cleanPass = createPassword.trim();

    if (!cleanName || !cleanEmail || !cleanPass) {
      setCreateFeedback({ error: 'Por favor completa todos los campos requeridos.' });
      return;
    }

    if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      setCreateFeedback({ error: 'El formato del correo electrónico no es válido.' });
      return;
    }

    if (cleanPass.length < 6) {
      setCreateFeedback({ error: 'La contraseña debe tener un mínimo de 6 caracteres.' });
      return;
    }

    setIsCreatingUser(true);

    try {
      const newProfile: Profile = {
        id: `u_${createRole}_${Date.now()}`,
        full_name: cleanName,
        email: cleanEmail,
        role: createRole,
        status: 'active',
        department: createDepartment.trim() || (createRole === 'coordinator' ? 'Coordinación & Dirección' : createRole === 'admin' ? 'Sistemas & Seguridad' : 'Creatividad & Operaciones'),
        password_configured: true,
        custom_password: cleanPass,
        created_at: new Date().toISOString(),
      };

      if (isSupabaseConnected) {
        const res = await fetch('/api/data/profiles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            full_name: cleanName,
            email: cleanEmail,
            password: cleanPass,
            role: createRole,
            department: newProfile.department,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json?.profile) {
          setCreateFeedback({ error: json?.error || 'No se pudo crear el usuario en el servidor.' });
          setIsCreatingUser(false);
          return;
        }
        newProfile.id = json.profile.id;
      }

      // Guardar también en localStorage para consistencia inmediata
      try {
        const custom = JSON.parse(localStorage.getItem('bug_clockify_custom_profiles') || '[]') as Profile[];
        custom.push(newProfile);
        localStorage.setItem('bug_clockify_custom_profiles', JSON.stringify(custom));
      } catch (e) {
        console.error(e);
      }

      onUserCreated(newProfile);
      
      const roleBadge = createRole === 'coordinator' ? 'Coordinador/a de Turno' : createRole === 'admin' ? 'Super Administrador' : 'Empleado';
      setCreateFeedback({
        success: `Cuenta de ${roleBadge} creada y activada con éxito para ${cleanName} (${cleanEmail}). Ya puede iniciar sesión de inmediato con la contraseña asignada.`,
      });

      // Limpiar formulario salvo contraseña para facilitar su copiado
      setCreateFullName('');
      setCreateEmail('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al crear la cuenta.';
      setCreateFeedback({ error: msg });
    } finally {
      setIsCreatingUser(false);
    }
  };

  return (
            <div className="max-w-2xl mx-auto bg-white border border-[#D8CFF0] rounded-2xl p-6 shadow-xs space-y-6">
              <div className="flex items-center gap-3 pb-4 border-b border-[#EAE4F5]">
                <div className="p-3 bg-[#8E0E75]/10 text-[#8E0E75] border border-[#8E0E75]/30 rounded-lg">
                  <UserPlus className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold uppercase tracking-tight text-[#292929]">
                    ALTA DIRECTA DE <span className="text-[#8E0E75]">USUARIO & CREDENCIALES</span>
                  </h2>
                  <p className="text-xs text-[#4A4A4A] font-light">
                    Crea cualquier cuenta (Empleado, Coordinador/a o Administrador) con su contraseña definitiva lista para iniciar sesión de inmediato.
                  </p>
                </div>
              </div>

              {/* Mensajes de feedback */}
              {createFeedback?.error && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                  <span>{createFeedback.error}</span>
                </div>
              )}

              {createFeedback?.success && (
                <div className="p-4 bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-xl text-xs space-y-2">
                  <div className="flex items-center gap-2 font-bold">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>{createFeedback.success}</span>
                  </div>
                  {createPassword && (
                    <div className="mt-2 p-2 bg-white border border-emerald-200 rounded-xl flex items-center justify-between font-mono">
                      <span className="text-[#292929]">Contraseña asignada: <strong>{createPassword}</strong></span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(createPassword, 'created_pass')}
                        className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold uppercase rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 transition-colors cursor-pointer"
                      >
                        {copiedKey === 'created_pass' ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            <span>Copiada</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleCreateUserSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-[#292929] mb-1">
                      Nombre y Apellidos
                    </label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A4A4A]" />
                      <input
                        type="text"
                        required
                        placeholder="Ej. Laura Gómez"
                        value={createFullName}
                        onChange={(e) => setCreateFullName(e.target.value)}
                        className="w-full pl-9 pr-4 py-2.5 border border-[#D8CFF0] rounded-xl text-xs focus:outline-hidden focus:border-[#8E0E75] bg-[#F8F6FC]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-[#292929] mb-1">
                      Rol en el Sistema
                    </label>
                    <AppSelect
                      value={createRole}
                      onChange={(val) => handleRoleSelectChange(val as UserRole)}
                      options={CREATE_ROLE_OPTIONS}
                      className="w-full text-xs font-bold"
                      ariaLabel="Rol en el Sistema"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-[#292929] mb-1">
                    Correo Electrónico Corporativo
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A4A4A]" />
                    <input
                      type="email"
                      required
                      placeholder="Ej. laura@brainupgrup.com"
                      value={createEmail}
                      onChange={(e) => setCreateEmail(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 border border-[#D8CFF0] rounded-xl text-xs focus:outline-hidden focus:border-[#8E0E75] bg-[#F8F6FC]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-extrabold uppercase tracking-wider text-[#292929]">
                      Contraseña Directa de Acceso
                    </label>
                    <button
                      type="button"
                      onClick={() => setCreatePassword(generatePassword())}
                      className="text-[11px] font-bold text-[#8E0E75] hover:underline cursor-pointer flex items-center gap-1"
                    >
                      <Key className="h-3 w-3" />
                      <span>Generar segura</span>
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A4A4A]" />
                    <input
                      type={showCreatePassword ? 'text' : 'password'}
                      required
                      placeholder="Mínimo 6 caracteres"
                      value={createPassword}
                      onChange={(e) => setCreatePassword(e.target.value)}
                      className="w-full pl-9 pr-10 py-2.5 border border-[#D8CFF0] rounded-xl text-xs focus:outline-hidden focus:border-[#8E0E75] bg-[#F8F6FC]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCreatePassword(!showCreatePassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#4A4A4A] hover:text-[#8E0E75]"
                    >
                      {showCreatePassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-[#292929] mb-1">
                    Departamento o Área
                  </label>
                  <div className="relative">
                    <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A4A4A]" />
                    <input
                      type="text"
                      value={createDepartment}
                      onChange={(e) => setCreateDepartment(e.target.value)}
                      placeholder="Ej. Creatividad & Operaciones"
                      className="w-full pl-9 pr-4 py-2.5 border border-[#D8CFF0] rounded-xl text-xs focus:outline-hidden focus:border-[#8E0E75] bg-[#F8F6FC]"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isCreatingUser}
                    className="w-full py-3 px-4 rounded-xl bg-[#8E0E75] text-white font-extrabold text-xs uppercase tracking-wider hover:bg-[#720B5E] transition-all cursor-pointer shadow-xs disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isCreatingUser ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span>Creando cuenta y credenciales...</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-4 w-4" />
                        <span>Crear y Activar Cuenta Inmediatamente</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
  );
}
