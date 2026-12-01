'use client';

import React from 'react';
import { LogoAnimationProfile } from '@/lib/logo-animations';

interface LogoAccentOverlayProps {
  profile: LogoAnimationProfile;
}

/**
 * Capa SVG micro-animada superpuesta al logotipo.
 * Permanece oculta en reposo (`opacity: 0`) y cobra vida durante la bienvenida o hover.
 */
export function LogoAccentOverlay({ profile }: LogoAccentOverlayProps) {
  const { accent, accentColor, secondaryColor } = profile;
  const secondary = secondaryColor || accentColor;

  if (accent === 'none') return null;

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] z-10"
    >
      {/* Barrido diagonal de luz limpio (usado en legales, minimalistas, arquitectura y sheen) */}
      {(accent === 'sheen-diagonal' ||
        accent === 'scholar-glint' ||
        accent === 'leaf-shine' ||
        accent === 'wing-gleam') && (
        <span
          className="logo-sheen-bar absolute -inset-y-4 w-1/2 opacity-0"
          style={{
            background: `linear-gradient(105deg, transparent 20%, rgba(255,255,255,0.75) 48%, ${accentColor}33 58%, transparent 80%)`,
          }}
        />
      )}

      {/* Alehuub: pulso turquesa concéntrico alrededor del punto inferior derecho */}
      {accent === 'cyan-ping' && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <circle
            cx="84.2"
            cy="68.4"
            r="9.2"
            fill="none"
            stroke={accentColor}
            strokeWidth="2.4"
            className="logo-svg-ping opacity-0"
          />
        </svg>
      )}

      {/* Cafes Pont / Hostelería: tres hilos suaves de vapor subiendo */}
      {accent === 'coffee-steam' && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <path
            d="M32 23 C29 17, 35 11, 32 5"
            fill="none"
            stroke={accentColor}
            strokeWidth="2.3"
            strokeLinecap="round"
            className="logo-svg-steam-1 opacity-0"
          />
          <path
            d="M50 22 C47 15, 54 9, 50 3"
            fill="none"
            stroke="#EA580C"
            strokeWidth="2.3"
            strokeLinecap="round"
            className="logo-svg-steam-2 opacity-0"
          />
          <path
            d="M68 23 C65 17, 71 11, 68 5"
            fill="none"
            stroke={accentColor}
            strokeWidth="2.2"
            strokeLinecap="round"
            className="logo-svg-steam-3 opacity-0"
          />
        </svg>
      )}

      {/* Volttium: impulsos eléctricos nítidos viajando por dentro de sus 3 pistas blancas reales */}
      {accent === 'volt-circuit' && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <circle cx="39" cy="34.4" r="3.2" fill="#FEF08A" className="logo-svg-spark-1 opacity-0" />
          <circle cx="38.9" cy="53" r="3.2" fill="#FEF08A" className="logo-svg-spark-2 opacity-0" />
          <circle cx="65.6" cy="59" r="3.2" fill="#FEF08A" className="logo-svg-spark-3 opacity-0" />
          <path
            pathLength={100}
            d="M45.5 31.2 L53 26.8 L64 33.2 L77.5 24.8"
            fill="none"
            stroke="#F97316"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="logo-svg-volt-trace-1 opacity-0"
          />
          <path
            pathLength={100}
            d="M45.2 49.8 L53.2 44.5 L64.2 41.2 L84.8 29.5"
            fill="none"
            stroke="#F97316"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="logo-svg-volt-trace-2 opacity-0"
          />
          <path
            pathLength={100}
            d="M71.5 56.5 L81.8 51.4 L81.5 37.8 L86.2 35"
            fill="none"
            stroke="#F97316"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="logo-svg-volt-trace-3 opacity-0"
          />
        </svg>
      )}

      {/* Valherum: señal recorriendo el laberinto tecnológico izquierdo */}
      {accent === 'circuit-sparks' && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <path
            pathLength={100}
            d="M25 38 L32 38 L32 51 L19 51 L19 64 L32 64 L32 78"
            fill="none"
            stroke="#14B8A6"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="logo-svg-volt-trace-1 opacity-0"
          />
          <circle cx="25" cy="38" r="2.6" fill="#14B8A6" className="logo-svg-spark-1 opacity-0" />
          <circle cx="24" cy="77" r="2.6" fill="#0F766E" className="logo-svg-spark-2 opacity-0" />
        </svg>
      )}

      {/* Sibelmed: onda médica ECG ajustada bajo la base del logotipo */}
      {accent === 'ecg-wave' && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <path
            pathLength={100}
            d="M15 63 L36 63 L41 54 L46 70 L51 57 L56 63 L83 63"
            fill="none"
            stroke={accentColor}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="logo-svg-ecg opacity-0"
          />
        </svg>
      )}

      {/* Amore di Cuore / MG Things: destellos de diamante / joya */}
      {(accent === 'diamond-sparkle' || accent === 'jewel-sparkles') && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <path
            d="M50 6 L52.2 12 L58.2 14.2 L52.2 16.4 L50 22.4 L47.8 16.4 L41.8 14.2 L47.8 12 Z"
            fill={accentColor}
            className="logo-svg-twinkle-1 opacity-0"
          />
          <path
            d="M20 22 L21.5 26 L25.5 27.5 L21.5 29 L20 33 L18.5 29 L14.5 27.5 L18.5 26 Z"
            fill="#F59E0B"
            className="logo-svg-twinkle-2 opacity-0"
          />
          <path
            d="M80 22 L81.5 26 L85.5 27.5 L81.5 29 L80 33 L78.5 29 L74.5 27.5 L78.5 26 Z"
            fill={accentColor}
            className="logo-svg-twinkle-3 opacity-0"
          />
        </svg>
      )}

      {/* Rocamora Dental: brillo limpio sobre el arco azul real */}
      {accent === 'enamel-gleam' && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <path
            d="M81 13 L83.5 19.5 L90 22 L83.5 24.5 L81 31 L78.5 24.5 L72 22 L78.5 19.5 Z"
            fill={accentColor}
            className="logo-svg-twinkle-1 opacity-0"
          />
          <path
            d="M30 70 L31.8 74.5 L36.5 76.2 L31.8 78 L30 82.5 L28.2 78 L23.5 76.2 L28.2 74.5 Z"
            fill="#38BDF8"
            className="logo-svg-twinkle-2 opacity-0"
          />
        </svg>
      )}

      {/* Senkkai: tajo limpio diagonal exacto sobre la línea de partición */}
      {accent === 'katana-glint' && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <line
            pathLength={100}
            x1="4"
            y1="84.96"
            x2="96"
            y2="15.04"
            stroke="#64748B"
            strokeWidth="2.8"
            strokeLinecap="round"
            className="logo-svg-slash opacity-0"
          />
          <line
            pathLength={100}
            x1="4"
            y1="84.96"
            x2="96"
            y2="15.04"
            stroke="#FFFFFF"
            strokeWidth="1.5"
            strokeLinecap="round"
            className="logo-svg-slash opacity-0"
          />
        </svg>
      )}

      {/* JDG / Soyco: estelas suaves de velocidad */}
      {accent === 'speed-lines' && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <line x1="6" y1="38" x2="26" y2="38" stroke={accentColor} strokeWidth="2.4" strokeLinecap="round" className="logo-svg-speed-1 opacity-0" />
          <line x1="4" y1="50" x2="22" y2="50" stroke={accentColor} strokeWidth="2.4" strokeLinecap="round" className="logo-svg-speed-2 opacity-0" />
          <line x1="8" y1="62" x2="28" y2="62" stroke={accentColor} strokeWidth="2.4" strokeLinecap="round" className="logo-svg-speed-3 opacity-0" />
        </svg>
      )}

      {/* Brain Up / BNI / Kine3: chispas sinápticas / nodos */}
      {(accent === 'synapse-sparks' || accent === 'node-cluster' || accent === 'kinetic-dots') && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <circle cx="22" cy="24" r="3" fill={accentColor} className="logo-svg-spark-1 opacity-0" />
          <circle cx="80" cy="22" r="3.2" fill={secondary} className="logo-svg-spark-2 opacity-0" />
          <circle cx="82" cy="76" r="2.8" fill={accentColor} className="logo-svg-spark-3 opacity-0" />
        </svg>
      )}

      {/* AortaHub / Coral / Navy Aura: halo radial suave */}
      {(accent === 'arterial-halo' || accent === 'sonar-ring' || accent === 'navy-aura') && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <circle
            cx="50"
            cy="50"
            r="38"
            fill="none"
            stroke={accentColor}
            strokeWidth="2.2"
            className="logo-svg-ring opacity-0"
          />
        </svg>
      )}

      {/* Aonchip / Cervi: ondas de señal o eco-agua */}
      {(accent === 'signal-arcs' || accent === 'eco-ripples') && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <path
            d="M36 22 Q50 13 64 22"
            fill="none"
            stroke={accentColor}
            strokeWidth="2.3"
            strokeLinecap="round"
            className="logo-svg-arc-1 opacity-0"
          />
          <path
            d="M29 15 Q50 3 71 15"
            fill="none"
            stroke={accentColor}
            strokeWidth="2"
            strokeLinecap="round"
            className="logo-svg-arc-2 opacity-0"
          />
        </svg>
      )}

      {/* El Se7 Restaurant: chispitas cálidas de brasa */}
      {accent === 'ember-sparks' && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <circle cx="32" cy="24" r="2.5" fill="#F59E0B" className="logo-svg-steam-1 opacity-0" />
          <circle cx="52" cy="18" r="2.2" fill="#DC2626" className="logo-svg-steam-2 opacity-0" />
          <circle cx="68" cy="24" r="2.5" fill="#F59E0B" className="logo-svg-steam-3 opacity-0" />
        </svg>
      )}

      {/* Viver Cleantech: moléculas verdes flotando */}
      {accent === 'clean-molecules' && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <circle cx="20" cy="34" r="3" fill={accentColor} className="logo-svg-steam-1 opacity-0" />
          <circle cx="28" cy="22" r="2.2" fill="#86EFAC" className="logo-svg-steam-2 opacity-0" />
          <circle cx="78" cy="26" r="2.6" fill={accentColor} className="logo-svg-steam-3 opacity-0" />
        </svg>
      )}

      {/* Legends / Splendid / Asovall / CMYK / Alpha / Asmedic: brillos focalizados */}
      {(accent === 'stage-lights' ||
        accent === 'confetti-glints' ||
        accent === 'duo-prism' ||
        accent === 'core-glow' ||
        accent === 'cmyk-halo' ||
        accent === 'orbit-spark') && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <circle cx="22" cy="22" r="3" fill={accentColor} className="logo-svg-twinkle-1 opacity-0" />
          <circle cx="78" cy="22" r="3" fill={secondary} className="logo-svg-twinkle-2 opacity-0" />
          <circle cx="78" cy="78" r="2.6" fill={accentColor} className="logo-svg-twinkle-3 opacity-0" />
        </svg>
      )}

      {/* MSJ Technology: línea de escaneo tecnológico */}
      {accent === 'tech-scan' && (
        <span
          className="logo-tech-scan-bar absolute inset-x-2 h-1 rounded-full opacity-0"
          style={{
            background: `linear-gradient(90deg, transparent, ${accentColor}, #06B6D4, transparent)`,
          }}
        />
      )}

      {/* Santos: línea arquitectónica limpia inferior */}
      {accent === 'arch-rule' && (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <line
            x1="20"
            y1="78"
            x2="80"
            y2="78"
            stroke={accentColor}
            strokeWidth="2.2"
            strokeLinecap="round"
            className="logo-svg-arch-rule opacity-0"
          />
        </svg>
      )}
    </span>
  );
}
