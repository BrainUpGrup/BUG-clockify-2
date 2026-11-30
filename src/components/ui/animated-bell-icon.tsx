import React from 'react';

interface AnimatedBellIconProps {
  className?: string;
  /** Cuando es true, la campana tintinea al hacer hover sobre `group/bell`. */
  hasAlerts?: boolean;
  /** Activa un ciclo puntual de tintineo cuando llega un aviso nuevo. */
  triggerRing?: boolean;
}

/**
 * Icono vectorial SVG de campana con badajo móvil:
 * - Si hay avisos pendientes (`hasAlerts`), hace un balanceo suave durante 0.55s al pasar el ratón (`group/bell`).
 * - Si `triggerRing` se activa por llegada de un aviso nuevo, tintinea una vez automáticamente.
 */
export function AnimatedBellIcon({
  className = 'h-5 w-5',
  hasAlerts = false,
  triggerRing = false,
}: AnimatedBellIconProps) {
  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${
        hasAlerts ? 'bell-has-alerts' : ''
      } ${triggerRing ? 'bell-ring-once' : ''} ${className}`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="bell-body-anim origin-[50%_14%] h-full w-full"
        aria-hidden="true"
      >
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" className="bell-clapper-anim" />
      </svg>
    </span>
  );
}
