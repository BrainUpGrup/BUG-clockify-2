import React from 'react';
import { BrandedErrorView } from '@/components/ui/branded-error-view';

export default function NotFound() {
  return (
    <BrandedErrorView
      mode="not-found"
      badge="Página no encontrada (404)"
      title="Esta dirección no existe o se ha movido"
      description="Comprueba que el enlace esté completo o regresa al panel principal de Brain Up Grup para continuar trabajando."
      primaryHref="/hub"
      primaryLabel="Volver al Hub"
      secondaryHref="/login"
      secondaryLabel="Ir al acceso"
    />
  );
}
