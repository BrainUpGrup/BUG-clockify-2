import React from 'react';

interface AnimatedClockIconProps {
  className?: string;
}

/**
 * Icono vectorial SVG de reloj con capas SVG superpuestas centradas en el eje (12, 12):
 * al rotar cada elemento <svg> sobre `origin-center` (50% 50% HTML), se evitan los
 * saltos de `transform-origin` propios de nodos SVG internos y ambas manecillas dan
 * 1 vuelta y media (540deg) de forma totalmente fluida.
 */
export function AnimatedClockIcon({ className = 'h-4 w-4' }: AnimatedClockIconProps) {
  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
      {/* Esfera fija y eje central */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-full w-full"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <circle cx="12" cy="12" r="0.8" fill="currentColor" stroke="none" />
      </svg>

      {/* Manecilla larga (minutero) rotando sobre el centro exacto del contenedor */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="clock-minute-anim origin-center pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <path d="M12 12V6.2" />
      </svg>

      {/* Manecilla corta (horaria) rotando sobre el centro exacto del contenedor */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="clock-hour-anim origin-center pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <path d="M12 12L15.6 13.8" />
      </svg>
    </span>
  );
}
