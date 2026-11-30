import { useEffect, useState } from 'react';

export interface LogoThemePalette {
  /** Color de fondo degradado pastel sobre blanco */
  bannerGradient: string;
  /** Color del borde del recuadro principal y de la caja del logo */
  borderColor: string;
  /** Sombra suave tintada con el color de marca */
  boxShadow: string;
  /** Color oscuro con contraste garantizado para texto blanco en el badge superior */
  badgeBg: string;
  /** Color de tinta oscuro armonizado para el nombre de la empresa */
  titleColor: string;
  /** Color de acento para etiquetas como "Cambiar Cliente:" y divisor */
  labelColor: string;
  /** Color suave para el divisor vertical */
  dividerColor: string;
}

const paletteCache = new Map<string, LogoThemePalette | null>();
const pendingCache = new Map<string, Promise<LogoThemePalette | null>>();

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;

  if (d === 0) return [0, 0, l];

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case rn:
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
      break;
    case gn:
      h = (bn - rn) / d + 2;
      break;
    case bn:
      h = (rn - gn) / d + 4;
      break;
  }
  return [h * 60, s, l];
}

function hslString(h: number, s: number, l: number, alpha = 1): string {
  const hh = Math.round(((h % 360) + 360) % 360);
  const ss = Math.round(Math.max(0, Math.min(1, s)) * 100);
  const ll = Math.round(Math.max(0, Math.min(1, l)) * 100);
  return alpha < 1
    ? `hsla(${hh}, ${ss}%, ${ll}%, ${alpha})`
    : `hsl(${hh}, ${ss}%, ${ll}%)`;
}

/**
 * Calcula una luminosidad segura para fondo de badges con texto blanco (`#FFFFFF`)
 * ajustando tonos con alta luminosidad perceptual (amarillos, cianes y verdes).
 */
function safeBadgeLightness(h: number): number {
  if (h >= 38 && h <= 195) return 0.30;
  return 0.37;
}

function buildPaletteFromRgb(r: number, g: number, b: number, r2?: number, g2?: number, b2?: number): LogoThemePalette {
  const [h, s] = rgbToHsl(r, g, b);
  const brandSat = Math.max(0.42, Math.min(0.85, s));

  const pastelMain = `rgba(${r}, ${g}, ${b}, 0.14)`;
  const pastelCenter =
    r2 !== undefined && g2 !== undefined && b2 !== undefined
      ? `rgba(${r2}, ${g2}, ${b2}, 0.22)`
      : `rgba(${r}, ${g}, ${b}, 0.22)`;

  const borderColor = hslString(h, brandSat, 0.44);
  const badgeBg = hslString(h, Math.min(0.82, brandSat), safeBadgeLightness(h));
  const titleColor = hslString(h, Math.min(0.55, brandSat), 0.18);
  const labelColor = hslString(h, Math.min(0.75, brandSat), 0.33);
  const dividerColor = `rgba(${r}, ${g}, ${b}, 0.32)`;

  return {
    bannerGradient: `linear-gradient(90deg, ${pastelMain} 0%, ${pastelCenter} 50%, ${pastelMain} 100%), #FFFFFF`,
    borderColor,
    boxShadow: `0 6px 20px -4px rgba(${r}, ${g}, ${b}, 0.18)`,
    badgeBg,
    titleColor,
    labelColor,
    dividerColor,
  };
}

/**
 * Analiza un logotipo (URL local `/logos/*.webp` o dataURL base64) sobre un canvas
 * descartando blancos, negros y grises neutros para devolver una paleta pastel corporativa.
 * Devuelve `null` si el logo es puramente monocromo o no se puede leer (usa el tema por defecto).
 */
export async function extractPaletteFromLogo(logoUrl?: string | null): Promise<LogoThemePalette | null> {
  if (typeof window === 'undefined' || !logoUrl) return null;

  if (paletteCache.has(logoUrl)) {
    return paletteCache.get(logoUrl) ?? null;
  }

  const existingPromise = pendingCache.get(logoUrl);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = new Promise<LogoThemePalette | null>((resolve) => {
    const img = new window.Image();
    if (!logoUrl.startsWith('data:') && !logoUrl.startsWith('/')) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          paletteCache.set(logoUrl, null);
          resolve(null);
          return;
        }

        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Agrupamos por 18 sectores de tono (20 grados cada uno) para evitar que blanco/negro dominen
        const buckets = Array.from({ length: 18 }, () => ({
          score: 0,
          rSum: 0,
          gSum: 0,
          bSum: 0,
          weightSum: 0,
        }));

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 140) continue;

          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const [h, s, l] = rgbToHsl(r, g, b);
          // Descartar blanco, negro y grises apagados
          if (l < 0.13 || l > 0.90 || s < 0.18) continue;

          const bucketIndex = Math.floor(((h % 360) + 360) % 360 / 20) % 18;
          // Dar mayor peso a píxeles bien saturados y luminancia media
          const lWeight = 1 - Math.abs(l - 0.5) * 0.9;
          const weight = s * s * Math.max(0.25, lWeight) * (a / 255);

          const bkt = buckets[bucketIndex];
          bkt.score += weight;
          bkt.rSum += r * weight;
          bkt.gSum += g * weight;
          bkt.bSum += b * weight;
          bkt.weightSum += weight;
        }

        const sorted = buckets
          .map((bkt, idx) => ({ ...bkt, idx }))
          .filter((bkt) => bkt.weightSum > 0.4)
          .sort((a, b) => b.score - a.score);

        if (sorted.length === 0) {
          paletteCache.set(logoUrl, null);
          resolve(null);
          return;
        }

        const primary = sorted[0];
        const pr = Math.round(primary.rSum / primary.weightSum);
        const pg = Math.round(primary.gSum / primary.weightSum);
        const pb = Math.round(primary.bSum / primary.weightSum);

        // Buscar un color secundario relevante si el logo es bicolor (ej. al menos 30% del primario y distinto tono)
        const secondary = sorted.find((bkt, idx) => {
          if (idx === 0) return false;
          const diff = Math.abs(bkt.idx - primary.idx);
          const hueDist = Math.min(diff, 18 - diff);
          return hueDist >= 2 && bkt.score >= primary.score * 0.3;
        });

        const palette = secondary
          ? buildPaletteFromRgb(
              pr,
              pg,
              pb,
              Math.round(secondary.rSum / secondary.weightSum),
              Math.round(secondary.gSum / secondary.weightSum),
              Math.round(secondary.bSum / secondary.weightSum)
            )
          : buildPaletteFromRgb(pr, pg, pb);

        paletteCache.set(logoUrl, palette);
        resolve(palette);
      } catch {
        paletteCache.set(logoUrl, null);
        resolve(null);
      }
    };

    img.onerror = () => {
      paletteCache.set(logoUrl, null);
      resolve(null);
    };

    img.src = logoUrl;
  }).finally(() => {
    pendingCache.delete(logoUrl);
  });

  pendingCache.set(logoUrl, promise);
  return promise;
}

/**
 * Hook compartido para obtener de forma reactiva y cacheada la paleta de color del logotipo.
 */
export function useLogoTheme(logoUrl?: string | null): LogoThemePalette | null {
  const [theme, setTheme] = useState<LogoThemePalette | null>(() =>
    logoUrl && paletteCache.has(logoUrl) ? paletteCache.get(logoUrl) ?? null : null
  );

  useEffect(() => {
    let cancelled = false;
    if (!logoUrl) {
      setTheme(null);
      return;
    }

    if (paletteCache.has(logoUrl)) {
      setTheme(paletteCache.get(logoUrl) ?? null);
      return;
    }

    extractPaletteFromLogo(logoUrl).then((palette) => {
      if (!cancelled) {
        setTheme(palette);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [logoUrl]);

  return theme;
}
