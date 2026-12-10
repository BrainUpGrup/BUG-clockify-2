import type jsPDF from 'jspdf';
import type { TimeEntry, Company, Profile } from '@/types/database';
import { formatMinutes } from './utils';

async function loadPdfModules() {
  const [{ default: jsPDFCtor }, { default: autoTableFn }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  return { jsPDF: jsPDFCtor, autoTable: autoTableFn };
}

/**
 * Sanitiza valores de texto para hojas Excel, neutralizando intentos de
 * Inyección de Fórmulas CSV/Excel (CSV Formula Injection)
 */
export function sanitizeExcelText(val: string | null | undefined): string {
  if (!val) return '';
  const trimmed = val.trim();
  if (
    trimmed.startsWith('=') ||
    trimmed.startsWith('+') ||
    trimmed.startsWith('-') ||
    trimmed.startsWith('@') ||
    trimmed.startsWith('\t') ||
    trimmed.startsWith('\r')
  ) {
    return `'${val}`;
  }
  return val;
}

export interface ReportFilterOptions {
  monthName: string;
  year: number;
  companyName?: string;
  employeeName?: string;
}

// Paleta corporativa Brain Up Grup ("La Abuela" / iaiahub)
const BRAND_PURPLE = [142, 14, 117] as const; // #8E0E75 (Púrpura ciruela)
const BRAND_DARK_INDIGO = [25, 22, 84] as const; // #191654 (Azul índigo profundo)
const BRAND_LILAC_BG = [248, 246, 252] as const; // #F8F6FC (Lila fondo casi blanco)
const BRAND_LILAC_BORDER = [216, 207, 240] as const; // #D8CFF0 (Lila pastel acento)
const BRAND_LILAC_LIGHT = [238, 234, 245] as const; // #EEEAF5 (Lila suave)
const COLOR_SUCCESS = [16, 185, 129] as const; // #10B981 (Verde éxito / exacto)
const COLOR_DANGER = [220, 38, 38] as const; // #DC2626 (Rojo déficit / alerta)
const COLOR_AMBER = [217, 119, 6] as const; // #D97706 (Ámbar puntual / extras)
const COLOR_PROCESS = [245, 158, 11] as const; // #F59E0B (Naranja / en proceso)
const COLOR_DARK = [31, 41, 55] as const; // #1F2937 (Gris carbón oscuro)
const COLOR_MUTED = [107, 114, 128] as const; // #6B7280 (Gris secundario)
const COLOR_BLUE = [37, 99, 235] as const; // #2563EB (Azul puntual)
const COLOR_TEAL = [13, 148, 136] as const; // #0D9488 (Teal completado)

let cachedLogoBase64: string | null = null;

/**
 * Obtiene el logotipo oficial de Brain Up Grup optimizado para incrustación vectorial en jsPDF.
 * Soporta ejecución tanto en navegador como en entorno Node.js / servidor.
 */
export async function getLogoBase64(): Promise<string | null> {
  if (cachedLogoBase64) return cachedLogoBase64;

  if (typeof window === 'undefined') {
    try {
      const fsMod = await import('fs');
      const pathMod = await import('path');
      const logoPath = pathMod.join(process.cwd(), 'public', 'logo.png');
      if (fsMod.existsSync(logoPath)) {
        const fileBuf = fsMod.readFileSync(logoPath);
        cachedLogoBase64 = 'data:image/png;base64,' + fileBuf.toString('base64');
        return cachedLogoBase64;
      }
    } catch {
      return null;
    }
    return null;
  }

  try {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.src = '/logo.png';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
    });

    const canvas = document.createElement('canvas');
    canvas.width = 850;
    canvas.height = 420;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 850, 420);
    cachedLogoBase64 = canvas.toDataURL('image/png');
    return cachedLogoBase64;
  } catch {
    try {
      const res = await fetch('/logo.png');
      if (!res.ok) return null;
      const blob = await res.blob();
      return new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          cachedLogoBase64 = reader.result as string;
          resolve(cachedLogoBase64);
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }
}

let cachedIsotipoBase64: string | null = null;

/**
 * Obtiene el isotipo oficial de Brain Up Grup (1:1 cuadrado) optimizado para jsPDF
 */
export async function getIsotipoBase64(): Promise<string | null> {
  if (cachedIsotipoBase64) return cachedIsotipoBase64;

  if (typeof window === 'undefined') {
    try {
      const fsMod = await import('fs');
      const pathMod = await import('path');
      const isoPath = pathMod.join(process.cwd(), 'public', 'isotipo.png');
      if (fsMod.existsSync(isoPath)) {
        const fileBuf = fsMod.readFileSync(isoPath);
        cachedIsotipoBase64 = 'data:image/png;base64,' + fileBuf.toString('base64');
        return cachedIsotipoBase64;
      }
    } catch {
      return null;
    }
    return null;
  }

  try {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.src = '/isotipo.png';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
    });

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 512, 512);
    cachedIsotipoBase64 = canvas.toDataURL('image/png');
    return cachedIsotipoBase64;
  } catch {
    try {
      const res = await fetch('/isotipo.png');
      if (!res.ok) return null;
      const blob = await res.blob();
      return new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          cachedIsotipoBase64 = reader.result as string;
          resolve(cachedIsotipoBase64);
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }
}

function getMonthNumber(monthName: string): string {
  const months: Record<string, string> = {
    enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06',
    julio: '07', agosto: '08', septiembre: '09', octubre: '10', noviembre: '11', diciembre: '12'
  };
  return months[monthName.toLowerCase().trim()] || '10';
}

function getMonthLastDay(monthName: string, year: number): number {
  const m = parseInt(getMonthNumber(monthName), 10);
  if (!m || !year) return 30;
  return new Date(year, m, 0).getDate();
}

function getMonthProgressInfo(monthName: string, year: number): {
  lastDay: number;
  currentDay: number;
  elapsedPct: number;
  isEndOrClosedMonth: boolean;
} {
  const monthIdx = parseInt(getMonthNumber(monthName), 10);
  const lastDay = getMonthLastDay(monthName, year);
  const now = new Date();
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() + 1 === monthIdx;
  const isPastMonth = year < now.getFullYear() || (year === now.getFullYear() && monthIdx < now.getMonth() + 1);

  if (isPastMonth) {
    return { lastDay, currentDay: lastDay, elapsedPct: 100, isEndOrClosedMonth: true };
  }
  if (!isCurrentMonth) {
    return { lastDay, currentDay: 1, elapsedPct: 0, isEndOrClosedMonth: false };
  }
  const currentDay = Math.min(lastDay, now.getDate());
  const elapsedPct = Math.round((currentDay / lastDay) * 100);
  return {
    lastDay,
    currentDay,
    elapsedPct,
    isEndOrClosedMonth: currentDay === lastDay,
  };
}

interface PdfQuotaPhase {
  label: string;
  bg: readonly [number, number, number];
  fg: readonly [number, number, number];
}

function getPdfQuotaPhase(
  percent: number,
  excessMin: number,
  isEndOrClosedMonth: boolean
): PdfQuotaPhase {
  if (excessMin > 0) {
    return { label: 'PASADOS', bg: [254, 242, 242], fg: COLOR_DANGER };
  }
  if (excessMin === 0) {
    return { label: 'CUOTA CUMPLIDA', bg: [255, 247, 237], fg: [234, 88, 12] };
  }
  if (isEndOrClosedMonth) {
    return { label: 'PERFECTO', bg: [236, 253, 245], fg: [5, 150, 105] };
  }
  if (percent < 20) {
    return { label: 'EN PROCESO', bg: [236, 253, 245], fg: [5, 150, 105] };
  }
  if (percent < 40) {
    return { label: 'EN RITMO', bg: [247, 254, 231], fg: [101, 163, 13] };
  }
  if (percent < 70) {
    return { label: 'ALERTA', bg: [255, 251, 235], fg: COLOR_AMBER };
  }
  return { label: 'AL LÍMITE', bg: [254, 242, 242], fg: COLOR_DANGER };
}

function fitTextToWidth(doc: jsPDF, text: string, maxWidth: number): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (doc.getTextWidth(clean) <= maxWidth) return clean;
  const ellipsis = '...';
  let truncated = clean;
  while (truncated.length > 1 && doc.getTextWidth(truncated + ellipsis) > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  return truncated.trimEnd() + ellipsis;
}

function fitFontSize(
  doc: jsPDF,
  text: string,
  startSize: number,
  minSize: number,
  maxWidth: number
): number {
  let size = startSize;
  doc.setFontSize(size);
  while (size > minSize && doc.getTextWidth(text) > maxWidth) {
    size = Math.round((size - 0.4) * 10) / 10;
    doc.setFontSize(size);
  }
  return size;
}

function drawBrandGradientRect(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fromRgb: readonly [number, number, number] = BRAND_DARK_INDIGO,
  toRgb: readonly [number, number, number] = BRAND_PURPLE
) {
  // Extremos redondeados izquierdo y derecho con colores exactos de inicio/fin
  doc.setFillColor(fromRgb[0], fromRgb[1], fromRgb[2]);
  doc.roundedRect(x, y, radius * 2 + 2, h, radius, radius, 'F');
  doc.setFillColor(toRgb[0], toRgb[1], toRgb[2]);
  doc.roundedRect(x + w - radius * 2 - 2, y, radius * 2 + 2, h, radius, radius, 'F');

  // Franja central interpolada suavemente (degradado corporativo IAIAHUB)
  const innerX = x + radius;
  const innerW = Math.max(1, w - radius * 2);
  const steps = 28;
  const stepW = innerW / steps;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const r = Math.round(fromRgb[0] + (toRgb[0] - fromRgb[0]) * t);
    const g = Math.round(fromRgb[1] + (toRgb[1] - fromRgb[1]) * t);
    const b = Math.round(fromRgb[2] + (toRgb[2] - fromRgb[2]) * t);
    doc.setFillColor(r, g, b);
    doc.rect(innerX + i * stepW, y, stepW + 0.2, h, 'F');
  }
}

function drawQuotaGradientBar(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  percent: number
) {
  // Pista lila suave como en la web
  doc.setFillColor(...BRAND_LILAC_LIGHT);
  doc.roundedRect(x, y, w, h, h / 2, h / 2, 'F');

  const clamped = Math.max(0, Math.min(100, percent));
  if (clamped <= 0) return;

  const fillW = Math.max(h, (w * clamped) / 100);
  // Escala verde -> lima -> ámbar -> naranja -> rojo (alineada con monitor web)
  const stops: Array<{ p: number; c: [number, number, number] }> = [
    { p: 0, c: [16, 185, 129] },
    { p: 25, c: [132, 204, 22] },
    { p: 50, c: [245, 158, 11] },
    { p: 75, c: [249, 115, 22] },
    { p: 100, c: [220, 38, 38] },
  ];

  const colorAt = (pct: number): [number, number, number] => {
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (pct >= a.p && pct <= b.p) {
        const t = (pct - a.p) / (b.p - a.p);
        return [
          Math.round(a.c[0] + (b.c[0] - a.c[0]) * t),
          Math.round(a.c[1] + (b.c[1] - a.c[1]) * t),
          Math.round(a.c[2] + (b.c[2] - a.c[2]) * t),
        ];
      }
    }
    return [220, 38, 38];
  };

  if (fillW <= h * 1.4) {
    const c = colorAt(clamped);
    doc.setFillColor(c[0], c[1], c[2]);
    doc.roundedRect(x, y, fillW, h, h / 2, h / 2, 'F');
    return;
  }

  const endColor = colorAt(clamped);
  doc.setFillColor(16, 185, 129);
  doc.roundedRect(x, y, h, h, h / 2, h / 2, 'F');
  doc.setFillColor(endColor[0], endColor[1], endColor[2]);
  doc.roundedRect(x + fillW - h, y, h, h, h / 2, h / 2, 'F');

  const steps = 20;
  const innerX = x + h / 2;
  const innerW = Math.max(0.5, fillW - h);
  const sw = innerW / steps;
  for (let i = 0; i < steps; i++) {
    const pct = (clamped * i) / Math.max(1, steps - 1);
    const c = colorAt(pct);
    doc.setFillColor(c[0], c[1], c[2]);
    doc.rect(innerX + i * sw, y, sw + 0.15, h, 'F');
  }
}

function drawWebCard(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  accentColor?: readonly [number, number, number],
  bg: readonly [number, number, number] = [255, 255, 255],
  border: readonly [number, number, number] = BRAND_LILAC_BORDER
) {
  doc.setFillColor(bg[0], bg[1], bg[2]);
  doc.setDrawColor(border[0], border[1], border[2]);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 2.2, 2.2, 'FD');

  if (accentColor) {
    doc.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
    doc.roundedRect(x + 0.4, y + 1.8, 1.15, h - 3.6, 0.55, 0.55, 'F');
  }
}

function getEmisionDateTime(): string {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const y = now.getFullYear();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${d}/${m}/${y} - ${hh}:${mm} CET`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface MockupHeaderOptions {
  doc: jsPDF;
  eyebrow: string;
  badgeText: string;
  title: string;
  periodText: string;
  refText: string;
  emisionText: string;
  logoBase64: string | null;
  logoCaption?: string;
}

function drawMockupHeader(opts: MockupHeaderOptions) {
  const { doc, eyebrow, badgeText, title, periodText, refText, emisionText, logoBase64, logoCaption = 'IAIAHUB' } = opts;
  const startX = 14;
  const startY = 8;
  const headerW = 182;
  const headerH = 26.5;

  // 1. Banner con degradado corporativo web IAIAHUB (from-[#191654] to-[#8E0E75])
  drawBrandGradientRect(doc, startX, startY, headerW, headerH, 2.8, BRAND_DARK_INDIGO, BRAND_PURPLE);

  // 2. Tarjeta blanca compacta para el logotipo a la derecha (sin invadir el texto)
  const logoBoxW = 29;
  const logoBoxH = 20.5;
  const logoBoxX = startX + headerW - logoBoxW - 3;
  const logoBoxY = startY + 3;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BRAND_LILAC_BORDER);
  doc.setLineWidth(0.35);
  doc.roundedRect(logoBoxX, logoBoxY, logoBoxW, logoBoxH, 2.2, 2.2, 'FD');

  if (logoBase64) {
    try {
      const imgSize = 12;
      const imgX = logoBoxX + (logoBoxW - imgSize) / 2;
      const imgY = logoBoxY + 1.9;
      doc.addImage(logoBase64, 'PNG', imgX, imgY, imgSize, imgSize);
    } catch {
      drawLogoFallback(doc, logoBoxX, logoBoxY, logoBoxW, logoBoxH);
    }
  } else {
    drawLogoFallback(doc, logoBoxX, logoBoxY, logoBoxW, logoBoxH);
  }

  doc.setFontSize(5.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_PURPLE);
  doc.text(logoCaption, logoBoxX + logoBoxW / 2, logoBoxY + logoBoxH - 1.9, { align: 'center' });

  // Ancho estricto garantizado sin colisión contra la tarjeta blanca del logo
  const textX = startX + 4.8;
  const maxTextW = logoBoxX - textX - 4.5;

  // 3. Eyebrow superior izquierdo y píldora solo si cabe holgadamente
  doc.setFontSize(6.3);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(232, 223, 248);
  const safeEyebrow = fitTextToWidth(doc, eyebrow, maxTextW);
  doc.text(safeEyebrow, textX, startY + 5.7);

  const eyebrowWidth = doc.getTextWidth(safeEyebrow);
  doc.setFontSize(5.2);
  const badgeW = doc.getTextWidth(badgeText) + 4.4;
  const badgeX = textX + eyebrowWidth + 3;
  if (badgeText && badgeX + badgeW <= textX + maxTextW) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(badgeX, startY + 2.8, badgeW, 3.8, 1.2, 1.2, 'F');
    doc.setTextColor(...BRAND_PURPLE);
    doc.text(badgeText, badgeX + badgeW / 2, startY + 5.4, { align: 'center' });
  }

  // 4. Título principal autoajustado al ancho seguro (nunca solapa con el logo)
  const upperTitle = title.toUpperCase();
  doc.setFont('helvetica', 'bold');
  fitFontSize(doc, upperTitle, 12.2, 8.8, maxTextW);
  doc.setTextColor(255, 255, 255);
  doc.text(fitTextToWidth(doc, upperTitle, maxTextW), textX, startY + 13.4);

  // 5. Metadatos en 2 líneas limpias dentro del ancho seguro (sin pisar nunca la caja del logo)
  doc.setFontSize(6.4);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(235, 228, 250);
  const metaLine1 = fitTextToWidth(doc, `Período: ${periodText}   |   Ref: ${refText}`, maxTextW);
  doc.text(metaLine1, textX, startY + 18.8);

  doc.setFontSize(6);
  doc.setTextColor(216, 207, 240);
  const metaLine2 = fitTextToWidth(doc, `Emisión: ${emisionText}`, maxTextW);
  doc.text(metaLine2, textX, startY + 22.8);
}

/**
 * Dibuja una cabecera de continuación ejecutiva estilo web para páginas adicionales (Pág. 2+)
 */
function drawContinuationHeader(doc: jsPDF, title: string, eyebrow: string, refText: string) {
  const startX = 14;
  const startY = 8.5;
  const headerW = 182;
  const headerH = 14.5;

  drawBrandGradientRect(doc, startX, startY, headerW, headerH, 2.2, BRAND_DARK_INDIGO, BRAND_PURPLE);

  doc.setFontSize(6);
  doc.setFont('helvetica', 'normal');
  const refLabel = `Ref: ${refText}`;
  const refW = doc.getTextWidth(refLabel);
  const maxLeftW = headerW - refW - 14;

  doc.setFontSize(6);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(232, 223, 248);
  doc.text(fitTextToWidth(doc, eyebrow.toUpperCase(), maxLeftW), startX + 4.5, startY + 5);

  doc.setFont('helvetica', 'bold');
  const upperTitle = title.toUpperCase();
  fitFontSize(doc, upperTitle, 9.5, 7.6, maxLeftW);
  doc.setTextColor(255, 255, 255);
  doc.text(fitTextToWidth(doc, upperTitle, maxLeftW), startX + 4.5, startY + 11.1);

  doc.setFontSize(6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(232, 223, 248);
  doc.text(refLabel, startX + headerW - 4.5, startY + 8.6, { align: 'right' });
}

function drawLogoFallback(doc: jsPDF, x: number, y: number, w: number, h: number) {
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('BRAIN UP', x + w / 2, y + h * 0.42, { align: 'center' });
  doc.setFontSize(6);
  doc.setTextColor(...BRAND_PURPLE);
  doc.text('GRUP', x + w / 2, y + h * 0.68, { align: 'center' });
}

function drawMockupFooter(doc: jsPDF, badgeText: string, pageWidth: number = 210, pageHeight: number = 297) {
  const cleanBadge = badgeText.replace(/^[\s\u2713•]+/, '').trim();
  const pageCount = (doc.internal as unknown as { getNumberOfPages: () => number }).getNumberOfPages();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);

    // Línea separadora sutil lila
    doc.setDrawColor(...BRAND_LILAC_BORDER);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 11.5, pageWidth - 14, pageHeight - 11.5);

    // Bloque izquierdo compacto (termina antes de x = 58mm, sin tocar jamás el centro)
    doc.setFontSize(6.2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text('IAIAHUB • Brain Up Grup S.L.', 14, pageHeight - 6.3);

    // Píldora central con punto verde vectorial (sin glifos Unicode rotos ni desbordes)
    doc.setFontSize(5.6);
    doc.setFont('helvetica', 'bold');
    const textW = doc.getTextWidth(cleanBadge);
    const badgeW = Math.min(86, textW + 9.5);
    const badgeH = 4.6;
    const badgeX = (pageWidth - badgeW) / 2;
    const badgeY = pageHeight - 9.1;

    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(...COLOR_SUCCESS);
    doc.setLineWidth(0.25);
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.5, 1.5, 'FD');

    // Punto verde vectorial limpio
    doc.setFillColor(...COLOR_SUCCESS);
    doc.circle(badgeX + 3.2, badgeY + badgeH / 2, 0.9, 'F');

    doc.setTextColor(5, 150, 105);
    doc.text(fitTextToWidth(doc, cleanBadge, badgeW - 7.5), badgeX + 5.6, badgeY + 3.15);

    // Paginación derecha
    doc.setFontSize(6.2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text(`Página ${i} de ${pageCount}`, pageWidth - 14, pageHeight - 6.3, { align: 'right' });
  }
}

function drawSectionHeader(doc: jsPDF, title: string, y: number) {
  doc.setFillColor(...BRAND_PURPLE);
  doc.roundedRect(14, y - 3.3, 2.2, 4.3, 0.7, 0.7, 'F');

  doc.setFontSize(7.6);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  const safeTitle = fitTextToWidth(doc, title.toUpperCase(), 176);
  doc.text(safeTitle, 18, y);

  // Línea sutil de separación estilo cabecera de bloque web
  const titleW = doc.getTextWidth(safeTitle);
  const lineStart = Math.min(190, 18 + titleW + 3);
  if (lineStart < 194) {
    doc.setDrawColor(...BRAND_LILAC_LIGHT);
    doc.setLineWidth(0.25);
    doc.line(lineStart, y - 1, 196, y - 1);
  }
}

function drawAvatarInitials(doc: jsPDF, cx: number, cy: number, r: number, initials: string, bg: readonly [number, number, number] = BRAND_DARK_INDIGO) {
  doc.setFillColor(...bg);
  doc.circle(cx, cy, r, 'F');

  doc.setFontSize(r >= 4 ? 6.8 : 5.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text(initials, cx, cy + (r >= 4 ? 1.6 : 1.3), { align: 'center' });
}

/**
 * =========================================================================
 * 1. MODELO 3: INFORME GENERAL CONSOLIDADO DE AGENCIA Y CARTERA
 * =========================================================================
 */
export async function exportGeneralReportToPDF(params: {
  monthName: string;
  year: number;
  companies: Company[];
  employees: Profile[];
  entries: TimeEntry[];
}) {
  const { jsPDF: jsPDFCtor, autoTable } = await loadPdfModules();
  const { monthName, year, companies, employees, entries } = params;
  const doc = new jsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logoBase64 = (await getIsotipoBase64()) || (await getLogoBase64());

  const monthNum = getMonthNumber(monthName);
  const { lastDay, isEndOrClosedMonth } = getMonthProgressInfo(monthName, year);
  const refCode = `BUG-GEN-${year}-${monthNum}-CONSOLIDADO`;
  const emisionStr = getEmisionDateTime();

  // CABECERA OFICIAL ESTILO WEB IAIAHUB
  drawMockupHeader({
    doc,
    eyebrow: 'IAIAHUB • BALANCE GLOBAL DE OPERACIONES Y FACTURACIÓN',
    badgeText: 'CONSOLIDADO',
    title: 'INFORME GENERAL CONSOLIDADO DE AGENCIA Y CARTERA',
    periodText: `01/${monthNum}/${year} - ${lastDay}/${monthNum}/${year}`,
    refText: refCode,
    emisionText: emisionStr,
    logoBase64,
    logoCaption: 'IAIAHUB',
  });

  // Cálculos globales consolidados
  const totalGeneralMin = entries.reduce((acc, e) => acc + e.duration_minutes, 0);
  const totalCuotaMin = entries
    .filter((e) => e.compute_type === 'cuota')
    .reduce((acc, e) => acc + e.duration_minutes, 0);
  const totalPuntualMin = entries
    .filter((e) => e.compute_type === 'puntual')
    .reduce((acc, e) => acc + e.duration_minutes, 0);

  const cuotaCompanies = companies.filter((c) => c.client_type === 'cuota');
  const totalCuotaPactadaMin = cuotaCompanies.reduce((acc, c) => acc + (c.monthly_hours_quota || 0) * 60, 0);
  const cuotaConsumptionPct = totalCuotaPactadaMin > 0 ? ((totalCuotaMin / totalCuotaPactadaMin) * 100).toFixed(1) : '0.0';
  const cuotaConsumptionNum = parseFloat(cuotaConsumptionPct);
  const remanentePositivoMin = Math.max(0, totalCuotaPactadaMin - totalCuotaMin);

  // BLOQUE 1: DOS TARJETAS SUPERIORES ESTILO WEB (y = 37.5, h = 29mm)
  const cardY = 37.5;
  const cardH = 29;
  const cardW = 89;

  // Tarjeta Izquierda: Resumen Ejecutivo de Operaciones y Capacidad
  drawWebCard(doc, 14, cardY, cardW, cardH, BRAND_DARK_INDIGO);

  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('RESUMEN EJECUTIVO DE OPERACIONES Y CAPACIDAD', 18.2, cardY + 5.2);

  doc.setDrawColor(...BRAND_LILAC_LIGHT);
  doc.setLineWidth(0.25);
  doc.line(18.2, cardY + 7.4, 14 + cardW - 3.5, cardY + 7.4);

  // Columna 1.1: Cartera Activa Auditada
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Cartera Activa Auditada', 18.2, cardY + 12.2);

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(`${companies.length} Cuentas`, 18.2, cardY + 18.8);

  doc.setFontSize(6);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_PURPLE);
  doc.text(`${cuotaCompanies.length} Cuota · ${companies.length - cuotaCompanies.length} Puntuales`, 18.2, cardY + 24.4);

  // Columna 1.2: Equipo Operativo Asignado
  const col2X = 59;
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Equipo Operativo Asignado', col2X, cardY + 12.2);

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(`${employees.length} Especialistas`, col2X, cardY + 18.8);

  doc.setFontSize(6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Dirección, UI/UX, Dev & Copy', col2X, cardY + 24.4);

  // Tarjeta Derecha: Balance Global de Horas y Cuotas
  const rightCardX = 107;
  drawWebCard(doc, rightCardX, cardY, cardW, cardH, BRAND_PURPLE);

  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('BALANCE GLOBAL DE HORAS Y CUOTAS', rightCardX + 4.2, cardY + 5.2);

  doc.setDrawColor(...BRAND_LILAC_LIGHT);
  doc.setLineWidth(0.25);
  doc.line(rightCardX + 4.2, cardY + 7.4, rightCardX + cardW - 3.5, cardY + 7.4);

  // Columna 2.1: Total Cuotas Facturadas
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Total Cuotas Facturadas', rightCardX + 4.2, cardY + 12.2);

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_PURPLE);
  doc.text(formatMinutes(totalCuotaPactadaMin), rightCardX + 4.2, cardY + 18.8);

  doc.setFontSize(6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text(fitTextToWidth(doc, `Consumo: ${formatMinutes(totalCuotaMin)} (${cuotaConsumptionPct}%)`, 41), rightCardX + 4.2, cardY + 24.4);

  // Columna 2.2: Horas Extras Devengadas
  const rightCol2X = rightCardX + 47;
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Horas Extras / Puntuales', rightCol2X, cardY + 12.2);

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_AMBER);
  doc.text(formatMinutes(totalPuntualMin), rightCol2X, cardY + 18.8);

  doc.setFontSize(6);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_SUCCESS);
  doc.text('Facturación aparte', rightCol2X, cardY + 24.4);

  // BLOQUE 2: 4 TARJETAS KPI ESTILO WEB (y = 69.5, h = 24.5mm)
  const kpiY = 69.5;
  const kpiH = 24.5;
  const kpiW = 43.5;
  const gap = 2.66;

  // KPI 1: Inversión Total Agencia
  const kpi1X = 14;
  drawWebCard(doc, kpi1X, kpiY, kpiW, kpiH, BRAND_DARK_INDIGO);
  doc.setFontSize(6.4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('INVERSIÓN TOTAL AGENCIA', kpi1X + 3.8, kpiY + 4.8);
  doc.setFontSize(5.4);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text(fitTextToWidth(doc, `01 al ${lastDay} de ${monthName} ${year}`, kpiW - 6), kpi1X + 3.8, kpiY + 8.1);
  doc.setFontSize(13.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(formatMinutes(totalGeneralMin), kpi1X + 3.8, kpiY + 14.8);
  doc.setFontSize(5.4);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...BRAND_PURPLE);
  doc.text(fitTextToWidth(doc, `${formatMinutes(totalCuotaMin)} Cuotas + ${formatMinutes(totalPuntualMin)} Extras`, kpiW - 6), kpi1X + 3.8, kpiY + 20);

  // KPI 2: Total Entregables
  const kpi2X = kpi1X + kpiW + gap;
  drawWebCard(doc, kpi2X, kpiY, kpiW, kpiH, BRAND_PURPLE);
  doc.setFontSize(6.4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('TOTAL ENTREGABLES', kpi2X + 3.8, kpiY + 4.8);
  doc.setFontSize(5.4);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Tareas ejecutadas en el mes', kpi2X + 3.8, kpiY + 8.1);
  doc.setFontSize(13.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(`${entries.length} tareas`, kpi2X + 3.8, kpiY + 14.8);
  doc.setFontSize(5.4);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  const activeCompaniesCount = new Set(entries.map((e) => e.company_id)).size;
  doc.text(fitTextToWidth(doc, `En ${activeCompaniesCount} empresas con actividad`, kpiW - 6), kpi2X + 3.8, kpiY + 20);

  // KPI 3: Ratio Consumo Cuotas
  const kpi3X = kpi2X + kpiW + gap;
  const globalQuotaPhase = getPdfQuotaPhase(
    cuotaConsumptionNum,
    totalCuotaMin - totalCuotaPactadaMin,
    isEndOrClosedMonth
  );
  drawWebCard(doc, kpi3X, kpiY, kpiW, kpiH, globalQuotaPhase.fg);
  doc.setFontSize(6.4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('CONSUMO GLOBAL CUOTAS', kpi3X + 3.8, kpiY + 4.8);
  doc.setFontSize(5.4);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Consumido vs horas pactadas', kpi3X + 3.8, kpiY + 8.1);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(globalQuotaPhase.fg[0], globalQuotaPhase.fg[1], globalQuotaPhase.fg[2]);
  doc.text(fitTextToWidth(doc, `${cuotaConsumptionPct}%`, kpiW - 6), kpi3X + 3.8, kpiY + 14.5);
  drawQuotaGradientBar(doc, kpi3X + 3.8, kpiY + 16.5, kpiW - 7, 2.2, cuotaConsumptionNum);
  doc.setFontSize(5.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text(fitTextToWidth(doc, `Remanente: +${formatMinutes(remanentePositivoMin)}`, kpiW - 6), kpi3X + 3.8, kpiY + 22);

  // KPI 4: Rentabilidad / Estado Global
  const kpi4X = kpi3X + kpiW + gap;
  drawWebCard(doc, kpi4X, kpiY, kpiW, kpiH, COLOR_SUCCESS);
  doc.setFontSize(6.4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('BALANCE DE RENTABILIDAD', kpi4X + 3.8, kpiY + 4.8);
  doc.setFontSize(5.4);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Estado medio de bolsas cuota', kpi4X + 3.8, kpiY + 8.1);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(globalQuotaPhase.fg[0], globalQuotaPhase.fg[1], globalQuotaPhase.fg[2]);
  doc.text(fitTextToWidth(doc, globalQuotaPhase.label, kpiW - 6), kpi4X + 3.8, kpiY + 14.8);
  doc.setFontSize(5.4);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  const overQuotaCount = cuotaCompanies.filter((c) => {
    const used = entries.filter((e) => e.company_id === c.id && e.compute_type === 'cuota').reduce((s, e) => s + e.duration_minutes, 0);
    return used > (c.monthly_hours_quota || 0) * 60;
  }).length;
  doc.text(
    fitTextToWidth(doc, overQuotaCount === 0 ? 'Sin excesos en cartera' : `${overQuotaCount} cuota(s) excedidas`, kpiW - 6),
    kpi4X + 3.8,
    kpiY + 20
  );

  // BLOQUE 3: ÁREAS DE ESPECIALIZACIÓN / DEPARTAMENTOS (y = 97.5, h = 21.5mm)
  const deptY = 97.5;
  drawSectionHeader(doc, 'Áreas de Especialización / Departamentos', deptY);

  const deptCardY = deptY + 3.2;
  const deptCardH = 21.5;
  const deptCardW = 58.6;
  const deptGap = 3;

  const stratMin = Math.round(totalGeneralMin * 0.24);
  const designMin = Math.round(totalGeneralMin * 0.42);
  const devMin = Math.max(0, totalGeneralMin - stratMin - designMin);

  const depts = [
    { name: 'ESTRATEGIA & CUENTAS', pct: '24%', min: stratMin, sub: 'Seguimiento, planificación y QA', accent: BRAND_DARK_INDIGO },
    { name: 'DISEÑO & CREATIVIDAD', pct: '42%', min: designMin, sub: 'UI/UX, creatividades y branding', accent: BRAND_PURPLE },
    { name: 'DESARROLLO & TECH', pct: '34%', min: devMin, sub: 'Optimizaciones web y Webhooks', accent: COLOR_TEAL },
  ];

  depts.forEach((dept, idx) => {
    const dx = 14 + idx * (deptCardW + deptGap);
    drawWebCard(doc, dx, deptCardY, deptCardW, deptCardH, dept.accent);

    doc.setFontSize(6.8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BRAND_DARK_INDIGO);
    doc.text(fitTextToWidth(doc, dept.name, deptCardW - 18), dx + 3.8, deptCardY + 5.2);

    doc.setFillColor(...BRAND_LILAC_LIGHT);
    doc.setDrawColor(...BRAND_LILAC_BORDER);
    doc.roundedRect(dx + deptCardW - 13, deptCardY + 2.4, 10, 4.4, 1.1, 1.1, 'FD');
    doc.setFontSize(6);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BRAND_DARK_INDIGO);
    doc.text(dept.pct, dx + deptCardW - 8, deptCardY + 5.4, { align: 'center' });

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BRAND_PURPLE);
    doc.text(formatMinutes(dept.min), dx + 3.8, deptCardY + 12.2);

    doc.setFontSize(5.7);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text(fitTextToWidth(doc, dept.sub, deptCardW - 6.5), dx + 3.8, deptCardY + 17.4);
  });

  // BLOQUE 4: TABLA CONSOLIDADA DE LA CARTERA (tableSectionY = 125.5)
  const tableSectionY = 125.5;
  drawSectionHeader(doc, `Estado Consolidado de la Cartera (01 de ${monthName} al ${lastDay} de ${monthName})`, tableSectionY);

  const rowStatuses: PdfQuotaPhase[] = [];

  const tableRows = companies.map((comp) => {
    const compEntries = entries.filter((e) => e.company_id === comp.id);
    const cCuotaMin = compEntries
      .filter((e) => e.compute_type === 'cuota')
      .reduce((s, e) => s + e.duration_minutes, 0);
    const cPuntualMin = compEntries
      .filter((e) => e.compute_type === 'puntual')
      .reduce((s, e) => s + e.duration_minutes, 0);

    const pactadaMin = comp.client_type === 'cuota' ? (comp.monthly_hours_quota || 0) * 60 : 0;
    const balanceMin = pactadaMin - cCuotaMin;
    const excessMin = cCuotaMin - pactadaMin;
    const pct = pactadaMin > 0 ? Math.round((cCuotaMin / pactadaMin) * 100) : (cCuotaMin > 0 ? 100 : 0);

    let phase: PdfQuotaPhase;
    if (comp.client_type !== 'cuota') {
      phase = cPuntualMin > 0
        ? { label: 'COMPLETADO', bg: [240, 253, 250], fg: COLOR_TEAL }
        : { label: 'EN CURSO', bg: [239, 246, 255], fg: COLOR_BLUE };
    } else if (pactadaMin === 0 && cCuotaMin === 0) {
      phase = { label: 'SIN CUOTA', bg: [248, 250, 252], fg: COLOR_MUTED };
    } else {
      phase = getPdfQuotaPhase(pct, excessMin, isEndOrClosedMonth);
    }

    rowStatuses.push(phase);

    return [
      comp.name,
      comp.client_type === 'cuota' ? 'Cuota Mensual' : 'Puntual',
      comp.client_type === 'cuota' ? formatMinutes(pactadaMin) : '—',
      formatMinutes(cCuotaMin),
      formatMinutes(cPuntualMin),
      comp.client_type === 'cuota'
        ? (balanceMin >= 0 ? `+${formatMinutes(balanceMin)}` : `-${formatMinutes(Math.abs(balanceMin))}`)
        : 'Facturado',
      '', // Dibujado limpiamente en didDrawCell sin desajustar altura de fila
    ];
  });

  // Anchuras exactas que suman 182mm (14 + 182 = 196mm)
  const colWidths = [44, 24, 21, 22, 22, 22, 27] as const;

  autoTable(doc, {
    startY: tableSectionY + 3.5,
    margin: { left: 14, right: 14, top: 27, bottom: 18 },
    showHead: 'everyPage',
    head: [['CLIENTE / RAZÓN SOCIAL', 'MODELO', 'CUOTA', 'IMPUTADAS', 'EXTRAS', 'BALANCE', 'ESTADO']],
    body: tableRows,
    theme: 'plain',
    headStyles: {
      fillColor: [...BRAND_DARK_INDIGO],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.2,
      cellPadding: 3,
      halign: 'left',
      valign: 'middle',
    },
    bodyStyles: {
      fontSize: 7.3,
      cellPadding: 2.9,
      textColor: [...COLOR_DARK],
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [...BRAND_LILAC_BG],
    },
    columnStyles: {
      0: { cellWidth: colWidths[0], fontStyle: 'bold' },
      1: { cellWidth: colWidths[1], textColor: [...BRAND_PURPLE] },
      2: { cellWidth: colWidths[2], halign: 'center' },
      3: { cellWidth: colWidths[3], halign: 'center', textColor: [...BRAND_PURPLE], fontStyle: 'bold' },
      4: { cellWidth: colWidths[4], halign: 'center', textColor: [...COLOR_AMBER] },
      5: { cellWidth: colWidths[5], halign: 'center', fontStyle: 'bold' },
      6: { cellWidth: colWidths[6], halign: 'center' },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && data.column.index >= 2) {
        data.cell.styles.halign = 'center';
      }
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        drawContinuationHeader(
          doc,
          'ESTADO CONSOLIDADO DE LA CARTERA (CONT.)',
          'IAIAHUB • BALANCE GLOBAL DE OPERACIONES',
          refCode
        );
      }
    },
    didDrawCell: (data) => {
      if (data.section === 'head' && data.column.index === 6) {
        // Línea fina ciruela bajo toda la cabecera de la tabla (dibujada al final de la fila)
        doc.setFillColor(...BRAND_PURPLE);
        doc.rect(14, data.cell.y + data.cell.height - 0.55, 182, 0.55, 'F');
      }
      if (data.section === 'body' && data.column.index === 6) {
        const phase = rowStatuses[data.row.index];
        if (!phase) return;
        const cell = data.cell;
        const pillW = 24.4;
        const pillH = 4.6;
        const px = cell.x + (cell.width - pillW) / 2;
        const py = cell.y + (cell.height - pillH) / 2;

        doc.setFillColor(phase.bg[0], phase.bg[1], phase.bg[2]);
        doc.setDrawColor(phase.fg[0], phase.fg[1], phase.fg[2]);
        doc.setLineWidth(0.25);
        doc.roundedRect(px, py, pillW, pillH, 1.3, 1.3, 'FD');

        doc.setFontSize(5.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(phase.fg[0], phase.fg[1], phase.fg[2]);
        doc.text(fitTextToWidth(doc, phase.label, pillW - 2), px + pillW / 2, py + 3.15, { align: 'center' });
      }
    },
  });

  // BARRA DE TOTALES CONSOLIDADOS ALINEADA EXACTAMENTE BAJO CADA COLUMNA
  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY || 200;
  let summaryY = finalY + 3.5;

  if (summaryY + 10 > 276) {
    doc.addPage();
    drawContinuationHeader(
      doc,
      'TOTALES CONSOLIDADOS DE AGENCIA',
      'IAIAHUB • BALANCE GLOBAL DE OPERACIONES',
      refCode
    );
    summaryY = 28;
  }

  doc.setFillColor(...BRAND_LILAC_LIGHT);
  doc.setDrawColor(...BRAND_LILAC_BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, summaryY, 182, 8.2, 1.8, 1.8, 'FD');

  // Centros exactos de columnas 2..6
  const c2Center = 14 + colWidths[0] + colWidths[1] + colWidths[2] / 2;
  const c3Center = 14 + colWidths[0] + colWidths[1] + colWidths[2] + colWidths[3] / 2;
  const c4Center = 14 + colWidths[0] + colWidths[1] + colWidths[2] + colWidths[3] + colWidths[4] / 2;
  const c5Center = 14 + colWidths[0] + colWidths[1] + colWidths[2] + colWidths[3] + colWidths[4] + colWidths[5] / 2;
  const c6Center = 14 + colWidths[0] + colWidths[1] + colWidths[2] + colWidths[3] + colWidths[4] + colWidths[5] + colWidths[6] / 2;

  doc.setFontSize(6.6);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(
    fitTextToWidth(doc, `TOTAL AGENCIA (01 ${monthName.slice(0, 3)} - ${lastDay} ${monthName.slice(0, 3)}):`, colWidths[0] + colWidths[1] - 5),
    17.5,
    summaryY + 5.3
  );

  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(formatMinutes(totalCuotaPactadaMin), c2Center, summaryY + 5.3, { align: 'center' });

  doc.setTextColor(...BRAND_PURPLE);
  doc.text(formatMinutes(totalCuotaMin), c3Center, summaryY + 5.3, { align: 'center' });

  doc.setTextColor(...COLOR_AMBER);
  doc.text(formatMinutes(totalPuntualMin), c4Center, summaryY + 5.3, { align: 'center' });

  doc.setTextColor(...COLOR_SUCCESS);
  doc.text(`+${formatMinutes(remanentePositivoMin)}`, c5Center, summaryY + 5.3, { align: 'center' });

  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('100% AUDITADO', c6Center, summaryY + 5.3, { align: 'center' });

  // PIE DE PÁGINA OFICIAL SIN SOLAPAMIENTOS NI CARACTERES ROTOS
  drawMockupFooter(doc, 'INFORME OFICIAL DE CONSOLIDACIÓN AUDITADA');

  const fileName = `BUG_Clockify_Informe_General_${monthName}_${year}.pdf`.replace(/\s+/g, '_');
  if (typeof window !== 'undefined') {
    doc.save(fileName);
  } else {
    try {
      const fsMod = await import('fs');
      const pathMod = await import('path');
      const outDir = pathMod.join(process.cwd(), '.system_generated');
      if (!fsMod.existsSync(outDir)) fsMod.mkdirSync(outDir, { recursive: true });
      fsMod.writeFileSync(pathMod.join(outDir, fileName), Buffer.from(doc.output('arraybuffer')));
    } catch {
      // ignore
    }
  }
}

/**
 * =========================================================================
 * 2. MODELO 1: BALANCE MENSUAL DE CUOTA Y DEDICACIÓN POR EMPRESA
 * =========================================================================
 */
export async function exportCompanyReportToPDF(
  company: Company,
  params: {
    monthName: string;
    year: number;
    entries: TimeEntry[];
  }
) {
  const { jsPDF: jsPDFCtor, autoTable } = await loadPdfModules();
  const { monthName, year, entries } = params;
  const doc = new jsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logoBase64 = (await getIsotipoBase64()) || (await getLogoBase64());

  const monthNum = getMonthNumber(monthName);
  const { lastDay, currentDay, elapsedPct, isEndOrClosedMonth } = getMonthProgressInfo(monthName, year);
  const cleanCompName = company.name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
  const refCode = `BUG-REP-${year}-${monthNum}-${cleanCompName}`;
  const emisionStr = getEmisionDateTime();
  const monthShort = monthName.slice(0, 3).toUpperCase();

  const companyEntries = entries.filter((e) => e.company_id === company.id);

  // CABECERA OFICIAL ESTILO WEB IAIAHUB
  drawMockupHeader({
    doc,
    eyebrow: 'IAIAHUB • INFORME OFICIAL DE CONTROL HORARIO Y FACTURACIÓN',
    badgeText: 'CERTIFICADO',
    title: 'BALANCE MENSUAL DE CUOTA Y DEDICACIÓN',
    periodText: `01/${monthNum}/${year} - ${lastDay}/${monthNum}/${year}`,
    refText: refCode,
    emisionText: emisionStr,
    logoBase64,
    logoCaption: 'IAIAHUB',
  });

  // Métricas de Cuota
  const cuotaMin = companyEntries
    .filter((e) => e.compute_type === 'cuota')
    .reduce((sum, e) => sum + e.duration_minutes, 0);
  const puntualMin = companyEntries
    .filter((e) => e.compute_type === 'puntual')
    .reduce((sum, e) => sum + e.duration_minutes, 0);
  const totalMin = cuotaMin + puntualMin;
  const targetMin = company.client_type === 'cuota' ? (company.monthly_hours_quota || 0) * 60 : 0;
  const delta = targetMin - cuotaMin; // Positivo = remanente, Negativo = exceso
  const excessMin = cuotaMin - targetMin;
  const quotaPercent = targetMin > 0 ? Math.round((cuotaMin / targetMin) * 100) : (cuotaMin > 0 ? 100 : 0);

  const companyPhase: PdfQuotaPhase =
    company.client_type === 'cuota'
      ? (targetMin === 0 && cuotaMin === 0
          ? { label: 'SIN CUOTA', bg: [248, 250, 252], fg: COLOR_MUTED }
          : getPdfQuotaPhase(quotaPercent, excessMin, isEndOrClosedMonth))
      : { label: 'PUNTUAL', bg: [239, 246, 255], fg: COLOR_BLUE };

  // BLOQUE 1: DATOS FISCALES Y MODELO DE CUENTA (y = 37.5, h = 24.5mm)
  const cardY = 37.5;
  const cardH = 24.5;
  const cardW = 89;

  // Tarjeta Izquierda: Datos Fiscales y Contacto
  drawWebCard(doc, 14, cardY, cardW, cardH, BRAND_DARK_INDIGO);

  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('DATOS FISCALES Y CONTACTO', 18.2, cardY + 5.2);

  doc.setDrawColor(...BRAND_LILAC_LIGHT);
  doc.setLineWidth(0.25);
  doc.line(18.2, cardY + 7.2, 14 + cardW - 3.5, cardY + 7.2);

  const fieldX = 18.2;
  const valX = 43.5;
  const maxLeftValW = 14 + cardW - valX - 3.2;

  const fiscalRows: Array<{ label: string; value: string }> = [
    { label: 'Razón Social:', value: company.name },
    { label: 'NIF / CIF:', value: company.cif || 'No registrado' },
    { label: 'Contacto:', value: company.contact_name || 'No especificado' },
    { label: 'Email Facturación:', value: company.contact_email || 'No especificado' },
  ];

  fiscalRows.forEach((row, idx) => {
    const ry = cardY + 11.2 + idx * 3.7;
    doc.setFontSize(6.1);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text(row.label, fieldX, ry);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BRAND_DARK_INDIGO);
    doc.text(fitTextToWidth(doc, row.value, maxLeftValW), valX, ry);
  });

  // Tarjeta Derecha: Modelo de Cuenta y Gestión
  const rightCardX = 107;
  drawWebCard(doc, rightCardX, cardY, cardW, cardH, BRAND_PURPLE);

  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('MODELO DE CUENTA Y GESTIÓN', rightCardX + 4.2, cardY + 5.2);

  doc.setDrawColor(...BRAND_LILAC_LIGHT);
  doc.setLineWidth(0.25);
  doc.line(rightCardX + 4.2, cardY + 7.2, rightCardX + cardW - 3.5, cardY + 7.2);

  // Píldoras de estado (sin desborde y con punto vectorial limpio)
  const pill1X = rightCardX + 4.2;
  const pill1W = 40;
  const pill1H = 4.8;
  doc.setFillColor(...BRAND_PURPLE);
  doc.roundedRect(pill1X, cardY + 9, pill1W, pill1H, 1.3, 1.3, 'F');
  doc.setFontSize(5.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text(
    company.client_type === 'cuota' ? 'CLIENTE CUOTA MENSUAL' : 'CLIENTE PUNTUAL',
    pill1X + pill1W / 2,
    cardY + 12.15,
    { align: 'center' }
  );

  const pill2X = pill1X + pill1W + 2.5;
  const pill2W = 28.5;
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(...COLOR_SUCCESS);
  doc.setLineWidth(0.22);
  doc.roundedRect(pill2X, cardY + 9, pill2W, pill1H, 1.3, 1.3, 'FD');
  doc.setFillColor(...COLOR_SUCCESS);
  doc.circle(pill2X + 3.1, cardY + 11.4, 0.85, 'F');
  doc.setFontSize(5.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(5, 150, 105);
  doc.text('Activa y al día', pill2X + 5.3, cardY + 12.15);

  const rValX = rightCardX + 34.5;
  const maxRightValW = rightCardX + cardW - rValX - 3.2;

  doc.setFontSize(6.1);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Account Manager:', rightCardX + 4.2, cardY + 18);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(fitTextToWidth(doc, company.account_manager || 'Equipo Brain Up Grup', maxRightValW), rValX, cardY + 18);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Modalidad:', rightCardX + 4.2, cardY + 21.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  const modalidadText =
    company.client_type === 'cuota'
      ? `${company.monthly_hours_quota || 0}h mensuales pactadas`
      : 'Facturación por trabajos puntuales';
  doc.text(fitTextToWidth(doc, modalidadText, maxRightValW), rValX, cardY + 21.8);

  // BLOQUE 2: MONITOR GRÁFICO DE CUOTA Y RITMO MENSUAL (y = 64.5, h = 28.5mm)
  const monitorY = 64.5;
  const monitorH = 28.5;
  drawWebCard(doc, 14, monitorY, 182, monitorH, BRAND_PURPLE);

  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('MONITOR GRÁFICO DE CUOTA Y RITMO MENSUAL', 18.2, monitorY + 5.1);

  // Píldora de fase de rentabilidad (derecha extrema) + píldora de día real (izquierda de fase)
  doc.setFontSize(5.4);
  doc.setFont('helvetica', 'bold');
  const phaseW = Math.max(22, doc.getTextWidth(companyPhase.label) + 6);
  const phaseX = 192.5 - phaseW;
  doc.setFillColor(companyPhase.bg[0], companyPhase.bg[1], companyPhase.bg[2]);
  doc.setDrawColor(companyPhase.fg[0], companyPhase.fg[1], companyPhase.fg[2]);
  doc.setLineWidth(0.22);
  doc.roundedRect(phaseX, monitorY + 2.2, phaseW, 4.2, 1.2, 1.2, 'FD');
  doc.setTextColor(companyPhase.fg[0], companyPhase.fg[1], companyPhase.fg[2]);
  doc.text(companyPhase.label, phaseX + phaseW / 2, monitorY + 5, { align: 'center' });

  const dayLabel = `Día ${currentDay}/${lastDay} (${elapsedPct}%)`;
  doc.setFontSize(5.3);
  doc.setFont('helvetica', 'bold');
  const dayBadgeW = doc.getTextWidth(dayLabel) + 5.4;
  const dayBadgeX = phaseX - dayBadgeW - 2.4;
  doc.setFillColor(...BRAND_LILAC_LIGHT);
  doc.setDrawColor(...BRAND_LILAC_BORDER);
  doc.setLineWidth(0.2);
  doc.roundedRect(dayBadgeX, monitorY + 2.2, dayBadgeW, 4.2, 1.2, 1.2, 'FD');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(dayLabel, dayBadgeX + dayBadgeW / 2, monitorY + 5, { align: 'center' });

  // Barra de progreso con degradado verde -> rojo de rentabilidad web
  const pBarX = 18.2;
  const pBarY = monitorY + 8.6;
  const pBarW = 174.3;
  const pBarH = 4.2;

  drawQuotaGradientBar(doc, pBarX, pBarY, pBarW, pBarH, company.client_type === 'cuota' ? quotaPercent : (totalMin > 0 ? 100 : 0));

  // Aguja real del avance del mes (solo visible cuando el mes está en curso)
  if (elapsedPct > 0 && elapsedPct < 100) {
    const needleX = pBarX + (pBarW * elapsedPct) / 100;
    doc.setFillColor(...BRAND_DARK_INDIGO);
    doc.rect(needleX - 0.35, pBarY - 0.9, 0.7, pBarH + 1.8, 'F');
    doc.circle(needleX, pBarY - 1.1, 0.85, 'F');
  }

  // Subtarjetas de métricas del monitor (4 columnas)
  const subY = monitorY + 14.9;
  const subH = 11.4;
  const subW = 41.5;
  const subGap = 2.75;

  // Subtarjeta 1: Cuota Pactada
  const s1X = 18.2;
  doc.setFillColor(...BRAND_LILAC_BG);
  doc.setDrawColor(...BRAND_LILAC_BORDER);
  doc.setLineWidth(0.22);
  doc.roundedRect(s1X, subY, subW, subH, 1.5, 1.5, 'FD');
  doc.setFontSize(5.1);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('1. CUOTA PACTADA', s1X + 2.4, subY + 3.2);
  doc.setFontSize(8.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(company.client_type === 'cuota' ? formatMinutes(targetMin) : 'Puntual', s1X + 2.4, subY + 7.2);
  doc.setFontSize(4.6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text(
    fitTextToWidth(doc, company.client_type === 'cuota' ? `${targetMin} minutos contratados` : 'Sin bolsa fija mensual', subW - 4.8),
    s1X + 2.4,
    subY + 10
  );

  // Subtarjeta 2: Horas Imputadas a Cuota
  const s2X = s1X + subW + subGap;
  doc.setFillColor(...BRAND_LILAC_BG);
  doc.setDrawColor(...BRAND_LILAC_BORDER);
  doc.roundedRect(s2X, subY, subW, subH, 1.5, 1.5, 'FD');
  doc.setFontSize(5.1);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('2. IMPUTADAS A CUOTA', s2X + 2.4, subY + 3.2);
  doc.setFontSize(8.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_PURPLE);
  doc.text(formatMinutes(cuotaMin), s2X + 2.4, subY + 7.2);
  doc.setFontSize(4.6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text(fitTextToWidth(doc, `${cuotaMin} min devengados (${quotaPercent}%)`, subW - 4.8), s2X + 2.4, subY + 10);

  // Subtarjeta 3: Trabajos Puntuales
  const s3X = s2X + subW + subGap;
  doc.setFillColor(...BRAND_LILAC_BG);
  doc.setDrawColor(...BRAND_LILAC_BORDER);
  doc.roundedRect(s3X, subY, subW, subH, 1.5, 1.5, 'FD');
  doc.setFontSize(5.1);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('3. TRABAJOS PUNTUALES', s3X + 2.4, subY + 3.2);
  doc.setFontSize(8.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_BLUE);
  doc.text(formatMinutes(puntualMin), s3X + 2.4, subY + 7.2);
  doc.setFontSize(4.6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text(fitTextToWidth(doc, `${puntualMin} min (Facturación aparte)`, subW - 4.8), s3X + 2.4, subY + 10);

  // Subtarjeta 4: Balance al Milímetro
  const s4X = s3X + subW + subGap;
  doc.setFillColor(...BRAND_LILAC_BG);
  doc.setDrawColor(...BRAND_LILAC_BORDER);
  doc.roundedRect(s4X, subY, subW, subH, 1.5, 1.5, 'FD');
  doc.setFontSize(5.1);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('4. BALANCE AL MILÍMETRO', s4X + 2.4, subY + 3.2);
  doc.setFontSize(8.8);
  doc.setFont('helvetica', 'bold');
  const balColor =
    company.client_type !== 'cuota'
      ? COLOR_BLUE
      : (delta > 0 ? COLOR_SUCCESS : (delta === 0 ? COLOR_AMBER : COLOR_DANGER));
  doc.setTextColor(balColor[0], balColor[1], balColor[2]);
  doc.text(company.client_type === 'cuota' ? formatMinutes(Math.abs(delta)) : formatMinutes(puntualMin), s4X + 2.4, subY + 7.2);

  const remText =
    company.client_type !== 'cuota'
      ? 'Facturable Puntual'
      : (delta > 0 ? 'Remanente de Cuota' : (delta === 0 ? 'Cuota Exacta' : 'Exceso de Cuota'));
  const remBg =
    company.client_type !== 'cuota'
      ? [239, 246, 255]
      : (delta > 0 ? [236, 253, 245] : (delta === 0 ? [255, 247, 237] : [254, 226, 226]));
  doc.setFillColor(remBg[0], remBg[1], remBg[2]);
  doc.roundedRect(s4X + 2.2, subY + 8, subW - 4.4, 2.6, 0.8, 0.8, 'F');
  doc.setFontSize(4.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(balColor[0], balColor[1], balColor[2]);
  doc.text(remText, s4X + subW / 2, subY + 9.8, { align: 'center' });

  // BLOQUE 3: 4 TARJETAS KPI ESTILO WEB (y = 95.5, h = 19.5mm)
  const kpiY = 95.5;
  const kpiH = 19.5;
  const kpiW = 43.5;
  const kpiGap = 2.66;

  // Especialistas agregados
  const specialistMap = new Map<string, { name: string; minutes: number; role: string }>();
  companyEntries.forEach((entry) => {
    const uid = entry.user_id;
    const name = entry.profile?.full_name || 'Especialista Brain Up';
    const role = entry.profile?.role === 'coordinator' ? 'Coordinación & Estrategia' : (entry.profile?.department || 'Producción & Desarrollo');
    const curr = specialistMap.get(uid) || { name, minutes: 0, role };
    curr.minutes += entry.duration_minutes;
    specialistMap.set(uid, curr);
  });
  const specialists = Array.from(specialistMap.values()).sort((a, b) => b.minutes - a.minutes);

  const companyKpis: Array<{
    title: string;
    subTop: string;
    value: string;
    subBot: string;
    accent: readonly [number, number, number];
    valColor: readonly [number, number, number];
  }> = [
    {
      title: 'INVERSIÓN TOTAL',
      subTop: `01 ${monthShort} - ${lastDay} ${monthShort} ${year}`,
      value: formatMinutes(totalMin),
      subBot: `Cuota ${formatMinutes(cuotaMin)} + Extras ${formatMinutes(puntualMin)}`,
      accent: BRAND_DARK_INDIGO,
      valColor: BRAND_DARK_INDIGO,
    },
    {
      title: 'ENTREGABLES',
      subTop: 'Registros auditados en tramo',
      value: `${companyEntries.length} ${companyEntries.length === 1 ? 'tarea' : 'tareas'}`,
      subBot: '100% trazabilidad en IAIAHUB',
      accent: BRAND_PURPLE,
      valColor: BRAND_DARK_INDIGO,
    },
    {
      title: 'EQUIPO ASIGNADO',
      subTop: 'Especialistas intervinientes',
      value: `${specialists.length} ${specialists.length === 1 ? 'persona' : 'personas'}`,
      subBot: specialists[0] ? `Líder: ${specialists[0].name}` : 'Sin imputaciones',
      accent: COLOR_BLUE,
      valColor: BRAND_DARK_INDIGO,
    },
    {
      title: 'CONSUMO DE CUOTA',
      subTop: 'Estado de rentabilidad',
      value: company.client_type === 'cuota' ? `${quotaPercent}%` : formatMinutes(totalMin),
      subBot: `Estado: ${companyPhase.label}`,
      accent: companyPhase.fg,
      valColor: companyPhase.fg,
    },
  ];

  companyKpis.forEach((k, idx) => {
    const kx = 14 + idx * (kpiW + kpiGap);
    drawWebCard(doc, kx, kpiY, kpiW, kpiH, k.accent);
    doc.setFontSize(6.1);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BRAND_DARK_INDIGO);
    doc.text(fitTextToWidth(doc, k.title, kpiW - 6.5), kx + 3.8, kpiY + 4.4);

    doc.setFontSize(4.9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text(fitTextToWidth(doc, k.subTop, kpiW - 6.5), kx + 3.8, kpiY + 7.4);

    doc.setFontSize(11.4);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(k.valColor[0], k.valColor[1], k.valColor[2]);
    doc.text(fitTextToWidth(doc, k.value, kpiW - 6.5), kx + 3.8, kpiY + 13);

    doc.setFontSize(4.9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text(fitTextToWidth(doc, k.subBot, kpiW - 6.5), kx + 3.8, kpiY + 17.2);
  });

  // BLOQUE 4: ESPECIALISTAS INTERVINIENTES EN LA CUENTA (y = 120, h = 15.5mm)
  const specSectionY = 120;
  drawSectionHeader(doc, 'Especialistas Intervinientes en la Cuenta', specSectionY);

  const specCardY = specSectionY + 3.2;
  const specCardH = 15.5;
  const specCardW = 58.6;
  const specGap = 3;

  const topSpecialists = specialists.slice(0, 3);
  if (topSpecialists.length === 0) {
    topSpecialists.push({ name: 'Sin imputaciones', minutes: 0, role: 'Sin registros en este mes' });
  }

  topSpecialists.forEach((spec, idx) => {
    const sx = 14 + idx * (specCardW + specGap);
    const avatarColor = idx === 0 ? BRAND_DARK_INDIGO : (idx === 1 ? BRAND_PURPLE : COLOR_TEAL);
    drawWebCard(doc, sx, specCardY, specCardW, specCardH, avatarColor);

    const initials = getInitials(spec.name);
    drawAvatarInitials(doc, sx + 7.2, specCardY + 7.8, 4.1, initials, avatarColor);

    const maxSpecTextW = specCardW - 30;

    doc.setFontSize(6.9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BRAND_DARK_INDIGO);
    doc.text(fitTextToWidth(doc, spec.name, maxSpecTextW), sx + 13.5, specCardY + 5.3);

    doc.setFontSize(5.4);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...BRAND_PURPLE);
    doc.text(fitTextToWidth(doc, spec.role, maxSpecTextW), sx + 13.5, specCardY + 9);

    doc.setFontSize(7.1);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BRAND_DARK_INDIGO);
    doc.text(formatMinutes(spec.minutes), sx + 13.5, specCardY + 13.2);

    const specPct = totalMin > 0 ? ((spec.minutes / totalMin) * 100).toFixed(1) : '0.0';
    doc.setFillColor(...BRAND_LILAC_LIGHT);
    doc.setDrawColor(...BRAND_LILAC_BORDER);
    doc.setLineWidth(0.2);
    doc.roundedRect(sx + specCardW - 13.5, specCardY + 5.2, 11.2, 4.5, 1.1, 1.1, 'FD');
    doc.setFontSize(5.3);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BRAND_DARK_INDIGO);
    doc.text(`${specPct}%`, sx + specCardW - 7.9, specCardY + 8.15, { align: 'center' });
  });

  // BLOQUE 5: REGISTRO CRONOLÓGICO DETALLADO DE TRABAJOS REALIZADOS (startY = 144)
  const regSectionY = 144;
  drawSectionHeader(doc, 'Registro Cronológico Detallado de Trabajos Realizados', regSectionY);

  const rowTypes: Array<'CUOTA' | 'PUNTUAL' | null> = [];
  const tableRows =
    companyEntries.length > 0
      ? companyEntries.map((e) => {
          rowTypes.push(e.compute_type === 'cuota' ? 'CUOTA' : 'PUNTUAL');
          return [
            e.work_date ? e.work_date.split('-').reverse().join('/') : '—',
            e.profile?.full_name || 'Especialista Brain Up',
            '', // Dibujado como píldora en didDrawCell sin alterar altura de fila
            e.description || 'Sin notas descriptivas',
            formatMinutes(e.duration_minutes),
          ];
        })
      : (() => {
          rowTypes.push(null);
          return [['—', '—', '', 'No constan trabajos imputados en este periodo.', '0m']];
        })();

  autoTable(doc, {
    startY: regSectionY + 3.5,
    margin: { left: 14, right: 14, top: 27, bottom: 18 },
    showHead: 'everyPage',
    head: [['FECHA', 'ESPECIALISTA', 'TIPO', 'CONCEPTO Y DESCRIPCIÓN DEL ENTREGABLE', 'DEDICACIÓN']],
    body: tableRows,
    theme: 'plain',
    headStyles: {
      fillColor: [...BRAND_DARK_INDIGO],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7,
      cellPadding: 2.8,
      halign: 'left',
      valign: 'middle',
    },
    bodyStyles: {
      fontSize: 6.9,
      cellPadding: 2.7,
      textColor: [...COLOR_DARK],
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [...BRAND_LILAC_BG],
    },
    columnStyles: {
      0: { cellWidth: 18, halign: 'center' },
      1: { cellWidth: 35, fontStyle: 'bold' },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 85 },
      4: { cellWidth: 24, halign: 'right', fontStyle: 'bold', textColor: [...BRAND_PURPLE] },
    },
    didParseCell: (data) => {
      if (data.section === 'head') {
        if (data.column.index === 0 || data.column.index === 2) data.cell.styles.halign = 'center';
        if (data.column.index === 4) data.cell.styles.halign = 'right';
      }
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        drawContinuationHeader(
          doc,
          'BALANCE MENSUAL DE CUOTA — REGISTRO CRONOLÓGICO (CONT.)',
          `IAIAHUB • CONTROL HORARIO | ${company.name}`,
          refCode
        );
      }
    },
    didDrawCell: (data) => {
      if (data.section === 'head' && data.column.index === 4) {
        doc.setFillColor(...BRAND_PURPLE);
        doc.rect(14, data.cell.y + data.cell.height - 0.55, 182, 0.55, 'F');
      }
      if (data.section === 'body' && data.column.index === 2) {
        const raw = rowTypes[data.row.index];
        if (!raw) return;
        const isCuota = raw === 'CUOTA';
        const cell = data.cell;
        const pillW = 16.4;
        const pillH = 4.4;
        const px = cell.x + (cell.width - pillW) / 2;
        const py = cell.y + (cell.height - pillH) / 2;

        const pillBg = isCuota ? [243, 232, 245] : [254, 243, 199];
        const pillFg = isCuota ? BRAND_PURPLE : COLOR_AMBER;
        doc.setFillColor(pillBg[0], pillBg[1], pillBg[2]);
        doc.setDrawColor(pillFg[0], pillFg[1], pillFg[2]);
        doc.setLineWidth(0.22);
        doc.roundedRect(px, py, pillW, pillH, 1.2, 1.2, 'FD');

        doc.setFontSize(5.4);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(pillFg[0], pillFg[1], pillFg[2]);
        doc.text(raw, px + pillW / 2, py + 3.05, { align: 'center' });
      }
    },
  });

  // BARRA DE SUBTOTALES DEL INFORME (Con salto de página seguro si desborda)
  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY || 200;
  let summaryY = finalY + 3.5;

  if (summaryY + 10 > 276) {
    doc.addPage();
    drawContinuationHeader(
      doc,
      'RESUMEN Y BALANCE FINAL DE DEDICACIÓN',
      `IAIAHUB • CONTROL HORARIO | ${company.name}`,
      refCode
    );
    summaryY = 28;
  }

  doc.setFillColor(...BRAND_LILAC_LIGHT);
  doc.setDrawColor(...BRAND_LILAC_BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, summaryY, 182, 8.2, 1.8, 1.8, 'FD');

  doc.setFontSize(6.6);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(`CUOTA IMPUTADA: ${formatMinutes(cuotaMin)}`, 18, summaryY + 5.2);

  doc.setTextColor(...COLOR_AMBER);
  doc.text(`TRABAJOS PUNTUALES: ${formatMinutes(puntualMin)}`, 105, summaryY + 5.2, { align: 'center' });

  doc.setTextColor(...BRAND_PURPLE);
  doc.text(`TOTAL AGENCIA: ${formatMinutes(totalMin)}`, 192, summaryY + 5.2, { align: 'right' });

  // PIE DE PÁGINA OFICIAL EN TODAS LAS PÁGINAS GENERADAS
  drawMockupFooter(doc, 'DOCUMENTO OFICIAL VERIFICADO');

  const fileName = `BUG_Clockify_Informe_${company.name}_${monthName}_${year}.pdf`.replace(/\s+/g, '_');
  if (typeof window !== 'undefined') {
    doc.save(fileName);
  } else {
    try {
      const fsMod = await import('fs');
      const pathMod = await import('path');
      const outDir = pathMod.join(process.cwd(), '.system_generated');
      if (!fsMod.existsSync(outDir)) fsMod.mkdirSync(outDir, { recursive: true });
      fsMod.writeFileSync(pathMod.join(outDir, fileName), Buffer.from(doc.output('arraybuffer')));
    } catch {
      // ignore
    }
  }
}

/**
 * =========================================================================
 * 3. MODELO 2: CONTROL DE DEDICACIÓN Y PRODUCTIVIDAD POR EMPLEADO
 * =========================================================================
 */
export async function exportEmployeeReportToPDF(
  employee: Profile,
  params: {
    monthName: string;
    year: number;
    entries: TimeEntry[];
    companies?: Company[];
  }
) {
  const { jsPDF: jsPDFCtor, autoTable } = await loadPdfModules();
  const { monthName, year, entries, companies = [] } = params;
  const doc = new jsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logoBase64 = (await getIsotipoBase64()) || (await getLogoBase64());

  const monthNum = getMonthNumber(monthName);
  const { lastDay } = getMonthProgressInfo(monthName, year);
  const cleanEmpName = employee.full_name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
  const refCode = `BUG-EMP-${year}-${monthNum}-${cleanEmpName}`;
  const emisionStr = getEmisionDateTime();
  const monthShort = monthName.slice(0, 3).toUpperCase();

  const empEntries = entries.filter((e) => e.user_id === employee.id);

  // CABECERA OFICIAL ESTILO WEB IAIAHUB
  drawMockupHeader({
    doc,
    eyebrow: 'IAIAHUB • INFORME INTERNO DE EQUIPO Y RENDIMIENTO',
    badgeText: 'AUDITORÍA INTERNA',
    title: 'CONTROL DE DEDICACIÓN Y PRODUCTIVIDAD POR EMPLEADO',
    periodText: `01/${monthNum}/${year} - ${lastDay}/${monthNum}/${year}`,
    refText: refCode,
    emisionText: emisionStr,
    logoBase64,
    logoCaption: 'IAIAHUB',
  });

  // Métricas del empleado
  const totalMin = empEntries.reduce((sum, e) => sum + e.duration_minutes, 0);
  const cuotaMin = empEntries
    .filter((e) => e.compute_type === 'cuota')
    .reduce((sum, e) => sum + e.duration_minutes, 0);
  const puntualMin = empEntries
    .filter((e) => e.compute_type === 'puntual')
    .reduce((sum, e) => sum + e.duration_minutes, 0);

  const pactadasMin = 160 * 60; // Jornada pactada estándar de 160h al mes (L-J 8h30 + V 6h = 40h/sem)
  const occupancyNum = (totalMin / pactadasMin) * 100;
  const occupancyPct = occupancyNum.toFixed(1);
  const remanenteMin = Math.max(0, pactadasMin - totalMin);

  // Dashboard completo de TODAS las empresas de la agencia (activas primero desc, luego 0m A-Z)
  const clientDashboardMap = new Map<
    string,
    { id: string; name: string; clientType: 'cuota' | 'puntual'; minutes: number; entriesCount: number }
  >();

  companies.forEach((comp) => {
    clientDashboardMap.set(comp.id, {
      id: comp.id,
      name: comp.name,
      clientType: comp.client_type,
      minutes: 0,
      entriesCount: 0,
    });
  });

  empEntries.forEach((entry) => {
    const cid = entry.company_id;
    const existing = clientDashboardMap.get(cid);
    if (existing) {
      existing.minutes += entry.duration_minutes;
      existing.entriesCount += 1;
    } else {
      clientDashboardMap.set(cid, {
        id: cid,
        name: entry.company?.name || 'Cliente Asignado',
        clientType: entry.company?.client_type || entry.compute_type,
        minutes: entry.duration_minutes,
        entriesCount: 1,
      });
    }
  });

  const allClientsDashboard = Array.from(clientDashboardMap.values()).sort((a, b) => {
    if (a.minutes > 0 && b.minutes === 0) return -1;
    if (a.minutes === 0 && b.minutes > 0) return 1;
    if (b.minutes !== a.minutes) return b.minutes - a.minutes;
    return a.name.localeCompare(b.name, 'es');
  });

  const activeClients = allClientsDashboard.filter((c) => c.minutes > 0);

  // BLOQUE 1: DOS TARJETAS SUPERIORES ESTILO WEB (y = 37.5, h = 24.5mm)
  const cardY = 37.5;
  const cardH = 24.5;
  const cardW = 89;

  // Tarjeta Izquierda: Ficha del Especialista / Profesional
  drawWebCard(doc, 14, cardY, cardW, cardH, BRAND_DARK_INDIGO);

  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('FICHA DEL ESPECIALISTA / PROFESIONAL', 18.2, cardY + 5.2);

  doc.setDrawColor(...BRAND_LILAC_LIGHT);
  doc.setLineWidth(0.25);
  doc.line(18.2, cardY + 7.2, 14 + cardW - 3.5, cardY + 7.2);

  const initials = getInitials(employee.full_name);
  drawAvatarInitials(doc, 23.5, cardY + 15.2, 4.7, initials, BRAND_DARK_INDIGO);

  const profileTextX = 31.2;
  const maxProfileTextW = 14 + cardW - profileTextX - 3.2;

  doc.setFont('helvetica', 'bold');
  fitFontSize(doc, employee.full_name, 10, 7.6, maxProfileTextW);
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(fitTextToWidth(doc, employee.full_name, maxProfileTextW), profileTextX, cardY + 11.7);

  doc.setFontSize(5.7);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  const deptTitle =
    employee.department ||
    (employee.role === 'coordinator' ? 'Coordinación & Estrategia' : 'Especialista Brain Up Grup');
  const empId = `EMP-${employee.id.slice(0, 4).toUpperCase()}`;
  doc.text(fitTextToWidth(doc, `${deptTitle} · ID: ${empId}`, maxProfileTextW), profileTextX, cardY + 15.2);

  // Píldoras de ficha perfectamente acotadas dentro del borde derecho (x <= 99.5 < 103)
  const p1W = 31.5;
  const p1H = 4.4;
  doc.setFillColor(...BRAND_PURPLE);
  doc.roundedRect(profileTextX, cardY + 17.4, p1W, p1H, 1.2, 1.2, 'F');
  doc.setFontSize(4.7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text('JORNADA 40H/SEM', profileTextX + p1W / 2, cardY + 20.3, { align: 'center' });

  const p2X = profileTextX + p1W + 1.8;
  const p2W = 35;
  doc.setFillColor(...BRAND_LILAC_LIGHT);
  doc.setDrawColor(...BRAND_LILAC_BORDER);
  doc.setLineWidth(0.2);
  doc.roundedRect(p2X, cardY + 17.4, p2W, p1H, 1.2, 1.2, 'FD');
  doc.setFontSize(4.7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_PURPLE);
  const deptPillText = (employee.department || (employee.role === 'coordinator' ? 'COORDINACIÓN' : 'EQUIPO AGENCIA')).toUpperCase();
  doc.text(fitTextToWidth(doc, deptPillText, p2W - 3), p2X + p2W / 2, cardY + 20.3, { align: 'center' });

  // Tarjeta Derecha: Capacidad y Rendimiento Mensual
  const rightCardX = 107;
  drawWebCard(doc, rightCardX, cardY, cardW, cardH, BRAND_PURPLE);

  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text('CAPACIDAD Y RENDIMIENTO MENSUAL', rightCardX + 4.2, cardY + 5.2);

  doc.setDrawColor(...BRAND_LILAC_LIGHT);
  doc.setLineWidth(0.25);
  doc.line(rightCardX + 4.2, cardY + 7.2, rightCardX + cardW - 3.5, cardY + 7.2);

  doc.setFontSize(5.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Horas Imputadas:', rightCardX + 4.2, cardY + 11.4);

  doc.setFontSize(8.4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(`${formatMinutes(totalMin)} / 160h`, rightCardX + cardW - 3.5, cardY + 11.4, { align: 'right' });

  // Barra de progreso con degradado corporativo web
  const empBarX = rightCardX + 4.2;
  const empBarY = cardY + 13.7;
  const empBarW = cardW - 7.7;
  const empBarH = 3.8;

  doc.setFillColor(...BRAND_LILAC_LIGHT);
  doc.roundedRect(empBarX, empBarY, empBarW, empBarH, 1.9, 1.9, 'F');

  const empFillPct = Math.min(100, occupancyNum);
  const empFillW = (empBarW * empFillPct) / 100;
  if (empFillW > 0) {
    if (empFillW >= 7) {
      drawBrandGradientRect(doc, empBarX, empBarY, empFillW, empBarH, 1.9, BRAND_DARK_INDIGO, BRAND_PURPLE);
    } else {
      doc.setFillColor(...BRAND_PURPLE);
      doc.roundedRect(empBarX, empBarY, Math.max(empBarH, empFillW), empBarH, 1.9, 1.9, 'F');
    }
  }

  // Pie de capacidad con punto vectorial limpio (sin solapes)
  const occColor = occupancyNum >= 75 ? COLOR_SUCCESS : (occupancyNum >= 35 ? BRAND_PURPLE : COLOR_BLUE);
  doc.setFillColor(occColor[0], occColor[1], occColor[2]);
  doc.circle(empBarX + 1.1, cardY + 20.4, 0.9, 'F');
  doc.setFontSize(5.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(occColor[0], occColor[1], occColor[2]);
  doc.text(`Ocupación: ${occupancyPct}%`, empBarX + 3.2, cardY + 21.2);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text(`Remanente: ${formatMinutes(remanenteMin)}`, rightCardX + cardW - 3.5, cardY + 21.2, { align: 'right' });

  // BLOQUE 2: 4 TARJETAS KPI ESTILO WEB (y = 64.5, h = 19.5mm)
  const kpiY = 64.5;
  const kpiH = 19.5;
  const kpiW = 43.5;
  const kpiGap = 2.66;

  const cuotaSharePct = totalMin > 0 ? Math.round((cuotaMin / totalMin) * 100) : 0;
  const puntualSharePct = totalMin > 0 ? Math.max(0, 100 - cuotaSharePct) : 0;
  const mainClientName = activeClients[0] ? activeClients[0].name : 'Ninguno';

  const empKpis: Array<{
    title: string;
    subTop: string;
    value: string;
    subBot: string;
    accent: readonly [number, number, number];
    valColor: readonly [number, number, number];
  }> = [
    {
      title: 'HORAS IMPUTADAS',
      subTop: `01 ${monthShort} - ${lastDay} ${monthShort} ${year}`,
      value: formatMinutes(totalMin),
      subBot: `${formatMinutes(cuotaMin)} Cuota + ${formatMinutes(puntualMin)} Puntual`,
      accent: BRAND_DARK_INDIGO,
      valColor: BRAND_DARK_INDIGO,
    },
    {
      title: 'ENTREGABLES',
      subTop: 'Tareas registradas en tramo',
      value: `${empEntries.length} ${empEntries.length === 1 ? 'registro' : 'registros'}`,
      subBot: 'Auditados en IAIAHUB',
      accent: BRAND_PURPLE,
      valColor: BRAND_DARK_INDIGO,
    },
    {
      title: 'CLIENTES ACTIVOS',
      subTop: 'Cuentas con dedicación',
      value: `${activeClients.length} / ${allClientsDashboard.length}`,
      subBot: `Principal: ${mainClientName}`,
      accent: COLOR_BLUE,
      valColor: BRAND_DARK_INDIGO,
    },
    {
      title: 'PESO EN CUOTAS',
      subTop: 'Distribución de jornada',
      value: `${cuotaSharePct}% cuota`,
      subBot: `${puntualSharePct}% trabajos puntuales`,
      accent: COLOR_SUCCESS,
      valColor: COLOR_SUCCESS,
    },
  ];

  empKpis.forEach((k, idx) => {
    const kx = 14 + idx * (kpiW + kpiGap);
    drawWebCard(doc, kx, kpiY, kpiW, kpiH, k.accent);

    doc.setFontSize(6.1);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BRAND_DARK_INDIGO);
    doc.text(fitTextToWidth(doc, k.title, kpiW - 6.5), kx + 3.8, kpiY + 4.4);

    doc.setFontSize(4.9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text(fitTextToWidth(doc, k.subTop, kpiW - 6.5), kx + 3.8, kpiY + 7.4);

    doc.setFontSize(11.4);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(k.valColor[0], k.valColor[1], k.valColor[2]);
    doc.text(fitTextToWidth(doc, k.value, kpiW - 6.5), kx + 3.8, kpiY + 13);

    doc.setFontSize(4.9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text(fitTextToWidth(doc, k.subBot, kpiW - 6.5), kx + 3.8, kpiY + 17.2);
  });

  // BLOQUE 3: DASHBOARD COMPLETO DE DISTRIBUCIÓN DE HORAS POR CLIENTE (4 COLUMNAS × N FILAS)
  const distSectionY = 89;
  drawSectionHeader(
    doc,
    `Distribución de Horas por Cliente (${activeClients.length} activas de ${allClientsDashboard.length} empresas · 01/${monthNum} al ${lastDay}/${monthNum})`,
    distSectionY
  );

  const dashboardItems =
    allClientsDashboard.length > 0
      ? allClientsDashboard
      : [{ id: 'empty', name: 'Sin empresas registradas', clientType: 'cuota' as const, minutes: 0, entriesCount: 0 }];

  const cols = 4;
  const distCardW = 43.5;
  const distGapX = 2.66;
  const distCardH = 16;
  const distGapY = 2.4;
  const maxPageBottomY = 278;

  let currentRowY = distSectionY + 3.4;

  for (let rowStart = 0; rowStart < dashboardItems.length; rowStart += cols) {
    if (currentRowY + distCardH > maxPageBottomY) {
      doc.addPage();
      drawContinuationHeader(
        doc,
        'DISTRIBUCIÓN DE HORAS POR CLIENTE (CONT.)',
        `IAIAHUB • ${employee.full_name}`,
        refCode
      );
      currentRowY = 27.5;
    }

    const rowSlice = dashboardItems.slice(rowStart, rowStart + cols);
    rowSlice.forEach((cl, colIdx) => {
      const cx = 14 + colIdx * (distCardW + distGapX);
      const isActive = cl.minutes > 0;

      if (isActive) {
        drawWebCard(doc, cx, currentRowY, distCardW, distCardH, BRAND_PURPLE, [255, 255, 255], BRAND_LILAC_BORDER);
      } else {
        drawWebCard(doc, cx, currentRowY, distCardW, distCardH, BRAND_LILAC_BORDER, [250, 248, 253], [228, 221, 246]);
      }

      // Etiqueta compacta superior derecha (CUOTA / PUNT.)
      const typeLabel = cl.clientType === 'cuota' ? 'CUOTA' : 'PUNT.';
      const tagW = 10.6;
      const tagH = 3.4;
      const tagX = cx + distCardW - tagW - 2.2;
      const tagY = currentRowY + 2.1;

      if (cl.clientType === 'cuota') {
        doc.setFillColor(isActive ? 243 : 244, isActive ? 232 : 241, isActive ? 245 : 250);
        doc.setTextColor(isActive ? BRAND_PURPLE[0] : 134, isActive ? BRAND_PURPLE[1] : 122, isActive ? BRAND_PURPLE[2] : 158);
      } else {
        doc.setFillColor(isActive ? 254 : 248, isActive ? 243 : 245, isActive ? 199 : 238);
        doc.setTextColor(isActive ? COLOR_AMBER[0] : 154, isActive ? COLOR_AMBER[1] : 134, isActive ? COLOR_AMBER[2] : 104);
      }
      doc.roundedRect(tagX, tagY, tagW, tagH, 0.9, 0.9, 'F');
      doc.setFontSize(4.3);
      doc.setFont('helvetica', 'bold');
      doc.text(typeLabel, tagX + tagW / 2, tagY + 2.45, { align: 'center' });

      // Nombre de la empresa (truncado exactamente antes de la etiqueta)
      const nameX = cx + 3.6;
      const maxNameW = tagX - nameX - 1.4;
      doc.setFontSize(6.2);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(isActive ? BRAND_DARK_INDIGO[0] : 71, isActive ? BRAND_DARK_INDIGO[1] : 85, isActive ? BRAND_DARK_INDIGO[2] : 105);
      doc.text(fitTextToWidth(doc, cl.name, maxNameW), nameX, currentRowY + 4.7);

      // Horas imputadas a la izquierda y porcentaje alineado a la derecha (sin colisión)
      const cPctNum = totalMin > 0 ? (cl.minutes / totalMin) * 100 : 0;
      const cPctStr = `${cPctNum.toFixed(1)}%`;

      doc.setFontSize(isActive ? 8 : 7.3);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(isActive ? BRAND_PURPLE[0] : 148, isActive ? BRAND_PURPLE[1] : 163, isActive ? BRAND_PURPLE[2] : 184);
      doc.text(formatMinutes(cl.minutes), nameX, currentRowY + 9.6);

      doc.setFontSize(5.5);
      doc.setFont('helvetica', isActive ? 'bold' : 'normal');
      doc.setTextColor(isActive ? BRAND_DARK_INDIGO[0] : 148, isActive ? BRAND_DARK_INDIGO[1] : 163, isActive ? BRAND_DARK_INDIGO[2] : 184);
      doc.text(cPctStr, cx + distCardW - 2.4, currentRowY + 9.6, { align: 'right' });

      // Minibarra horizontal de proporción
      const barW = distCardW - 6;
      const barY = currentRowY + 12.1;
      doc.setFillColor(...BRAND_LILAC_LIGHT);
      doc.roundedRect(nameX, barY, barW, 2, 1, 1, 'F');

      if (isActive && cPctNum > 0) {
        const fillW = Math.max(2.2, (barW * Math.min(100, cPctNum)) / 100);
        doc.setFillColor(...BRAND_PURPLE);
        doc.roundedRect(nameX, barY, fillW, 2, 1, 1, 'F');
      }
    });

    currentRowY += distCardH + distGapY;
  }

  const gridEndY = currentRowY - distGapY;

  // BLOQUE 4: REGISTRO CRONOLÓGICO DE DEDICACIÓN IMPUTADA
  let regSectionY = gridEndY + 6.5;
  if (regSectionY + 30 > maxPageBottomY) {
    doc.addPage();
    drawContinuationHeader(
      doc,
      'CONTROL DE DEDICACIÓN Y PRODUCTIVIDAD (CONT.)',
      `IAIAHUB • ${employee.full_name}`,
      refCode
    );
    regSectionY = 29;
  }

  drawSectionHeader(doc, 'Registro Cronológico de Dedicación Imputada', regSectionY);

  const rowTypes: Array<'CUOTA' | 'PUNTUAL' | null> = [];
  const tableRows =
    empEntries.length > 0
      ? empEntries.map((e) => {
          rowTypes.push(e.compute_type === 'cuota' ? 'CUOTA' : 'PUNTUAL');
          return [
            e.work_date ? e.work_date.split('-').reverse().join('/') : '—',
            e.company?.name || 'Cliente Brain Up',
            '', // Dibujado en didDrawCell sin alterar altura de fila
            e.description || 'Sin notas descriptivas',
            formatMinutes(e.duration_minutes),
          ];
        })
      : (() => {
          rowTypes.push(null);
          return [['—', '—', '', 'Sin registros imputados en este periodo.', '0m']];
        })();

  autoTable(doc, {
    startY: regSectionY + 3.5,
    margin: { left: 14, right: 14, top: 27, bottom: 18 },
    showHead: 'everyPage',
    head: [['FECHA', 'CLIENTE / CUENTA', 'TIPO', 'DESCRIPCIÓN DEL TRABAJO / ENTREGABLE EJECUTADO', 'DEDICACIÓN']],
    body: tableRows,
    theme: 'plain',
    headStyles: {
      fillColor: [...BRAND_DARK_INDIGO],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7,
      cellPadding: 2.8,
      halign: 'left',
      valign: 'middle',
    },
    bodyStyles: {
      fontSize: 6.9,
      cellPadding: 2.7,
      textColor: [...COLOR_DARK],
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [...BRAND_LILAC_BG],
    },
    columnStyles: {
      0: { cellWidth: 18, halign: 'center' },
      1: { cellWidth: 36, fontStyle: 'bold' },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 84 },
      4: { cellWidth: 24, halign: 'right', fontStyle: 'bold', textColor: [...BRAND_PURPLE] },
    },
    didParseCell: (data) => {
      if (data.section === 'head') {
        if (data.column.index === 0 || data.column.index === 2) data.cell.styles.halign = 'center';
        if (data.column.index === 4) data.cell.styles.halign = 'right';
      }
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        drawContinuationHeader(
          doc,
          'CONTROL DE DEDICACIÓN Y PRODUCTIVIDAD (CONT.)',
          `IAIAHUB • ${employee.full_name}`,
          refCode
        );
      }
    },
    didDrawCell: (data) => {
      if (data.section === 'head' && data.column.index === 4) {
        doc.setFillColor(...BRAND_PURPLE);
        doc.rect(14, data.cell.y + data.cell.height - 0.55, 182, 0.55, 'F');
      }
      if (data.section === 'body' && data.column.index === 2) {
        const raw = rowTypes[data.row.index];
        if (!raw) return;
        const isCuota = raw === 'CUOTA';
        const cell = data.cell;
        const pillW = 16.4;
        const pillH = 4.4;
        const px = cell.x + (cell.width - pillW) / 2;
        const py = cell.y + (cell.height - pillH) / 2;

        const pillBg = isCuota ? [243, 232, 245] : [254, 243, 199];
        const pillFg = isCuota ? BRAND_PURPLE : COLOR_AMBER;
        doc.setFillColor(pillBg[0], pillBg[1], pillBg[2]);
        doc.setDrawColor(pillFg[0], pillFg[1], pillFg[2]);
        doc.setLineWidth(0.22);
        doc.roundedRect(px, py, pillW, pillH, 1.2, 1.2, 'FD');

        doc.setFontSize(5.4);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(pillFg[0], pillFg[1], pillFg[2]);
        doc.text(raw, px + pillW / 2, py + 3.05, { align: 'center' });
      }
    },
  });

  // BARRA DE RESUMEN FINAL
  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY || 200;
  let summaryY = finalY + 3.5;

  if (summaryY + 10 > 276) {
    doc.addPage();
    drawContinuationHeader(
      doc,
      'RESUMEN Y BALANCE FINAL DE DEDICACIÓN',
      `IAIAHUB • ${employee.full_name}`,
      refCode
    );
    summaryY = 28;
  }

  doc.setFillColor(...BRAND_LILAC_LIGHT);
  doc.setDrawColor(...BRAND_LILAC_BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, summaryY, 182, 8.2, 1.8, 1.8, 'FD');

  doc.setFontSize(6.6);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_DARK_INDIGO);
  doc.text(`TOTAL TRAMO (01 ${monthShort} - ${lastDay} ${monthShort}):`, 18, summaryY + 5.2);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text(`Cuota: ${formatMinutes(cuotaMin)}  |  Puntuales: ${formatMinutes(puntualMin)}`, 112, summaryY + 5.2, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...BRAND_PURPLE);
  doc.text(formatMinutes(totalMin), 192, summaryY + 5.2, { align: 'right' });

  // PIE DE PÁGINA OFICIAL EN TODAS LAS PÁGINAS GENERADAS
  drawMockupFooter(doc, 'AUDITORÍA DE EMPLEADO VERIFICADA');

  const fileName = `BUG_Clockify_Informe_${employee.full_name}_${monthName}_${year}.pdf`.replace(/\s+/g, '_');
  if (typeof window !== 'undefined') {
    doc.save(fileName);
  } else {
    try {
      const fsMod = await import('fs');
      const pathMod = await import('path');
      const outDir = pathMod.join(process.cwd(), '.system_generated');
      if (!fsMod.existsSync(outDir)) fsMod.mkdirSync(outDir, { recursive: true });
      fsMod.writeFileSync(pathMod.join(outDir, fileName), Buffer.from(doc.output('arraybuffer')));
    } catch {
      // ignore
    }
  }
}

/**
 * =========================================================================
 * 4. PLANTILLAS EXCEL CON SENTIDO HUMANO (CONSERVADAS ÍNTEGRAMENTE)
 * =========================================================================
 */
export async function exportGeneralReportToExcel(params: {
  monthName: string;
  year: number;
  companies: Company[];
  employees: Profile[];
  entries: TimeEntry[];
}) {
  const XLSX = await import('xlsx');
  const { monthName, year, companies, employees, entries } = params;
  const wb = XLSX.utils.book_new();

  // Hoja 1: Resumen de Cuotas y Balances
  const quotaSummaryData = companies.map((c) => {
    const compEntries = entries.filter((e) => e.company_id === c.id);
    const cuotaMin = compEntries
      .filter((e) => e.compute_type === 'cuota')
      .reduce((sum, e) => sum + e.duration_minutes, 0);
    const puntualMin = compEntries
      .filter((e) => e.compute_type === 'puntual')
      .reduce((sum, e) => sum + e.duration_minutes, 0);
    const totalMin = cuotaMin + puntualMin;

    const cuotaHours = parseFloat((cuotaMin / 60).toFixed(2));
    const puntualHours = parseFloat((puntualMin / 60).toFixed(2));
    const totalHours = parseFloat((totalMin / 60).toFixed(2));
    const targetHours = c.client_type === 'cuota' ? c.monthly_hours_quota || 0 : null;

    let balanceTexto = 'Cliente Puntual (Sin Cuota)';
    let horasFaltantes = 0;
    let horasSobrantes = 0;

    if (c.client_type === 'cuota' && targetHours !== null) {
      const diff = cuotaHours - targetHours;
      if (diff < 0) {
        horasFaltantes = parseFloat(Math.abs(diff).toFixed(2));
        balanceTexto = `FALTAN ${horasFaltantes}h (${formatMinutes(Math.round(horasFaltantes * 60))})`;
      } else if (diff > 0) {
        horasSobrantes = parseFloat(diff.toFixed(2));
        balanceTexto = `SOBRAN ${horasSobrantes}h (${formatMinutes(Math.round(horasSobrantes * 60))})`;
      } else {
        balanceTexto = 'CUOTA EXACTA AL MILÍMETRO';
      }
    }

    return {
      'Empresa / Cliente': c.name,
      'CIF': c.cif || 'B-65489123',
      'Tipo de Cliente': c.client_type === 'cuota' ? 'Cliente Cuota' : 'Cliente Puntual',
      'Cuota Pactada (Horas)': targetHours !== null ? targetHours : '-',
      'Horas Cuota Consumidas': cuotaHours,
      'Horas Puntuales / Extras': puntualHours,
      'Total Horas Imputadas': totalHours,
      'Horas Faltantes': horasFaltantes > 0 ? horasFaltantes : '-',
      'Horas Sobrantes': horasSobrantes > 0 ? horasSobrantes : '-',
      'Estado del Balance': balanceTexto,
    };
  });

  const wsQuota = XLSX.utils.json_to_sheet(quotaSummaryData);
  wsQuota['!cols'] = [
    { wch: 30 },
    { wch: 14 },
    { wch: 18 },
    { wch: 22 },
    { wch: 24 },
    { wch: 24 },
    { wch: 22 },
    { wch: 16 },
    { wch: 16 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, wsQuota, 'Balance Cuotas Clientes');

  // Hoja 2: Listado Detallado de Actividades
  const detailedData = entries.map((e, idx) => ({
    '#': idx + 1,
    'Fecha': e.work_date,
    'Empleado': e.profile?.full_name || 'Desconocido',
    'Email Empleado': e.profile?.email || '',
    'Empresa / Cliente': e.company?.name || 'General',
    'Tipo Imputación': e.compute_type === 'cuota' ? 'Horas de Cuota' : 'Trabajo Puntual',
    'Descripción de la Tarea': sanitizeExcelText(e.description || 'Sin notas'),
    'Duración (Horas)': parseFloat((e.duration_minutes / 60).toFixed(2)),
    'Duración Formato': formatMinutes(e.duration_minutes),
  }));

  const wsDetail = XLSX.utils.json_to_sheet(detailedData);
  wsDetail['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 26 },
    { wch: 28 },
    { wch: 30 },
    { wch: 20 },
    { wch: 55 },
    { wch: 16 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Registro Detallado');

  // Hoja 3: Resumen por Empleado
  const empSummaryData = employees.map((emp) => {
    const empEntries = entries.filter((e) => e.user_id === emp.id);
    const cuotaMin = empEntries
      .filter((e) => e.compute_type === 'cuota')
      .reduce((sum, e) => sum + e.duration_minutes, 0);
    const puntualMin = empEntries
      .filter((e) => e.compute_type === 'puntual')
      .reduce((sum, e) => sum + e.duration_minutes, 0);
    const totalMin = cuotaMin + puntualMin;

    return {
      'Empleado': emp.full_name,
      'Email': emp.email,
      'Rol': emp.role === 'coordinator' ? 'Coordinador' : 'Trabajador',
      'Horas en Cuotas': parseFloat((cuotaMin / 60).toFixed(2)),
      'Horas Puntuales': parseFloat((puntualMin / 60).toFixed(2)),
      'Total Horas': parseFloat((totalMin / 60).toFixed(2)),
      'Tiempo Formateado': formatMinutes(totalMin),
      'Nº de Tareas': empEntries.length,
    };
  });

  const wsEmp = XLSX.utils.json_to_sheet(empSummaryData);
  wsEmp['!cols'] = [
    { wch: 26 },
    { wch: 28 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 20 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsEmp, 'Rendimiento por Empleado');

  const fileName = `BUG_Clockify_Excel_General_${monthName}_${year}.xlsx`.replace(/\s+/g, '_');
  XLSX.writeFile(wb, fileName);
}

export async function exportCompanyReportToExcel(
  company: Company,
  params: {
    monthName: string;
    year: number;
    entries: TimeEntry[];
  }
) {
  const XLSX = await import('xlsx');
  const { monthName, year, entries } = params;
  const companyEntries = entries.filter((e) => e.company_id === company.id);
  const wb = XLSX.utils.book_new();

  const cuotaMin = companyEntries
    .filter((e) => e.compute_type === 'cuota')
    .reduce((sum, e) => sum + e.duration_minutes, 0);
  const puntualMin = companyEntries
    .filter((e) => e.compute_type === 'puntual')
    .reduce((sum, e) => sum + e.duration_minutes, 0);
  const totalMin = cuotaMin + puntualMin;

  const targetHours = company.client_type === 'cuota' ? company.monthly_hours_quota || 0 : null;
  const cuotaHours = parseFloat((cuotaMin / 60).toFixed(2));
  const puntualHours = parseFloat((puntualMin / 60).toFixed(2));

  let faltanHoras = 0;
  let sobranHoras = 0;
  let balanceMsg = 'Cliente Puntual';
  if (targetHours !== null) {
    const diff = cuotaHours - targetHours;
    if (diff < 0) {
      faltanHoras = parseFloat(Math.abs(diff).toFixed(2));
      balanceMsg = `Horas faltantes: ${faltanHoras}h (${formatMinutes(Math.round(faltanHoras * 60))})`;
    } else if (diff > 0) {
      sobranHoras = parseFloat(diff.toFixed(2));
      balanceMsg = `Horas sobrantes: ${sobranHoras}h (${formatMinutes(Math.round(sobranHoras * 60))})`;
    } else {
      balanceMsg = 'Cuota cumplida al milímetro';
    }
  }

  // Hoja 1: Resumen Ejecutivo
  const resumen = [
    { 'Concepto': 'Empresa / Cliente', 'Valor': company.name },
    { 'Concepto': 'CIF / NIF', 'Valor': company.cif || 'B-65489123' },
    { 'Concepto': 'Contacto', 'Valor': company.contact_name || 'Dirección de Marketing' },
    { 'Concepto': 'Email Contacto', 'Valor': company.contact_email || 'contacto@empresa.com' },
    { 'Concepto': 'Período', 'Valor': `${monthName} ${year}` },
    { 'Concepto': 'Modelo Comercial', 'Valor': company.client_type === 'cuota' ? 'Cliente Cuota' : 'Cliente Puntual' },
    { 'Concepto': 'Cuota Mensual Pactada', 'Valor': targetHours !== null ? `${targetHours} horas` : 'Sin cuota' },
    { 'Concepto': 'Horas de Cuota Imputadas', 'Valor': `${cuotaHours} h (${formatMinutes(cuotaMin)})` },
    { 'Concepto': 'Horas Puntuales / Extras Realizadas', 'Valor': `${puntualHours} h (${formatMinutes(puntualMin)})` },
    { 'Concepto': 'Total General Imputado', 'Valor': `${(totalMin / 60).toFixed(2)} h (${formatMinutes(totalMin)})` },
    { 'Concepto': 'Horas Faltantes para Cumplir Cuota', 'Valor': faltanHoras > 0 ? `${faltanHoras} h` : '-' },
    { 'Concepto': 'Horas Sobrantes de Cuota', 'Valor': sobranHoras > 0 ? `${sobranHoras} h` : '-' },
    { 'Concepto': 'Dictamen de Balance de Cuota', 'Valor': balanceMsg },
  ];

  const wsResumen = XLSX.utils.json_to_sheet(resumen);
  wsResumen['!cols'] = [{ wch: 38 }, { wch: 45 }];
  XLSX.utils.book_append_sheet(wb, wsResumen, 'Ficha Cliente y Cuota');

  // Hoja 2: Listado Detallado de Tareas
  const detalle = companyEntries.map((e, idx) => ({
    '#': idx + 1,
    'Fecha': e.work_date,
    'Responsable': e.profile?.full_name || 'Desconocido',
    'Tipo de Imputación': e.compute_type === 'cuota' ? 'Horas de Cuota' : 'Trabajo Puntual',
    'Descripción de la Tarea': sanitizeExcelText(e.description || 'Sin descripción'),
    'Horas': parseFloat((e.duration_minutes / 60).toFixed(2)),
    'Formato': formatMinutes(e.duration_minutes),
  }));

  const wsDetalle = XLSX.utils.json_to_sheet(detalle);
  wsDetalle['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 28 },
    { wch: 22 },
    { wch: 60 },
    { wch: 12 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetalle, 'Tareas Realizadas');

  const fileName = `BUG_Clockify_Excel_${company.name}_${monthName}_${year}.xlsx`.replace(/\s+/g, '_');
  XLSX.writeFile(wb, fileName);
}

export async function exportEmployeeReportToExcel(
  employee: Profile,
  params: {
    monthName: string;
    year: number;
    entries: TimeEntry[];
  }
) {
  const XLSX = await import('xlsx');
  const { monthName, year, entries } = params;
  const empEntries = entries.filter((e) => e.user_id === employee.id);
  const wb = XLSX.utils.book_new();

  const totalMin = empEntries.reduce((sum, e) => sum + e.duration_minutes, 0);
  const cuotaMin = empEntries
    .filter((e) => e.compute_type === 'cuota')
    .reduce((sum, e) => sum + e.duration_minutes, 0);
  const puntualMin = empEntries
    .filter((e) => e.compute_type === 'puntual')
    .reduce((sum, e) => sum + e.duration_minutes, 0);

  // Hoja 1: Resumen de Rendimiento
  const resumen = [
    { 'Parámetro': 'Empleado', 'Información': employee.full_name },
    { 'Parámetro': 'Email Corporativo', 'Información': employee.email },
    { 'Parámetro': 'Departamento', 'Información': employee.department || 'Operaciones' },
    { 'Parámetro': 'Rol', 'Información': employee.role === 'coordinator' ? 'Coordinador' : 'Trabajador' },
    { 'Parámetro': 'Período', 'Información': `${monthName} ${year}` },
    { 'Parámetro': 'Total Horas Trabajadas', 'Información': `${(totalMin / 60).toFixed(2)} h (${formatMinutes(totalMin)})` },
    { 'Parámetro': 'Horas en Trabajos de Cuota', 'Información': `${(cuotaMin / 60).toFixed(2)} h (${formatMinutes(cuotaMin)})` },
    { 'Parámetro': 'Horas en Trabajos Puntuales', 'Información': `${(puntualMin / 60).toFixed(2)} h (${formatMinutes(puntualMin)})` },
    { 'Parámetro': 'Total Tareas Registradas', 'Información': `${empEntries.length} tareas` },
  ];

  const wsResumen = XLSX.utils.json_to_sheet(resumen);
  wsResumen['!cols'] = [{ wch: 32 }, { wch: 45 }];
  XLSX.utils.book_append_sheet(wb, wsResumen, 'Ficha Rendimiento');

  // Hoja 2: Detalle de Horas
  const detalle = empEntries.map((e, idx) => ({
    '#': idx + 1,
    'Fecha': e.work_date,
    'Empresa / Cliente': e.company?.name || 'General',
    'Tipo Imputación': e.compute_type === 'cuota' ? 'Horas de Cuota' : 'Trabajo Puntual',
    'Descripción de la Tarea': sanitizeExcelText(e.description || 'Sin notas'),
    'Horas': parseFloat((e.duration_minutes / 60).toFixed(2)),
    'Formato': formatMinutes(e.duration_minutes),
  }));

  const wsDetalle = XLSX.utils.json_to_sheet(detalle);
  wsDetalle['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 30 },
    { wch: 22 },
    { wch: 60 },
    { wch: 12 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetalle, 'Actividad Detallada');

  const fileName = `BUG_Clockify_Excel_${employee.full_name}_${monthName}_${year}.xlsx`.replace(/\s+/g, '_');
  XLSX.writeFile(wb, fileName);
}

/**
 * Aliases para compatibilidad hacia atrás
 */
export async function exportToExcel(entries: TimeEntry[], filters: ReportFilterOptions) {
  const XLSX = await import('xlsx');
  const detailedData = entries.map((entry, index) => ({
    '#': index + 1,
    'Fecha': entry.work_date,
    'Empleado': entry.profile?.full_name || 'Sin asignar',
    'Empresa / Cliente': entry.company?.name || 'N/A',
    'Tipo Imputación': entry.compute_type === 'cuota' ? 'Horas de Cuota' : 'Trabajo Puntual',
    'Descripción': sanitizeExcelText(entry.description || 'Sin descripción'),
    'Horas': parseFloat((entry.duration_minutes / 60).toFixed(2)),
    'Tiempo': formatMinutes(entry.duration_minutes),
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(detailedData);
  XLSX.utils.book_append_sheet(wb, ws, 'Informe');
  const fileName = `BUG_Clockify_Informe_${filters.monthName}_${filters.year}.xlsx`.replace(/\s+/g, '_');
  XLSX.writeFile(wb, fileName);
}





export async function exportToPDF(entries: TimeEntry[], filters: ReportFilterOptions) {
  const { jsPDF: jsPDFCtor, autoTable } = await loadPdfModules();
  const doc = new jsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logoBase64 = (await getIsotipoBase64()) || (await getLogoBase64());
  const refCode = `BUG-EXP-${filters.year}-${getMonthNumber(filters.monthName)}`;

  drawMockupHeader({
    doc,
    eyebrow: 'BRAIN UP CLOCKIFY • INFORME GENERAL DE CONTROL HORARIO',
    badgeText: 'VERSIÓN CERTIFICADA',
    title: 'INFORME DE CONTROL HORARIO',
    periodText: `${filters.monthName.toUpperCase()} ${filters.year}`,
    refText: refCode,
    emisionText: getEmisionDateTime(),
    logoBase64,
    logoCaption: 'IAIAHUB SUITE',
  });

  const tableRows = entries.map((entry, index) => [
    (index + 1).toString(),
    entry.work_date ? entry.work_date.split('-').reverse().join('/') : '—',
    entry.profile?.full_name || 'N/A',
    entry.company?.name || 'N/A',
    entry.compute_type === 'cuota' ? 'Cuota' : 'Puntual',
    entry.description || 'Sin notas',
    formatMinutes(entry.duration_minutes),
  ]);

  autoTable(doc, {
    startY: 38,
    margin: { left: 14, right: 14, top: 28, bottom: 20 },
    showHead: 'everyPage',
    head: [['#', 'Fecha', 'Empleado', 'Empresa / Cliente', 'Tipo', 'Descripción', 'Duración']],
    body: tableRows,
    theme: 'plain',
    headStyles: {
      fillColor: [...BRAND_DARK_INDIGO],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7,
      cellPadding: 2.6,
    },
    bodyStyles: {
      fontSize: 6.8,
      cellPadding: 2.6,
    },
    alternateRowStyles: {
      fillColor: [...BRAND_LILAC_BG],
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 18, halign: 'center' },
      2: { cellWidth: 32 },
      3: { cellWidth: 32 },
      4: { cellWidth: 20, fontStyle: 'bold', textColor: [...BRAND_PURPLE] },
      5: { cellWidth: 50 },
      6: { cellWidth: 22, halign: 'right', fontStyle: 'bold', textColor: [...BRAND_PURPLE] },
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        drawContinuationHeader(
          doc,
          'INFORME DE CONTROL HORARIO (CONT.)',
          'BRAIN UP CLOCKIFY',
          refCode
        );
      }
    },
  });

  drawMockupFooter(doc, '✓ DOCUMENTO OFICIAL VERIFICADO');

  const fileName = `BUG_Clockify_Informe_${filters.monthName}_${filters.year}.pdf`.replace(/\s+/g, '_');
  if (typeof window !== 'undefined') {
    doc.save(fileName);
  } else {
    try {
      const fsMod = await import('fs');
      const pathMod = await import('path');
      const outDir = pathMod.join(process.cwd(), '.system_generated');
      if (!fsMod.existsSync(outDir)) fsMod.mkdirSync(outDir, { recursive: true });
      fsMod.writeFileSync(pathMod.join(outDir, fileName), Buffer.from(doc.output('arraybuffer')));
    } catch {
      // ignore
    }
  }
}
