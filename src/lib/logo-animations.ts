import { Company } from '@/types/database';

export type LogoMotionStyle =
  | 'dot-pop'
  | 'lens-focus'
  | 'heartbeat-double'
  | 'chip-rise'
  | 'glint-sweep'
  | 'prism-shift'
  | 'sheen-editorial'
  | 'power-settle'
  | 'brain-pulse'
  | 'coffee-warm'
  | 'wave-tilt'
  | 'spiral-bloom'
  | 'ember-glow'
  | 'book-nod'
  | 'metallic-luster'
  | 'leaf-breeze'
  | 'transport-glide'
  | 'balance-float'
  | 'raven-poise'
  | 'stage-groove'
  | 'floral-float'
  | 'heavy-anchor'
  | 'drop-drip'
  | 'dental-sparkle'
  | 'blade-slash'
  | 'ecg-pulse'
  | 'ribbon-breathe'
  | 'truck-cruise'
  | 'ribbon-dance'
  | 'circuit-pulse'
  | 'bracket-embrace'
  | 'volt-charge';

export type LogoSvgAccent =
  | 'none'
  | 'cyan-ping'
  | 'core-glow'
  | 'diamond-sparkle'
  | 'signal-arcs'
  | 'arterial-halo'
  | 'orbit-spark'
  | 'duo-prism'
  | 'sheen-diagonal'
  | 'node-cluster'
  | 'synapse-sparks'
  | 'coffee-steam'
  | 'eco-ripples'
  | 'sonar-ring'
  | 'ember-sparks'
  | 'scholar-glint'
  | 'leaf-shine'
  | 'speed-lines'
  | 'kinetic-dots'
  | 'wing-gleam'
  | 'stage-lights'
  | 'jewel-sparkles'
  | 'tech-scan'
  | 'cmyk-halo'
  | 'enamel-gleam'
  | 'arch-rule'
  | 'katana-glint'
  | 'ecg-wave'
  | 'navy-aura'
  | 'confetti-glints'
  | 'circuit-sparks'
  | 'clean-molecules'
  | 'volt-circuit';

export interface LogoAnimationProfile {
  /** Slug normalizado del logo o familia */
  key: string;
  /** Categoría visual / sector */
  category: string;
  /** Clase de movimiento físico CSS sobre el logotipo */
  motion: LogoMotionStyle;
  /** Micro-capa SVG superpuesta acorde al diseño del logo */
  accent: LogoSvgAccent;
  /** Color principal de destello / aura */
  accentColor: string;
  /** Color secundario opcional */
  secondaryColor?: string;
}

const SLUG_PROFILES: Record<string, LogoAnimationProfile> = {
  alehuub: {
    key: 'alehuub',
    category: 'Digital / Creativo',
    motion: 'dot-pop',
    accent: 'cyan-ping',
    accentColor: '#38BDF8',
  },
  'alpha-media-group': {
    key: 'alpha-media-group',
    category: 'Media / Audiovisual',
    motion: 'lens-focus',
    accent: 'core-glow',
    accentColor: '#F97316',
    secondaryColor: '#EC4899',
  },
  'amore-di-cuore': {
    key: 'amore-di-cuore',
    category: 'Joyería / Romance',
    motion: 'heartbeat-double',
    accent: 'diamond-sparkle',
    accentColor: '#9F1239',
  },
  aonchip: {
    key: 'aonchip',
    category: 'Tecnología / Hardware',
    motion: 'chip-rise',
    accent: 'signal-arcs',
    accentColor: '#10B981',
  },
  aortahub: {
    key: 'aortahub',
    category: 'Salud / Conector',
    motion: 'heartbeat-double',
    accent: 'arterial-halo',
    accentColor: '#DC2626',
  },
  asmedic: {
    key: 'asmedic',
    category: 'Salud / Órbita',
    motion: 'glint-sweep',
    accent: 'orbit-spark',
    accentColor: '#EA580C',
  },
  asovall: {
    key: 'asovall',
    category: 'Consultoría / Geométrico',
    motion: 'prism-shift',
    accent: 'duo-prism',
    accentColor: '#2563EB',
    secondaryColor: '#F59E0B',
  },
  bac: {
    key: 'bac',
    category: 'Editorial / Minimal',
    motion: 'sheen-editorial',
    accent: 'sheen-diagonal',
    accentColor: '#DC2626',
  },
  bni: {
    key: 'bni',
    category: 'Networking / Negocios',
    motion: 'power-settle',
    accent: 'node-cluster',
    accentColor: '#DC2626',
  },
  'brain-up': {
    key: 'brain-up',
    category: 'Agencia / Brain Up',
    motion: 'brain-pulse',
    accent: 'synapse-sparks',
    accentColor: '#8E0E75',
    secondaryColor: '#191654',
  },
  'cafes-pont': {
    key: 'cafes-pont',
    category: 'Café / Hostelería',
    motion: 'coffee-warm',
    accent: 'coffee-steam',
    accentColor: '#DC2626',
  },
  cervi: {
    key: 'cervi',
    category: 'Fluido / Sostenible',
    motion: 'wave-tilt',
    accent: 'eco-ripples',
    accentColor: '#059669',
  },
  coral: {
    key: 'coral',
    category: 'Comunicación / Digital',
    motion: 'spiral-bloom',
    accent: 'sonar-ring',
    accentColor: '#E11D48',
  },
  'el-se7-restaurant': {
    key: 'el-se7-restaurant',
    category: 'Restauración / Brasa',
    motion: 'ember-glow',
    accent: 'ember-sparks',
    accentColor: '#D97706',
  },
  'escola-goya': {
    key: 'escola-goya',
    category: 'Educación / Academia',
    motion: 'book-nod',
    accent: 'scholar-glint',
    accentColor: '#1E3A8A',
  },
  'genesca-advocats': {
    key: 'genesca-advocats',
    category: 'Legal / Boutique',
    motion: 'metallic-luster',
    accent: 'sheen-diagonal',
    accentColor: '#847E38',
  },
  indcresa: {
    key: 'indcresa',
    category: 'Cacao / Natural',
    motion: 'leaf-breeze',
    accent: 'leaf-shine',
    accentColor: '#78350F',
  },
  jdg: {
    key: 'jdg',
    category: 'Transporte / Logística',
    motion: 'transport-glide',
    accent: 'speed-lines',
    accentColor: '#1E3A8A',
  },
  kine3: {
    key: 'kine3',
    category: 'Fisioterapia / Bienestar',
    motion: 'balance-float',
    accent: 'kinetic-dots',
    accentColor: '#06B6D4',
  },
  kurooi: {
    key: 'kurooi',
    category: 'Identidad / Silueta',
    motion: 'raven-poise',
    accent: 'wing-gleam',
    accentColor: '#1E293B',
  },
  'legends-dance-hall': {
    key: 'legends-dance-hall',
    category: 'Música / Escenario',
    motion: 'stage-groove',
    accent: 'stage-lights',
    accentColor: '#F59E0B',
    secondaryColor: '#2563EB',
  },
  'mg-things': {
    key: 'mg-things',
    category: 'Joyería / Floral',
    motion: 'floral-float',
    accent: 'jewel-sparkles',
    accentColor: '#EC4899',
  },
  msj: {
    key: 'msj',
    category: 'Tecnología / Potencia',
    motion: 'heavy-anchor',
    accent: 'tech-scan',
    accentColor: '#334155',
  },
  quimovil: {
    key: 'quimovil',
    category: 'Color / Impresión CMYK',
    motion: 'drop-drip',
    accent: 'cmyk-halo',
    accentColor: '#EC4899',
    secondaryColor: '#06B6D4',
  },
  'rocamora-dental': {
    key: 'rocamora-dental',
    category: 'Clínica Dental',
    motion: 'dental-sparkle',
    accent: 'enamel-gleam',
    accentColor: '#2563EB',
  },
  santos: {
    key: 'santos',
    category: 'Arquitectura / Diseño',
    motion: 'sheen-editorial',
    accent: 'arch-rule',
    accentColor: '#334155',
  },
  senkkai: {
    key: 'senkkai',
    category: 'Cultura / Samurái',
    motion: 'blade-slash',
    accent: 'katana-glint',
    accentColor: '#0F172A',
  },
  sibelmed: {
    key: 'sibelmed',
    category: 'Electromedicina',
    motion: 'ecg-pulse',
    accent: 'ecg-wave',
    accentColor: '#0284C7',
  },
  sigma: {
    key: 'sigma',
    category: 'Consultoría / Precisión',
    motion: 'ribbon-breathe',
    accent: 'navy-aura',
    accentColor: '#1E1B4B',
  },
  soyco: {
    key: 'soyco',
    category: 'Reparto / Logística',
    motion: 'truck-cruise',
    accent: 'speed-lines',
    accentColor: '#F59E0B',
  },
  'splendid-events': {
    key: 'splendid-events',
    category: 'Eventos / Celebración',
    motion: 'ribbon-dance',
    accent: 'confetti-glints',
    accentColor: '#F97316',
  },
  valherum: {
    key: 'valherum',
    category: 'Ciberseguridad / Tech',
    motion: 'circuit-pulse',
    accent: 'circuit-sparks',
    accentColor: '#0F766E',
  },
  'verity-abogada': {
    key: 'verity-abogada',
    category: 'Abogacía / Editorial',
    motion: 'bracket-embrace',
    accent: 'sheen-diagonal',
    accentColor: '#B45309',
  },
  'viver-cleantech': {
    key: 'viver-cleantech',
    category: 'Energía Limpia / Eco',
    motion: 'leaf-breeze',
    accent: 'clean-molecules',
    accentColor: '#16A34A',
  },
  volttium: {
    key: 'volttium',
    category: 'Electrónica / Energía',
    motion: 'volt-charge',
    accent: 'volt-circuit',
    accentColor: '#EA580C',
  },
};

const DEFAULT_FALLBACK_PROFILE: LogoAnimationProfile = {
  key: 'default',
  category: 'Corporativo',
  motion: 'ribbon-breathe',
  accent: 'sheen-diagonal',
  accentColor: '#8E0E75',
};

function normalizeSlug(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function extractSlugFromLogoUrl(logoUrl?: string | null): string {
  if (!logoUrl) return '';
  const match = logoUrl.match(/\/logos\/([^/?#.]+)\./i);
  if (match && match[1]) return normalizeSlug(match[1]);
  if (logoUrl.includes('bug_isotipo') || logoUrl.includes('bug_logotipo')) {
    return 'brain-up';
  }
  return '';
}

function inferFallbackByKeywords(companyName?: string | null): LogoAnimationProfile {
  const norm = normalizeSlug(companyName || '');
  if (!norm) return DEFAULT_FALLBACK_PROFILE;

  if (/(cafe|coffee|bar|restaur|gastro|cocina|bakery)/.test(norm)) {
    return {
      key: `auto-${norm}`,
      category: 'Hostelería',
      motion: 'coffee-warm',
      accent: 'coffee-steam',
      accentColor: '#D97706',
    };
  }
  if (/(dental|clinic|medic|salud|farma|fisio|health)/.test(norm)) {
    return {
      key: `auto-${norm}`,
      category: 'Salud',
      motion: 'ecg-pulse',
      accent: 'ecg-wave',
      accentColor: '#0284C7',
    };
  }
  if (/(tech|volt|ener|chip|cyber|soft|data|cloud|digital|media)/.test(norm)) {
    return {
      key: `auto-${norm}`,
      category: 'Tecnología',
      motion: 'volt-charge',
      accent: 'circuit-sparks',
      accentColor: '#0F766E',
    };
  }
  if (/(eco|green|clean|bio|agro|viver|natura|solar)/.test(norm)) {
    return {
      key: `auto-${norm}`,
      category: 'Ecológico',
      motion: 'leaf-breeze',
      accent: 'clean-molecules',
      accentColor: '#16A34A',
    };
  }
  if (/(trans|logist|cargo|envio|express|motor)/.test(norm)) {
    return {
      key: `auto-${norm}`,
      category: 'Transporte',
      motion: 'transport-glide',
      accent: 'speed-lines',
      accentColor: '#1E3A8A',
    };
  }
  if (/(advoc|abog|legal|ley|consult|asesor|inmo)/.test(norm)) {
    return {
      key: `auto-${norm}`,
      category: 'Consultoría / Legal',
      motion: 'metallic-luster',
      accent: 'sheen-diagonal',
      accentColor: '#8E0E75',
    };
  }
  if (/(event|music|dance|fiesta|show|joya|jewel|flor)/.test(norm)) {
    return {
      key: `auto-${norm}`,
      category: 'Eventos / Lifestyle',
      motion: 'floral-float',
      accent: 'jewel-sparkles',
      accentColor: '#EC4899',
    };
  }
  return DEFAULT_FALLBACK_PROFILE;
}

/**
 * Resuelve el perfil de animación propio de un logotipo según la ruta real del logo
 * o el nombre normalizado de la empresa, con inferencia automática para futuros clientes.
 */
export function resolveLogoAnimationProfile(
  company?: Pick<Company, 'id' | 'name' | 'logo_url'> | null,
  logoUrl?: string | null,
  name?: string | null
): LogoAnimationProfile {
  const effectiveUrl = logoUrl !== undefined ? logoUrl : company?.logo_url;
  const effectiveName = name ?? company?.name;

  const urlSlug = extractSlugFromLogoUrl(effectiveUrl);
  if (urlSlug && SLUG_PROFILES[urlSlug]) {
    return SLUG_PROFILES[urlSlug];
  }

  const nameSlug = normalizeSlug(effectiveName || '');
  if (nameSlug && SLUG_PROFILES[nameSlug]) {
    return SLUG_PROFILES[nameSlug];
  }

  // Coincidencia parcial por si la empresa se llama "Cafès Pont S.L." o similar
  if (nameSlug) {
    const partialMatch = Object.keys(SLUG_PROFILES).find(
      (slug) => nameSlug.includes(slug) || slug.includes(nameSlug)
    );
    if (partialMatch) {
      return SLUG_PROFILES[partialMatch];
    }
  }

  return inferFallbackByKeywords(effectiveName);
}
