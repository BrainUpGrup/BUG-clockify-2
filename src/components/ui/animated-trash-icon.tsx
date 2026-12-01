'use client';

import React from 'react';
import { Company } from '@/types/database';
import { useResolvedCompanyLogoSrc } from '@/components/ui/company-logo';

interface AnimatedTrashIconProps {
  className?: string;
  /** Empresa asociada al registro/elemento que se va a eliminar */
  company?: Pick<Company, 'id' | 'name' | 'logo_url'> | null;
  companyId?: string;
  companyName?: string | null;
  logoUrl?: string | null;
}

/**
 * Icono vectorial SVG de papelera con secuencia animada al pasar el ratón (`group/trash`):
 * 1. Entra una mano por la esquina superior derecha, agarra la tapa y se la lleva hasta desaparecer.
 * 2. Cae el logotipo de la empresa del registro (o de la empresa activa en curso) dentro del cubo abierto.
 * 3. Vuelve a aparecer la mano con la tapa, la coloca encima y la suelta.
 */
export function AnimatedTrashIcon({
  className = 'h-4 w-4',
  company,
  companyId,
  companyName,
  logoUrl,
}: AnimatedTrashIconProps) {
  const { src, hasError, handleError } = useResolvedCompanyLogoSrc({
    company,
    logoUrl,
    companyId,
    name: companyName,
    fallbackToActiveCompany: !company && !companyId && !companyName && !logoUrl,
  });

  const fallingLogoSrc = src && !hasError ? src : '/isotipo.svg';

  return (
    <span className={`relative inline-flex items-center justify-center overflow-visible ${className}`}>
      {/* Logotipo de la empresa del registro (o empresa en curso) cayendo dentro de la papelera */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={fallingLogoSrc}
        alt=""
        aria-hidden="true"
        onError={src && !hasError ? handleError : undefined}
        className="trash-logo-anim pointer-events-none absolute left-1/2 top-1/2 -ml-[6px] -mt-[6px] h-[12px] w-[12px] rounded-[2px] bg-white/95 p-[0.5px] opacity-0 object-contain z-10 shadow-2xs"
      />

      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-full w-full overflow-visible"
        aria-hidden="true"
      >
        {/* Mano que agarra el asa de la tapa y vuelve a colocarla */}
        <g className="trash-hand-anim opacity-0 pointer-events-none">
          {/* Muñeca / brazo entrando hacia arriba-derecha */}
          <path d="M13.5 1.8L16 -1.2" strokeWidth={2.2} />
          {/* Palma y dedos sujetando el asa superior */}
          <path
            d="M9.5 3.8C9.2 2.4 10.2 1.2 11.7 1.2h2.2c1.2 0 2.1.8 2.1 2v1.3c0 .6-.4 1-1 1h-4.4c-.6 0-1.1-.4-1.1-1v-.7z"
            fill="white"
            stroke="currentColor"
            strokeWidth={1.6}
          />
          <line x1="11.4" y1="1.6" x2="11.4" y2="3.6" strokeWidth={1.3} />
          <line x1="13.2" y1="1.6" x2="13.2" y2="3.6" strokeWidth={1.3} />
        </g>

        {/* Tapa completa (barra + asa) que se lleva y devuelve la mano */}
        <g className="trash-lid-anim">
          <path d="M3 6h18" />
          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
        </g>

        {/* Cubo de la papelera con rebote suave al recibir el logo */}
        <g className="trash-bin-anim">
          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
          <line x1="10" x2="10" y1="11" y2="17" />
          <line x1="14" x2="14" y1="11" y2="17" />
        </g>
      </svg>
    </span>
  );
}
