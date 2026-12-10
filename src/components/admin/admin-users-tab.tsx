'use client';

import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Filter,
  Key,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { AppSelect } from '@/components/ui/app-select';
import { UserAvatar } from '@/components/ui/user-avatar';
import { isSuperAdminEmail } from '@/lib/admin-identity';
import type { Profile, ProfileStatus, UserRole } from '@/types/database';
import { ROLE_FILTER_OPTIONS, STATUS_FILTER_OPTIONS } from './admin-shared';

export interface AdminUsersTabProps {
  isLoading: boolean;
  searchTerm: string;
  setSearchTerm: (v: string) => void;
  roleFilter: 'all' | UserRole;
  setRoleFilter: (v: 'all' | UserRole) => void;
  statusFilter: 'all' | ProfileStatus;
  setStatusFilter: (v: 'all' | ProfileStatus) => void;
  isResettingId: string | null;
  filteredProfiles: Profile[];
  activeCoordinators: Profile[];
  handleResetUserPassword: (profile: Profile) => void;
  handleOpenEdit: (profile: Profile) => void;
  handleQuickStatusChange: (profileId: string, newStatus: ProfileStatus) => void;
  handleQuickRoleChange: (profileId: string, newRole: UserRole) => void;
  handleDeleteUser: (profileId: string, profileEmail: string) => void;
  onCreateCoordinator: () => void;
}

/** Pestaña de gestión de cuentas y jefes de turno en el panel Super Admin. */
export function AdminUsersTab({
  isLoading,
  searchTerm,
  setSearchTerm,
  roleFilter,
  setRoleFilter,
  statusFilter,
  setStatusFilter,
  isResettingId,
  filteredProfiles,
  activeCoordinators,
  handleResetUserPassword,
  handleOpenEdit,
  handleQuickStatusChange,
  handleQuickRoleChange,
  handleDeleteUser,
  onCreateCoordinator,
}: AdminUsersTabProps) {
  return (
            <div className="space-y-6">
              
              {/* Sección Ejecutiva de Coordinación Dual & Turnos */}
              <div className="bg-white border-2 border-[#8E0E75]/25 rounded-2xl p-5 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-[#8E0E75]/10 text-[#8E0E75] border border-[#8E0E75]/30">
                      <ShieldCheck className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-extrabold uppercase tracking-tight text-[#292929]">
                          JEFES DE TURNO & COORDINACIÓN DUAL
                        </h2>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-[#8E0E75] text-white">
                          {activeCoordinators.length} {activeCoordinators.length === 1 ? 'Jefe Activo' : 'Jefes Activos'}
                        </span>
                      </div>
                      <p className="text-xs text-[#4A4A4A] font-light mt-0.5">
                        Brain Up Grup opera con 2 turnos (mañana y tarde). Ambos coordinadores disponen de acceso simultáneo a la gestión de clientes, bolsas y tareas.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onCreateCoordinator}
                    className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-[#8E0E75] hover:bg-[#720B5E] text-white text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer shadow-xs shrink-0"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Crear Nuevo Coordinador</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-1">
                  {activeCoordinators.map((c, idx) => (
                    <div key={c.id} className="p-3.5 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] flex items-center justify-between gap-3 shadow-2xs">
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar src={c.avatar_url} name={c.full_name} size="md" className="ring-2 ring-[#8E0E75]/40" />
                        <div className="min-w-0">
                          <span className="font-bold text-xs text-[#292929] block truncate">{c.full_name}</span>
                          <span className="text-[11px] font-mono text-[#8E0E75] block truncate">{c.email}</span>
                          <span className="text-[10px] text-[#4A4A4A] font-medium block truncate">
                            Turno {idx === 0 ? 'Mañana' : idx === 1 ? 'Tarde' : 'Rotativo'} • {c.department || 'Coordinación'}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(c)}
                          className="text-[11px] font-bold text-[#8E0E75] hover:underline cursor-pointer text-right"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickRoleChange(c.id, 'employee')}
                          className="text-[10px] font-bold text-[#4A4A4A] hover:text-rose-700 bg-white hover:bg-rose-50 border border-[#D8CFF0] px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                          title="Degradar a rol de Empleado"
                        >
                          Pasar a Empleado
                        </button>
                      </div>
                    </div>
                  ))}

                  {activeCoordinators.length === 0 && (
                    <div className="col-span-full py-4 text-center text-xs text-[#4A4A4A] bg-[#F8F6FC] rounded-xl border border-dashed border-[#D8CFF0]">
                      No hay coordinadores de turno asignados. Puedes promover a cualquier empleado desde la tabla inferior o dar de alta una nueva cuenta.
                    </div>
                  )}
                </div>
              </div>

              {/* Filtros y Buscador */}
              <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A4A4A]" />
                  <input
                    type="text"
                    placeholder="Buscar usuario por nombre, correo electrónico o departamento..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 border border-[#D8CFF0] rounded-xl text-xs focus:outline-hidden focus:border-[#8E0E75] bg-[#F8F6FC]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5 text-xs text-[#4A4A4A]">
                    <Filter className="h-3.5 w-3.5" />
                    <span className="font-bold uppercase tracking-wider">Rol:</span>
                  </div>
                  <AppSelect
                    value={roleFilter}
                    onChange={(val) => setRoleFilter(val as 'all' | UserRole)}
                    options={ROLE_FILTER_OPTIONS}
                    className="w-44 text-xs font-bold"
                    ariaLabel="Filtrar por rol"
                  />

                  <div className="flex items-center gap-1.5 text-xs text-[#4A4A4A] ml-2">
                    <span className="font-bold uppercase tracking-wider">Estado:</span>
                  </div>
                  <AppSelect
                    value={statusFilter}
                    onChange={(val) => setStatusFilter(val as 'all' | ProfileStatus)}
                    options={STATUS_FILTER_OPTIONS}
                    className="w-44 text-xs font-bold"
                    ariaLabel="Filtrar por estado"
                  />
                </div>
              </div>

              {/* Tabla de Cuentas */}
              <div className="bg-white border border-[#D8CFF0] rounded-2xl shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F8F6FC] border-b border-[#D8CFF0] text-[11px] font-extrabold uppercase tracking-wider text-[#292929]">
                        <th className="py-3 px-4">Usuario</th>
                        <th className="py-3 px-4">Correo Corporativo</th>
                        <th className="py-3 px-4">Rol en el Sistema</th>
                        <th className="py-3 px-4">Estado de Cuenta</th>
                        <th className="py-3 px-4">Departamento</th>
                        <th className="py-3 px-4 text-right">Acciones de Administración</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE4F5] text-xs">
                      {isLoading ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[#4A4A4A]">
                            <div className="flex items-center justify-center gap-2">
                              <RefreshCw className="h-4 w-4 animate-spin text-[#8E0E75]" />
                              <span>Cargando cuentas de usuario...</span>
                            </div>
                          </td>
                        </tr>
                      ) : filteredProfiles.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[#4A4A4A]">
                            No se encontraron cuentas que coincidan con los criterios de búsqueda.
                          </td>
                        </tr>
                      ) : (
                        filteredProfiles.map((p) => {
                          const isMainAdmin = isSuperAdminEmail(p.email);

                          return (
                            <tr key={p.id} className="hover:bg-[#F8F6FC]/60 transition-colors">
                              {/* Usuario */}
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-3">
                                  <UserAvatar
                                    src={p.avatar_url}
                                    name={p.full_name}
                                    size="sm"
                                    className="ring-1 ring-[#D8CFF0]"
                                  />
                                  <div>
                                    <span className="font-bold text-[#292929] block">
                                      {p.full_name}
                                    </span>
                                    {isMainAdmin && (
                                      <span className="text-[10px] text-[#8E0E75] font-extrabold uppercase tracking-wide">
                                        Super Admin Maestro
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>

                              {/* Correo */}
                              <td className="py-3 px-4 font-mono text-[#292929]">
                                {p.email}
                              </td>

                              {/* Rol y Botón de Alternancia de Turno */}
                              <td className="py-3 px-4">
                                {isMainAdmin ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase tracking-wider bg-[#8E0E75]/10 text-[#8E0E75] border border-[#8E0E75]/30">
                                    <ShieldCheck className="h-3 w-3" />
                                    Super Admin
                                  </span>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase tracking-wider border ${
                                        p.role === 'coordinator'
                                          ? 'bg-[#8E0E75]/10 text-[#8E0E75] border-[#8E0E75]/30'
                                          : 'bg-neutral-100 text-[#4A4A4A] border-neutral-300'
                                      }`}
                                    >
                                      {p.role === 'coordinator' ? 'Coordinador/a' : 'Empleado'}
                                    </span>
                                    
                                    {/* Botón de alternancia de rol en 1 clic */}
                                    <button
                                      type="button"
                                      onClick={() => handleQuickRoleChange(p.id, p.role === 'coordinator' ? 'employee' : 'coordinator')}
                                      className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                                        p.role === 'coordinator'
                                          ? 'border-[#D8CFF0] bg-[#F8F6FC] hover:bg-white text-[#4A4A4A] hover:text-[#8E0E75]'
                                          : 'border-[#8E0E75]/30 bg-[#8E0E75]/10 hover:bg-[#8E0E75] text-[#8E0E75] hover:text-white'
                                      }`}
                                      title={p.role === 'coordinator' ? 'Pasar a Empleado' : 'Nombrar Coordinador de Turno'}
                                    >
                                      {p.role === 'coordinator' ? 'Pasar a Empleado' : 'Hacer Coordinador'}
                                    </button>
                                  </div>
                                )}
                              </td>

                              {/* Estado de cuenta */}
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-extrabold uppercase tracking-wider border ${
                                      (p.status || 'active') === 'active'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                        : p.status === 'pending'
                                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                                        : 'bg-red-50 text-red-800 border-red-300'
                                    }`}
                                  >
                                    {(p.status || 'active') === 'active' ? (
                                      <>
                                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                        Activo
                                      </>
                                    ) : p.status === 'pending' ? (
                                      <>
                                        <AlertCircle className="h-3 w-3 text-amber-600" />
                                        Pendiente
                                      </>
                                    ) : (
                                      <>
                                        <XCircle className="h-3 w-3 text-red-600" />
                                        Rechazado
                                      </>
                                    )}
                                  </span>

                                  {!isMainAdmin && p.status !== 'active' && (
                                    <button
                                      type="button"
                                      onClick={() => handleQuickStatusChange(p.id, 'active')}
                                      className="p-1 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition-colors text-[11px] font-bold cursor-pointer"
                                      title="Activar cuenta inmediatamente"
                                    >
                                      Activar
                                    </button>
                                  )}
                                </div>
                              </td>

                              {/* Departamento */}
                              <td className="py-3 px-4 text-[#4A4A4A]">
                                {p.department || 'General'}
                              </td>

                              {/* Acciones */}
                              <td className="py-3 px-4 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEdit(p)}
                                    className="p-1.5 rounded-xl border border-[#D8CFF0] bg-[#F8F6FC] hover:bg-white text-[#292929] hover:text-[#8E0E75] transition-colors cursor-pointer"
                                    title="Editar cuenta / Asignar nueva contraseña"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>

                                  {!isMainAdmin && (
                                    <button
                                      type="button"
                                      onClick={() => handleResetUserPassword(p)}
                                      disabled={isResettingId === p.id}
                                      className="p-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 transition-colors cursor-pointer disabled:opacity-50"
                                      title="Generar contraseña provisional de un solo uso (OTP)"
                                    >
                                      {isResettingId === p.id ? (
                                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                      ) : (
                                        <Key className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                  )}

                                  {!isMainAdmin && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteUser(p.id, p.email)}
                                      className="p-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 transition-colors cursor-pointer"
                                      title="Eliminar usuario permanentemente"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
  );
}
