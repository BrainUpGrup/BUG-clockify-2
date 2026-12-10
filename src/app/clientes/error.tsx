'use client';

import React, { useEffect } from 'react';
import { BrandedErrorView } from '@/components/ui/branded-error-view';

export default function ClientesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[Clientes ErrorBoundary]', error);
  }, [error]);

  return (
    <BrandedErrorView
      mode="error"
      badge="Área de Clientes · Brain Up Grup"
      title="No hemos podido cargar tu espacio de archivos"
      description="Ha ocurrido un error temporal en el navegador. Pulsa reintentar o accede de nuevo al portal de clientes."
      referenceCode={error?.digest}
      onRetry={reset}
      primaryHref="/clientes"
      primaryLabel="Ir a Mis Archivos"
      secondaryHref="/clientes/login"
      secondaryLabel="Iniciar sesión"
    />
  );
}
