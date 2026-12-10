'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  Key,
  Lock,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { AppSelect } from '@/components/ui/app-select';
import { friendlyError, notify } from '@/lib/feedback';
import { isSuperAdminEmail } from '@/lib/admin-identity';
import type { Profile, ProfileStatus, UserRole } from '@/types/database';
import { EDIT_ROLE_OPTIONS, EDIT_STATUS_OPTIONS, generatePassword } from './admin-shared';

export interface AdminEditUserModalProps {
  profile: Profile;
  isSupabaseConnected: boolean;
  onClose: () => void;
  onSaved: (updatedProfile: Profile) => void;
}

/** Modal de edición de perfil, rol y contraseña para Super Admin. */
export function AdminEditUserModal({
  profile,
  isSupabaseConnected,
  onClose,
  onSaved,
}: AdminEditUserModalProps) {
  const [editFullName, setEditFullName] = useState(profile.full_name);
  const [editRole, setEditRole] = useState<UserRole>(profile.role);
  const [editStatus, setEditStatus] = useState<ProfileStatus>(profile.status || 'active');
  const [editDepartment, setEditDepartment] = useState(profile.department || '');
  const [editNewPassword, setEditNewPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  useEffect(() => {
    setEditFullName(profile.full_name);
    setEditRole(profile.role);
    setEditStatus(profile.status || 'active');
    setEditDepartment(profile.department || '');
    setEditNewPassword('');
    setShowEditPassword(false);
  }, [profile]);

  const handleSaveEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    setIsSavingEdit(true);

    const updatedProfile: Profile = {
      ...profile,
      full_name: editFullName.trim(),
      role: editRole,
      status: editStatus,
      department: editDepartment.trim() || undefined,
    };

    const hasNewPassword = editNewPassword.trim().length > 0;
    if (hasNewPassword) {
      if (editNewPassword.trim().length < 6) {
        notify('La nueva contraseña debe tener al menos 6 caracteres.', { type: 'warning' });
        setIsSavingEdit(false);
        return;
      }
      updatedProfile.custom_password = editNewPassword.trim();
      updatedProfile.password_configured = true;
      updatedProfile.temp_password = undefined;
    }

    try {
      if (isSupabaseConnected) {
        const updatePayload: Record<string, unknown> = {
          full_name: updatedProfile.full_name,
          role: updatedProfile.role,
          status: updatedProfile.status,
          department: updatedProfile.department,
        };

        if (hasNewPassword) {
          updatePayload.password = editNewPassword.trim();
        }

        const res = await fetch('/api/data/profiles', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: updatedProfile.id,
            updates: updatePayload,
          }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          console.warn('Aviso al actualizar en API /api/data/profiles:', errData.error || res.statusText);
        }
      }

      // Actualizar en localStorage
      try {
        const custom = JSON.parse(localStorage.getItem('bug_clockify_custom_profiles') || '[]') as Profile[];
        const customIdx = custom.findIndex((p) => p.id === updatedProfile.id);
        if (customIdx >= 0) {
          custom[customIdx] = updatedProfile;
        } else {
          custom.push(updatedProfile);
        }
        localStorage.setItem('bug_clockify_custom_profiles', JSON.stringify(custom));

        const pending = JSON.parse(localStorage.getItem('bug_clockify_pending_users') || '[]') as Profile[];
        const pendingIdx = pending.findIndex((p) => p.id === updatedProfile.id);
        if (pendingIdx >= 0) {
          pending[pendingIdx] = updatedProfile;
          localStorage.setItem('bug_clockify_pending_users', JSON.stringify(pending));
        }
      } catch (e) {
        console.error(e);
      }

      onSaved(updatedProfile);
      onClose();

      if (hasNewPassword) {
        notify(`Cuenta actualizada y nueva contraseña asignada para ${updatedProfile.email}.`, { type: 'success' });
      } else {
        notify(`Datos de cuenta actualizados para ${updatedProfile.full_name}.`, { type: 'success' });
      }
    } catch (e) {
      console.error('Error actualizando perfil:', e);
      notify(friendlyError('actualizar el perfil'), { type: 'error' });
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#D8CFF0] rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAE4F5]">
              <div className="flex items-center gap-2.5">
                <Edit3 className="h-5 w-5 text-[#8E0E75]" />
                <h3 className="font-extrabold uppercase tracking-tight text-base text-[#292929]">
                  EDITAR CUENTA DE <span className="text-[#8E0E75]">USUARIO</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onClose()}
                className="text-[#4A4A4A] hover:text-[#292929] cursor-pointer"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-[#292929] mb-1">
                  Nombre Completo
                </label>
                <input
                  type="text"
                  required
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D8CFF0] rounded-xl text-xs bg-[#F8F6FC] focus:outline-hidden focus:border-[#8E0E75]"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-[#292929] mb-1">
                  Correo Electrónico (Identificador Fijo)
                </label>
                <input
                  type="email"
                  disabled
                  value={profile.email}
                  className="w-full px-3 py-2 border border-[#D8CFF0] rounded-xl text-xs bg-neutral-100 text-[#4A4A4A] cursor-not-allowed"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-[#292929] mb-1">
                    Rol en la Empresa
                  </label>
                  <AppSelect
                    value={editRole}
                    onChange={(val) => setEditRole(val as UserRole)}
                    options={EDIT_ROLE_OPTIONS}
                    disabled={isSuperAdminEmail(profile.email)}
                    className="w-full text-xs font-bold"
                    ariaLabel="Rol en la Empresa"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-[#292929] mb-1">
                    Estado de la Cuenta
                  </label>
                  <AppSelect
                    value={editStatus}
                    onChange={(val) => setEditStatus(val as ProfileStatus)}
                    options={EDIT_STATUS_OPTIONS}
                    className="w-full text-xs font-bold"
                    ariaLabel="Estado de la Cuenta"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-[#292929] mb-1">
                  Departamento
                </label>
                <input
                  type="text"
                  value={editDepartment}
                  onChange={(e) => setEditDepartment(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D8CFF0] rounded-xl text-xs bg-[#F8F6FC] focus:outline-hidden focus:border-[#8E0E75]"
                />
              </div>

              {/* Asignación Directa de Contraseña */}
              <div className="pt-2 border-t border-[#EAE4F5] space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold uppercase tracking-wider text-[#292929] flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-[#8E0E75]" />
                    <span>Asignar Nueva Contraseña Directa (Opcional)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setEditNewPassword(generatePassword())}
                    className="text-[11px] font-bold text-[#8E0E75] hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <Key className="h-3 w-3" />
                    <span>Generar segura</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#4A4A4A]">
                  Si introduces una contraseña aquí, se fijará directamente sin requerir reseteo ni OTP. El usuario podrá acceder de inmediato.
                </p>
                <div className="relative">
                  <input
                    type={showEditPassword ? 'text' : 'password'}
                    value={editNewPassword}
                    onChange={(e) => setEditNewPassword(e.target.value)}
                    placeholder="Dejar vacío para conservar la contraseña actual"
                    className="w-full px-3 py-2 pr-10 border border-[#D8CFF0] rounded-xl text-xs bg-[#F8F6FC] focus:outline-hidden focus:border-[#8E0E75]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditPassword(!showEditPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#4A4A4A] hover:text-[#8E0E75]"
                  >
                    {showEditPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#EAE4F5]">
                <button
                  type="button"
                  onClick={() => onClose()}
                  className="px-4 py-2 border border-[#D8CFF0] rounded-xl text-xs font-bold uppercase tracking-wider text-[#4A4A4A] hover:bg-neutral-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2 bg-[#8E0E75] hover:bg-[#720B5E] text-white rounded-xl text-xs font-extrabold uppercase tracking-wider cursor-pointer shadow-xs disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSavingEdit ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Guardar Corrección</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
  );
}
