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
  const rawId = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const wineClipId = `se7-wine-clip-${rawId}`;
  const wineGradId = `se7-wine-grad-${rawId}`;
  const stageGradId = `se7-stage-grad-${rawId}`;
  const steakGradId = `se7-steak-grad-${rawId}`;

  if (accent === 'none') return null;

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 ${
        accent === 'ember-sparks' ? 'overflow-visible' : 'overflow-hidden'
      } rounded-[inherit] z-10`}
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

      {/* El Se7 Restaurant: escena gastronómica cinematográfica — sirve vino tinto en copa de cristal y pincha bocado a la brasa con el tenedor */}
      {accent === 'ember-sparks' && (
        <svg
          viewBox="0 0 100 100"
          className="pointer-events-none absolute -inset-2.5 w-[calc(100%+20px)] h-[calc(100%+20px)] overflow-visible"
        >
          <defs>
            <radialGradient id={stageGradId} cx="50%" cy="48%" r="52%">
              <stop offset="0%" stopColor="#FFFDF9" stopOpacity="0.98" />
              <stop offset="78%" stopColor="#FDF6EC" stopOpacity="0.96" />
              <stop offset="100%" stopColor="#F5E9D6" stopOpacity="0.94" />
            </radialGradient>
            <linearGradient id={wineGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#E11D48" />
              <stop offset="45%" stopColor="#9F1239" />
              <stop offset="100%" stopColor="#4C0519" />
            </linearGradient>
            <linearGradient id={steakGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#C2410C" />
              <stop offset="55%" stopColor="#9A3412" />
              <stop offset="100%" stopColor="#6C210A" />
            </linearGradient>
            <clipPath id={wineClipId}>
              <path d="M 16.6 43 C 15.6 57.5, 20.8 66.4, 30 66.4 C 39.2 66.4, 44.4 57.5, 43.4 43 Z" />
            </clipPath>
          </defs>

          {/* Medallón cálido de escena para nitidez absoluta */}
          <circle
            cx="50"
            cy="50"
            r="46"
            fill={`url(#${stageGradId})`}
            stroke="#C8B398"
            strokeWidth="1.5"
            className="logo-svg-se7-backdrop opacity-0"
          />

          {/* Chorro parabólico vivo de vino tinto cayendo desde la boca de la botella (28.2, 25.5) al cáliz */}
          <path
            pathLength={100}
            d="M 28.2 25.5 Q 30.6 35, 30 61"
            fill="none"
            stroke="#9F1239"
            strokeWidth="3.4"
            strokeLinecap="round"
            className="logo-svg-se7-stream opacity-0"
          />
          <path
            pathLength={100}
            d="M 28 26.3 Q 30.2 35, 29.7 60"
            fill="none"
            stroke="#FDA4AF"
            strokeWidth="1.15"
            strokeLinecap="round"
            className="logo-svg-se7-stream opacity-0"
          />

          {/* Copa de vino de cristal con llenado ondulante de vino tinto */}
          <g className="logo-svg-se7-glass opacity-0">
            {/* Sombra suave bajo el pie de la copa */}
            <ellipse cx="30" cy="85.5" rx="10.5" ry="2.2" fill="#78350F" fillOpacity="0.18" />

            {/* Vino subiendo y ondulando dentro del cáliz */}
            <g clipPath={`url(#${wineClipId})`}>
              <g className="logo-svg-se7-wine-fill">
                <path
                  d="M 2 48.2 Q 16 44.8, 30 48.2 T 58 48.2 L 58 72 L 2 72 Z"
                  fill={`url(#${wineGradId})`}
                />
                <ellipse cx="30" cy="48.2" rx="13.5" ry="2.2" fill="#FB7185" fillOpacity="0.85" />
                <path
                  d="M 21 53 C 21.5 58.5, 24.5 62.5, 28 64.2"
                  fill="none"
                  stroke="#FDA4AF"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  opacity="0.55"
                />
              </g>
            </g>

            {/* Gotitas rubí de salpicadura al caer el vino */}
            <g className="logo-svg-se7-droplets opacity-0">
              <circle cx="24.5" cy="40" r="1.7" fill="#BE123C" />
              <circle cx="35.5" cy="38.5" r="1.4" fill="#E11D48" />
              <circle cx="30.2" cy="36.2" r="1.2" fill="#9F1239" />
            </g>

            {/* Contorno cristalino de la copa, tallo y base */}
            <path
              d="M 16 42.5 C 14.8 58, 20.5 67.4, 30 67.4 C 39.5 67.4, 45.2 58, 44 42.5"
              fill="none"
              stroke="#1E293B"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <ellipse
              cx="30"
              cy="42.5"
              rx="14"
              ry="2.3"
              fill="#FFFFFF"
              fillOpacity="0.45"
              stroke="#1E293B"
              strokeWidth="1.9"
            />
            <line
              x1="30"
              y1="67.4"
              x2="30"
              y2="83.5"
              stroke="#1E293B"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M 20.5 84.5 Q 30 82 39.5 84.5"
              fill="none"
              stroke="#1E293B"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            {/* Brillo especular de cristal */}
            <path
              d="M 19.6 46.8 C 19.2 54.5, 22 60.8, 25.5 63.4"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              strokeLinecap="round"
              opacity="0.9"
            />
          </g>

          {/* Botella bordelesa de sumiller que entra, se inclina 18° para servir y corta la gota */}
          <g className="logo-svg-se7-bottle opacity-0">
            <g transform="translate(28.2, 25.5) rotate(-72)">
              {/* Cuerpo de botella bordelesa apuntando hacia la boca en (0,0) */}
              <path
                d="M -1.8 0 L -1.8 -7 C -1.8 -9.8, -5.3 -11, -5.3 -14.5 L -5.3 -26 C -5.3 -27.6, -4.1 -28.4, -2.3 -28.4 L 2.3 -28.4 C 4.1 -28.4, 5.3 -27.6, 5.3 -26 L 5.3 -14.5 C 5.3 -11, 1.8 -9.8, 1.8 -7 L 1.8 0 Z"
                fill="#18181B"
                stroke="#09090B"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
              {/* Cápsula burdeos en el gollete */}
              <rect x="-2" y="-4" width="4" height="4" rx="0.8" fill="#9F1239" />
              {/* Etiqueta crema/dorada de bodega */}
              <rect x="-4.1" y="-22.5" width="8.2" height="7" rx="1" fill="#FEF3C7" stroke="#D97706" strokeWidth="0.9" />
              <line x1="-2.4" y1="-19.5" x2="2.4" y2="-19.5" stroke="#92400E" strokeWidth="1.05" strokeLinecap="round" />
              {/* Reflejo lateral del vidrio */}
              <line x1="-3.4" y1="-14" x2="-3.4" y2="-25" stroke="#FFFFFF" strokeWidth="1.05" strokeLinecap="round" opacity="0.38" />
            </g>
          </g>

          {/* Sombra del bocado sobre la mesa (se encoge cuando el tenedor lo levanta) */}
          <ellipse
            cx="72"
            cy="77.5"
            rx="13.5"
            ry="3"
            fill="#78350F"
            fillOpacity="0.22"
            className="logo-svg-se7-shadow opacity-0"
          />

          {/* Destello sabroso en el instante exacto del pinchazo */}
          <g className="logo-svg-se7-pinch-pop opacity-0" stroke="#D97706" strokeWidth="2.1" strokeLinecap="round">
            <line x1="59.5" y1="56" x2="55" y2="51.5" />
            <line x1="84.5" y1="56" x2="89" y2="51.5" />
            <line x1="72" y1="50.5" x2="72" y2="45" />
          </g>

          {/* Bocado jugoso de carne a la brasa (se pincha y sube enganchado al tenedor) */}
          <g className="logo-svg-se7-morsel opacity-0">
            {/* Pieza carnosa */}
            <path
              d="M 58.5 68.5 C 58.5 62, 63.8 59.5, 72 59.5 C 80.2 59.5, 85.5 62, 85.5 68.5 C 85.5 74, 80.2 76, 72 76 C 63.8 76, 58.5 74, 58.5 68.5 Z"
              fill="#7C2D12"
              stroke="#3B1104"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            {/* Costra dorada superior a la brasa */}
            <path
              d="M 60.8 66 C 60.8 61.8, 65.4 60.2, 72 60.2 C 78.6 60.2, 83.2 61.8, 83.2 66 C 83.2 69.2, 78.6 70.8, 72 70.8 C 65.4 70.8, 60.8 69.2, 60.8 66 Z"
              fill={`url(#${steakGradId})`}
            />
            {/* Marcas de parrilla (brasa de carbó) */}
            <path
              d="M 65 62.2 L 68 68.8 M 71 61.8 L 74 68.8 M 77 62.2 L 79.6 68.4"
              stroke="#270901"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
            {/* Hendiduras exactas donde penetran las 3 púas */}
            <circle cx="66.5" cy="64.3" r="1.15" fill="#270901" />
            <circle cx="71.8" cy="65.1" r="1.15" fill="#270901" />
            <circle cx="77" cy="64.3" r="1.15" fill="#270901" />
            {/* Brillo jugoso */}
            <path
              d="M 63.5 64 C 65.5 62.5, 68.5 62.2, 71 62.5"
              fill="none"
              stroke="#FDBA74"
              strokeWidth="1.4"
              strokeLinecap="round"
              opacity="0.78"
            />
            {/* Hilo cálido de humo de brasa */}
            <path
              d="M 80.5 56.5 C 78.5 52.5, 83.5 49.5, 81 45.5"
              fill="none"
              stroke="#EA580C"
              strokeWidth="1.6"
              strokeLinecap="round"
              opacity="0.72"
            />
          </g>

          {/* Tenedor real que sale del escudo (51,32), baja con fuerza, pincha la carne y la levanta */}
          <g
            className="logo-svg-se7-fork opacity-0"
            stroke="#18181B"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          >
            {/* Mango estilizado ligeramente inclinado con brillo de acero */}
            <path d="M 79 20 L 73.2 49.5" strokeWidth="3.1" />
            <path d="M 78.5 21.5 L 74.6 41" stroke="#E4E4E7" strokeWidth="1.05" />
            {/* Hombro curvo del tenedor */}
            <path d="M 67.2 52 C 67.8 49, 78.2 49.5, 78.2 52.5" strokeWidth="2.35" />
            {/* 3 púas clavándose en el bocado */}
            <line x1="67.5" y1="52" x2="66.5" y2="64.2" strokeWidth="2.1" />
            <line x1="72.8" y1="51.2" x2="71.8" y2="65" strokeWidth="2.1" />
            <line x1="78" y1="52.3" x2="77" y2="64.2" strokeWidth="2.1" />
          </g>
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
