'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[BrainUp GlobalError]', error);
  }, [error]);

  return (
    <html lang="es">
      <body className="min-h-screen w-full bg-[#F8F6FC] text-[#191654] antialiased flex items-center justify-center p-4 sm:p-6 font-sans">
        <div className="w-full max-w-lg bg-white border-2 border-[#D8CFF0] rounded-3xl shadow-xl overflow-hidden">
          <div className="bg-gradient-to-r from-[#191654] to-[#8E0E75] px-6 py-5 text-white flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-white p-1.5 flex items-center justify-center shrink-0">
                <img
                  src="/isotipo.png"
                  alt="Brain Up Grup"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-widest text-purple-200">
                  Brain Up Grup · Recuperación Global
                </p>
                <h1 className="text-lg font-black tracking-tight text-white">
                  Error crítico de aplicación
                </h1>
              </div>
            </div>
            <div className="h-10 w-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5 text-white" />
            </div>
          </div>

          <div className="p-6 space-y-5">
            <p className="text-sm text-[#4A4A4A] leading-relaxed">
              La aplicación encontró un problema al inicializar el entorno completo. Pulsa{' '}
              <strong>Reintentar</strong> para recargar la vista sin perder tus datos guardados.
            </p>

            {error?.digest && (
              <div className="px-3.5 py-2 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] flex items-center justify-between text-xs">
                <span className="font-bold text-[#4A4A4A]">Referencia</span>
                <code className="font-mono font-bold text-[#8E0E75]">{error.digest}</code>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#8E0E75] hover:bg-[#700B5C] text-white text-xs font-extrabold uppercase tracking-wider shadow-md cursor-pointer"
              >
                <RotateCw className="h-4 w-4" />
                <span>Reintentar</span>
              </button>

              <Link
                href="/"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border-2 border-[#D8CFF0] bg-[#F8F6FC] hover:bg-white text-[#191654] text-xs font-extrabold uppercase tracking-wider"
              >
                <Home className="h-4 w-4" />
                <span>Volver al inicio</span>
              </Link>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
