'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { Navbar } from '@/components/navbar';
import { useAuth } from '@/context/auth-context';
import { MandatoryPasswordResetModal } from '@/components/auth/mandatory-password-reset-modal';
import {
  LayoutCollapseProvider,
  useLayoutCollapse,
  GlobalLayoutCollapseHandle,
} from '@/context/layout-collapse-context';
import { usePageTransition } from '@/context/page-transition-context';

interface AppShellProps {
  children: React.ReactNode;
}

function AppShellInner({ children }: AppShellProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { isLayoutCollapsed } = useLayoutCollapse();
  const { registerStageElement, registerNavbarElement } = usePageTransition();

  // Excluir Navbar y modales internos en login, registro, widget flotante, portal externo y Área de Clientes V3
  const isClientPortalRoute =
    pathname?.startsWith('/clientes') || pathname?.startsWith('/portal');
  const isExcluded =
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/floating-timer' ||
    pathname === '/' ||
    isClientPortalRoute;
  const showNavbar = !isExcluded && !!user;

  // En vistas con diseño Zero-Scroll de alta densidad (Taskflow, Área Cliente y Portal Cliente), fijar altura exacta sin scroll global de ventana
  const isZeroScrollApp =
    pathname?.startsWith('/apps/taskflow') ||
    pathname?.startsWith('/apps/archivos') ||
    pathname === '/clientes';

  return (
    <div
      className={`w-full ${isClientPortalRoute ? 'bg-[#F8F6FC]' : 'bg-[#F4F5F7]'} flex flex-col min-w-0 max-w-full overflow-x-hidden ${
        isZeroScrollApp ? 'h-screen max-h-screen overflow-hidden' : 'min-h-screen'
      }`}
    >
      {showNavbar && (
        <div ref={registerNavbarElement} className="sticky top-0 z-50 w-full">
          <div className={isLayoutCollapsed ? 'hidden' : 'block'}>
            <Navbar />
          </div>
          <GlobalLayoutCollapseHandle />
        </div>
      )}
      <div
        ref={registerStageElement}
        className={`flex-1 flex flex-col w-full min-w-0 max-w-full ${
          isZeroScrollApp ? 'min-h-0 overflow-hidden' : ''
        }`}
      >
        {children}
      </div>
      {!isClientPortalRoute && <MandatoryPasswordResetModal />}
    </div>
  );
}

/**
 * AppShell: Mantiene la barra de navegación (Navbar) permanentemente montada
 * en la raíz de la suite para evitar que al cambiar de página se desmonte,
 * destruya el DOM o repita transiciones/saltos en la pastilla morada deslizante.
 */
export function AppShell({ children }: AppShellProps) {
  return (
    <LayoutCollapseProvider>
      <AppShellInner>{children}</AppShellInner>
    </LayoutCollapseProvider>
  );
}
