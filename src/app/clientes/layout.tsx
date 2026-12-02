import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Área de Clientes | Brain Up Grup',
  description:
    'Espacio privado y seguro de Brain Up Grup para descargar entregables y compartir material de tus proyectos.',
};

export default function ClientesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
