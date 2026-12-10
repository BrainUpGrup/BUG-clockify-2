'use client';

import React, { useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { AppSelect } from '@/components/ui/app-select';
import { AnimatedDownloadIcon } from '@/components/ui/animated-download-icon';
import { formatMadridCompact } from '@/lib/client-area/time';
import { MOVEMENT_EVENT_LABELS } from '@/lib/client-area/exports';
import { notify } from '@/lib/feedback';
import type { ClientAreaCompany, ClientFileMovement } from '@/types/client-area';
import {
  ACTOR_PARTY_OPTIONS,
  MOVEMENT_FILTER_OPTIONS,
  PERIOD_OPTIONS,
} from './pm-shared';

export interface PmCompanyMovementsTabProps {
  detailCompany: ClientAreaCompany;
  periodFilter: string;
  setPeriodFilter: (v: string) => void;
  movementFilter: string;
  setMovementFilter: (v: string) => void;
  partyFilter: string;
  setPartyFilter: (v: string) => void;
  filteredMovements: ClientFileMovement[];
  periodLabel: string;
}

/** Historial de movimientos del cliente con carga diferida de exportaciones Excel/PDF. */
export function PmCompanyMovementsTab({
  detailCompany,
  periodFilter,
  setPeriodFilter,
  movementFilter,
  setMovementFilter,
  partyFilter,
  setPartyFilter,
  filteredMovements,
  periodLabel,
}: PmCompanyMovementsTabProps) {
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);

  const handleExportExcel = async () => {
    setExporting('excel');
    try {
      const { exportMovementsToExcel } = await import('@/lib/client-area/exports');
      await exportMovementsToExcel({
        company: detailCompany,
        movements: filteredMovements,
        periodLabel,
      });
    } catch {
      notify('No se pudo generar el archivo Excel.', { type: 'error' });
    } finally {
      setExporting(null);
    }
  };

  const handleExportPdf = async () => {
    setExporting('pdf');
    try {
      const { exportMovementsToPDF } = await import('@/lib/client-area/exports');
      await exportMovementsToPDF({
        company: detailCompany,
        movements: filteredMovements,
        periodLabel,
      });
    } catch {
      notify('No se pudo generar el informe PDF.', { type: 'error' });
    } finally {
      setExporting(null);
    }
  };

  return (
              <div className="flex-1 min-h-0 bg-white border-2 border-[#D8CFF0] rounded-2xl p-4 shadow-sm flex flex-col gap-3 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EAE4F7] shrink-0">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1 min-w-[260px] max-w-3xl">
                    <AppSelect
                      value={periodFilter}
                      onChange={setPeriodFilter}
                      options={PERIOD_OPTIONS}
                      searchable={false}
                    />
                    <AppSelect
                      value={movementFilter}
                      onChange={setMovementFilter}
                      options={MOVEMENT_FILTER_OPTIONS}
                      searchable={false}
                    />
                    <AppSelect
                      value={partyFilter}
                      onChange={setPartyFilter}
                      options={ACTOR_PARTY_OPTIONS}
                      searchable={false}
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={exporting !== null}
                      onClick={handleExportExcel}
                      className="group/download inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-[#3BB54A] text-white hover:bg-[#2F9E3D] transition-colors"
                    >
                      <AnimatedDownloadIcon className="h-3.5 w-3.5" />
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      Excel
                    </button>
                    <button
                      type="button"
                      disabled={exporting !== null}
                      onClick={handleExportPdf}
                      className="group/download inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-[#191654] text-white hover:bg-[#26217A] transition-colors"
                    >
                      <AnimatedDownloadIcon className="h-3.5 w-3.5" />
                      <FileText className="h-3.5 w-3.5" />
                      PDF
                    </button>
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-auto rounded-xl border border-[#EAE4F7]">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#191654] text-white sticky top-0 z-10">
                      <tr className="text-[11px] font-extrabold uppercase tracking-wide">
                        <th className="px-3 py-2.5">Fecha (Europe/Madrid)</th>
                        <th className="px-3 py-2.5">Movimiento</th>
                        <th className="px-3 py-2.5">Realizado por</th>
                        <th className="px-3 py-2.5">Archivo</th>
                        <th className="px-3 py-2.5">Carpeta / Detalle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE4F7] text-xs">
                      {filteredMovements.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                            No hay movimientos que coincidan con los filtros seleccionados.
                          </td>
                        </tr>
                      ) : (
                        filteredMovements.map((m) => (
                          <tr key={m.id} className="hover:bg-[#F8F6FC]">
                            <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px] text-slate-600 tabular-nums">
                              {formatMadridCompact(m.created_at)}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap font-bold text-[#8E0E75]">
                              {MOVEMENT_EVENT_LABELS[m.event_type] || m.event_type}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span className="font-bold text-[#191654]">{m.actor_name}</span>
                              <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#F8F6FC] text-slate-600 border border-[#EAE4F7]">
                                {m.party === 'client' ? 'Cliente' : m.party === 'system' ? 'Sistema' : 'Brain Up'}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-semibold text-[#191654] max-w-[200px] truncate">
                              {m.file_name || '—'}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {m.folder_path ? <span className="font-semibold text-[#191654]">{m.folder_path} · </span> : null}
                              {typeof m.details?.summary === 'string' ? m.details.summary : '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
  );
}
