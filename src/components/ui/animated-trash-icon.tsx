'use client';

import React from 'react';

interface AnimatedTrashIconProps {
  className?: string;
}

/**
 * Icono vectorial SVG de papelera con secuencia animada al pasar el ratón (`group/trash`):
 * 1. Entra una mano por la esquina superior derecha, agarra la tapa y se la lleva hasta desaparecer.
 * 2. Cae el isotipo de Brain Up dentro del cubo abierto (con ligero rebote del cubo).
 * 3. Vuelve a aparecer la mano con la tapa, la coloca encima y la suelta.
 */
export function AnimatedTrashIcon({ className = 'h-4 w-4' }: AnimatedTrashIconProps) {
  return (
    <span className={`relative inline-flex items-center justify-center overflow-visible ${className}`}>
      {/* Isotipo de Brain Up cayendo dentro de la papelera abierta */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/isotipo.svg"
        alt=""
        aria-hidden="true"
        className="trash-logo-anim pointer-events-none absolute left-1/2 top-1/2 -ml-[5.5px] -mt-[5.5px] h-[11px] w-[11px] opacity-0 object-contain z-10"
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
