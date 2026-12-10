'use client';

import React from 'react';
import { X } from 'lucide-react';
import { AppSelect } from '@/components/ui/app-select';
import type { ClientPublicationVersion, ExpiryPreset } from '@/types/client-area';
import { EXPIRY_CHANGE_OPTIONS } from './pm-shared';

export interface PmRepublishModalProps {
  republishTarget: ClientPublicationVersion;
  republishDesc: string;
  setRepublishDesc: (v: string) => void;
  republishExpiry: ExpiryPreset;
  setRepublishExpiry: (v: ExpiryPreset) => void;
  setRepublishTarget: (target: ClientPublicationVersion | null) => void;
  handlePublicationAction: (versionId: string, payload: Record<string, unknown>, successMsg: string) => Promise<void>;
}

/** Modal compacto para preparar la republicación de un entregable al cliente. */
export function PmRepublishModal({
  republishTarget,
  republishDesc,
  setRepublishDesc,
  republishExpiry,
  setRepublishExpiry,
  setRepublishTarget,
  handlePublicationAction,
}: PmRepublishModalProps) {
  return (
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
  );
}
