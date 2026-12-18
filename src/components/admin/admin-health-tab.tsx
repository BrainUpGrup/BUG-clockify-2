'use client';

import React from 'react';
import { Check, Copy, Key, Server } from 'lucide-react';
import { SUPER_ADMIN_EMAIL } from '@/lib/admin-identity';

export interface AdminHealthTabProps {
  isSupabaseConnected: boolean;
  copiedKey: string | null;
  handleCopyText: (text: string, key: string) => void;
}

/** Pestaña de diagnóstico de infraestructura y credenciales maestras. */
export function AdminHealthTab({
  isSupabaseConnected,
  copiedKey,
  handleCopyText,
}: AdminHealthTabProps) {
  return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white border border-[#D8CFF0] rounded-2xl p-6 shadow-xs space-y-4">
                <div className="flex items-center gap-3 pb-3 border-b border-[#EAE4F5]">
                  <Server className="h-5 w-5 text-[#8E0E75]" />
                  <h3 className="font-extrabold uppercase tracking-tight text-sm text-[#292929]">
                    ESTADO DE LA INFRAESTRUCTURA
                  </h3>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between p-2.5 bg-[#F8F6FC] rounded-xl border border-[#D8CFF0]">
                    <span className="font-bold text-[#4A4A4A]">Servidor Supabase:</span>
                    <span className="font-extrabold text-emerald-700 flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      {isSupabaseConnected ? 'Conectado (Producción)' : 'Modo Seguro Local'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-2.5 bg-[#F8F6FC] rounded-xl border border-[#D8CFF0]">
                    <span className="font-bold text-[#4A4A4A]">Políticas de Seguridad (RLS):</span>
                    <span className="font-extrabold text-emerald-700">Restablecidas & Auditadas</span>
                  </div>

                  <div className="flex items-center justify-between p-2.5 bg-[#F8F6FC] rounded-xl border border-[#D8CFF0]">
                    <span className="font-bold text-[#4A4A4A]">Coordinación Dual:</span>
                    <span className="font-extrabold text-[#8E0E75]">Habilitada (Múltiples Jefes Concurrente)</span>
                  </div>

                  <div className="flex items-center justify-between p-2.5 bg-[#F8F6FC] rounded-xl border border-[#D8CFF0]">
                    <span className="font-bold text-[#4A4A4A]">Dominio Autorizado:</span>
                    <span className="font-mono text-[#292929]">brainupgrup.com</span>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-[#D8CFF0] rounded-2xl p-6 shadow-xs space-y-4">
                <div className="flex items-center gap-3 pb-3 border-b border-[#EAE4F5]">
                  <Key className="h-5 w-5 text-[#8E0E75]" />
                  <h3 className="font-extrabold uppercase tracking-tight text-sm text-[#292929]">
                    CREDENCIALES MAESTRAS DE ADMINISTRACIÓN
                  </h3>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 space-y-1">
                    <span className="text-[11px] uppercase font-bold text-[#4A4A4A] block">
                      Correo Maestro Superadmin
                    </span>
                    <div className="flex items-center justify-between font-mono text-[#292929]">
                      <span>{SUPER_ADMIN_EMAIL}</span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(SUPER_ADMIN_EMAIL, 'admin_email')}
                        className="text-[#8E0E75] hover:text-[#720B5E] p-1 cursor-pointer"
                        title="Copiar correo"
                      >
                        {copiedKey === 'admin_email' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 space-y-1">
                    <span className="text-[11px] uppercase font-bold text-[#4A4A4A] block">
                      Contraseña Maestra Asignada
                    </span>
                    <div className="flex items-center justify-between font-mono text-[#292929]">
                      <span className="tracking-widest">••••••••••••</span>
                      <span className="text-[11px] text-emerald-700 font-bold uppercase tracking-wider bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                        Protegida en Auth
                      </span>
                    </div>
                  </div>

                  <p className="text-[11px] text-[#4A4A4A] font-light leading-relaxed">
                    La cuenta maestra Superadmin tiene acceso absoluto a todas las capas (Torre de Control, Coordinación, Panel de Claves y herramientas). Las cuentas Admin (Amo de llaves) gestionan exclusivamente credenciales, cuentas y auditoría.
                  </p>
                </div>
              </div>
            </div>
  );
}
