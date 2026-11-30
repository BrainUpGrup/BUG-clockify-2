import React from 'react';

interface AnimatedDownloadIconProps {
  className?: string;
}

/**
 * Icono vectorial SVG de descarga con bandeja inferior fija y flecha móvil:
 * al pasar el ratón por un contenedor con `group/download`, la flecha cae suavemente
 * dentro de la bandeja y vuelve a su posición original.
 */
export function AnimatedDownloadIcon({ className = 'h-4 w-4' }: AnimatedDownloadIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${className} shrink-0 overflow-visible`}
      aria-hidden="true"
    >
      {/* Bandeja inferior fija */}
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />

      {/* Flecha que baja hacia la bandeja al pasar el ratón */}
      <g className="download-arrow-anim">
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" x2="12" y1="15" y2="3" />
      </g>
    </svg>
  );
}
