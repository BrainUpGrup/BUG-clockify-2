'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { Eye } from 'lucide-react';
import { useAuth } from '@/context/auth-context';

function ViewLoader({ label }: { label: string }) {
  return (
    <div className="flex-1 min-h-0 flex items-center justify-center">
      <div className="flex items-center gap-3 px-5 py-3 rounded-2xl bg-white border-2 border-[#D8CFF0] shadow-xs">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#D8CFF0] border-t-[#8E0E75]" />
        <span className="text-xs font-extrabold uppercase tracking-wider text-[#191654]">
          {label}
        </span>
      </div>
    </div>
  );
}

const PmWorkspace = dynamic(
  () => import('@/components/client-area/pm-workspace').then((m) => m.PmWorkspace),
  { loading: () => <ViewLoader label="Cargando panel de Project Manager..." /> }
);

const EmployeeUploaderView = dynamic(
  () =>
    import('@/components/client-area/employee-uploader-view').then(
      (m) => m.EmployeeUploaderView
    ),
  { loading: () => <ViewLoader label="Cargando zona de envío..." /> }
);

export default function ArchivosHubPage() {
  const { user, isLoading } = useAuth();
  const isManager = user?.role === 'coordinator' || user?.role === 'superadmin';
  const [previewEmployeeView, setPreviewEmployeeView] = useState<boolean>(false);

  if (isLoading) {
    return (
      <div className="flex-1 min-h-0 bg-[#F8F6FC] flex items-center justify-center">
        <p className="text-sm font-bold text-[#191654]">Cargando Área de Clientes IAIAHUB...</p>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 h-full overflow-hidden bg-[#F8F6FC] text-[#191654] flex flex-col">
      {/* Banner corporativo cuando Project Manager está probando la vista de empleado */}
      {isManager && previewEmployeeView && (
        <div className="w-full px-4 sm:px-6 pt-3 shrink-0">
          <div className="bg-gradient-to-r from-[#191654] via-[#3D1260] to-[#8E0E75] border-2 border-[#700B5C] rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 shadow-md text-white">
            <p className="text-base font-extrabold">
              Vista previa del modo <span className="text-purple-200 underline decoration-purple-300/60">Empleado (solo carga)</span>
            </p>
            <button
              type="button"
              onClick={() => setPreviewEmployeeView(false)}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-xl text-sm font-extrabold bg-white text-[#191654] hover:bg-[#EFE6FB] shadow-sm transition-colors"
            >
              <Eye className="h-4 w-4 text-[#8E0E75]" />
              Volver al Panel Project Manager
            </button>
          </div>
        </div>
      )}

      {/* Contenido líquido al 100% (DM-03) y vista estática sin scroll de página (DM-15) */}
      <main className="w-full max-w-none px-4 sm:px-6 py-3.5 flex-1 min-h-0 overflow-hidden flex flex-col">
        {isManager && !previewEmployeeView ? (
          <PmWorkspace
            pmName={user?.full_name || user?.email || 'Project Manager'}
            onPreviewEmployeeView={() => setPreviewEmployeeView(true)}
          />
        ) : (
          <EmployeeUploaderView />
        )}
      </main>
    </div>
  );
}
