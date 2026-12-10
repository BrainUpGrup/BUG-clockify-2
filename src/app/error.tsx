'use client';

import React, { useEffect } from 'react';
import { BrandedErrorView } from '@/components/ui/branded-error-view';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[BrainUp ErrorBoundary]', error);
  }, [error]);

  return (
    <BrandedErrorView
      mode="error"
      badge="Incidencia temporal en pantalla"
      title="No hemos podido mostrar esta vista"
      description="Se ha producido un fallo inesperado en tu navegador al cargar este módulo. Tus datos guardados están a salvo; puedes reintentar ahora o volver al Hub principal."
      referenceCode={error?.digest}
      onRetry={reset}
      primaryHref="/hub"
      primaryLabel="Volver al Hub"
      secondaryHref="/login"
      secondaryLabel="Cambiar de cuenta"
    />
  );
}
