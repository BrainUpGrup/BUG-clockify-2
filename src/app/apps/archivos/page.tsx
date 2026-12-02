'use client';

import React, { useState } from 'react';
import { Eye } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { EmployeeUploaderView } from '@/components/client-area/employee-uploader-view';
import { PmWorkspace } from '@/components/client-area/pm-workspace';

export default function ArchivosHubPage() {
  const { user, isLoading } = useAuth();
  const isManager = user?.role === 'coordinator' || user?.role === 'admin';
  const [previewEmployeeView, setPreviewEmployeeView] = useState<boolean>(false);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F8F6FC] flex items-center justify-center">
        <p className="text-xs font-bold text-[#191654]">Cargando Área de Clientes IAIAHUB...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F6FC] text-[#191654] flex flex-col">
      {/* Banner discreto solo cuando la PM está probando la vista de empleado */}
      {isManager && previewEmployeeView && (
        <div className="w-full px-4 sm:px-6 pt-3">
          <div className="bg-white border border-[#D8CFF0] rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 shadow-sm">
            <p className="text-xs font-bold text-[#191654]">
              Vista previa del modo <span className="text-[#8E0E75]">Empleado (solo carga)</span>
            </p>
            <button
              type="button"
              onClick={() => setPreviewEmployeeView(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] transition-colors"
            >
              <Eye className="h-3.5 w-3.5" />
              Volver al Panel PM
            </button>
          </div>
        </div>
      )}

      {/* Contenido líquido al 100% (DM-03) sin barra superior redundante */}
      <main className="w-full max-w-none px-4 sm:px-6 py-4 flex-1">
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
