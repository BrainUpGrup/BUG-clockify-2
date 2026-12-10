'use client';

import React from 'react';
import {
  Building2,
  CheckCircle2,
  Copy,
  KeyRound,
  Mail,
  ShieldBan,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { generateStrongClientPassword } from '@/components/client-area/client-access-manager';
import { notify } from '@/lib/feedback';
import { formatMadridCompact } from '@/lib/client-area/time';
import type {
  ClientAreaCompany,
  ClientEmailLog,
  PublicClientAccount,
} from '@/types/client-area';
import {
  DirectCredentialsState,
  FichaFormState,
  InterlocutorFormState,
} from './pm-shared';

export interface PmCompanyProfileTabProps {
  detailCompany: ClientAreaCompany;
  detailAccount: PublicClientAccount | null;
  detailEmailLogs: ClientEmailLog[];
  fichaForm: FichaFormState;
  setFichaForm: React.Dispatch<React.SetStateAction<FichaFormState>>;
  interlocutorForm: InterlocutorFormState;
  setInterlocutorForm: React.Dispatch<React.SetStateAction<InterlocutorFormState>>;
  directPasswordInput: string;
  setDirectPasswordInput: (v: string) => void;
  lastDirectCredentials: DirectCredentialsState | null;
  savingFicha: boolean;
  lastInviteUrl: string | null;
  handleSaveFicha: (includeInterlocutor: boolean, sendInvite?: boolean, useDirectPassword?: boolean) => void;
  handleAccountToggleStatus: (action: 'suspend' | 'reactivate') => void;
}

/** Ficha fiscal, acceso del interlocutor e historial de correos del cliente. */
export function PmCompanyProfileTab({
  detailCompany,
  detailAccount,
  detailEmailLogs,
  fichaForm,
  setFichaForm,
  interlocutorForm,
  setInterlocutorForm,
  directPasswordInput,
  setDirectPasswordInput,
  lastDirectCredentials,
  savingFicha,
  lastInviteUrl,
  handleSaveFicha,
  handleAccountToggleStatus,
}: PmCompanyProfileTabProps) {
  return (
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
  );
}
