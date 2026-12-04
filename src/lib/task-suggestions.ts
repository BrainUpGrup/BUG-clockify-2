import { Company, TimeEntry } from '@/types/database';
import { safeGetLocalStorage, safeSetLocalStorage } from '@/lib/utils';
import { extractEntryHour } from '@/lib/smart-company-predictor';

export type TaskSuggestionSource =
  | 'company_history'
  | 'quota_activity'
  | 'taskflow'
  | 'global_history';

export type SuggestionMatchKind = 'none' | 'prefix' | 'word_prefix' | 'substring';

export interface TaskSuggestion {
  /** Clave normalizada única (empresa o global + título normalizado) para acciones de descarte */
  dismissKey: string;
  /** Clave del texto normalizado para deduplicación */
  normalizedKey: string;
  /** Título sugerido con capitalización limpia */
  title: string;
  /** Fuente principal por prioridad de negocio */
  primarySource: TaskSuggestionSource;
  /** Todas las fuentes en las que aparece esta tarea */
  sources: TaskSuggestionSource[];
  /** Número de veces registrada en el cliente activo */
  companyUsageCount: number;
  /** Número de veces registrada en el historial global */
  globalUsageCount: number;
  /** Última fecha YYYY-MM-DD en la que se usó */
  lastUsedDate: string | null;
  /** Nombre del cliente donde nació si viene de otro cliente */
  originCompanyName?: string;
  /** Horas presupuestadas si coincide con una actividad de cuota */
  quotaHours?: number | null;
  /** Tipo de coincidencia contra la consulta escrita */
  matchKind: SuggestionMatchKind;
  /** Puntuación final calculada */
  score: number;
  /** true si procede únicamente del historial (permite descartar sugerencias viejas) */
  canDismiss: boolean;
}

export interface BuildTaskSuggestionsParams {
  selectedCompany?: Company | null;
  entries: TimeEntry[];
  taskFlowTitles: string[];
  query?: string;
  dismissedKeys?: Set<string>;
  todayStr?: string;
  maxQuickChips?: number;
  maxAutocomplete?: number;
}

export interface TaskSuggestionsResult {
  /** Chips de 1 clic para mostrar cuando el campo está vacío */
  quickChips: TaskSuggestion[];
  /** Lista filtrada y ordenada para el desplegable In-App */
  dropdownItems: TaskSuggestion[];
  /** Mejor sugerencia candidata para completar inline con Tab */
  topMatch: TaskSuggestion | null;
}

const IGNORED_NORM_TITLES = new Set(['', 'sin descripcion', 'sin descripción']);
const MAX_DISMISSED_KEYS = 250;

/**
 * Normaliza texto eliminando tildes, pasando a minúsculas y colapsando espacios.
 */
export function normalizeSuggestionText(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function stripAccentsLowerPreserveSpaces(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function cleanDisplayTitle(input: string): string {
  return (input || '').replace(/\s+/g, ' ').trim();
}

function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const [fy, fm, fd] = fromYmd.split('-').map(Number);
  const [ty, tm, td] = toYmd.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 999;
  const fMs = Date.UTC(fy, fm - 1, fd);
  const tMs = Date.UTC(ty, tm - 1, td);
  return Math.max(0, Math.round((tMs - fMs) / 86_400_000));
}

function computeRecencyBonus(dateYmd: string | null, todayStr: string, scale = 1): number {
  if (!dateYmd) return 0;
  const days = diffDaysYmd(dateYmd, todayStr);
  if (days <= 2) return Math.round(180 * scale);
  if (days <= 7) return Math.round(125 * scale);
  if (days <= 21) return Math.round(75 * scale);
  if (days <= 45) return Math.round(35 * scale);
  if (days <= 90) return Math.round(15 * scale);
  return 0;
}

/**
 * Calcula el sufijo fantasma para completar inline dentro del input (Tab / ArrowRight).
 */
export function getGhostCompletionSuffix(rawInput: string, candidateTitle: string): string {
  if (!rawInput || rawInput.startsWith(' ') || !candidateTitle) return '';
  if (candidateTitle.length <= rawInput.length) return '';

  const candidatePrefix = candidateTitle.slice(0, rawInput.length);
  if (
    stripAccentsLowerPreserveSpaces(candidatePrefix) !==
    stripAccentsLowerPreserveSpaces(rawInput)
  ) {
    return '';
  }

  return candidateTitle.slice(rawInput.length);
}

export function getDismissStorageKey(userId?: string): string {
  return userId
    ? `bug_dismissed_task_suggestions_${userId}`
    : 'bug_dismissed_task_suggestions_default';
}

export function loadDismissedTaskSuggestions(userId?: string): Set<string> {
  const arr = safeGetLocalStorage<string[]>(getDismissStorageKey(userId), []);
  return new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : []);
}

export function saveDismissedTaskSuggestions(keys: Set<string>, userId?: string): void {
  safeSetLocalStorage(getDismissStorageKey(userId), Array.from(keys), MAX_DISMISSED_KEYS);
}

/**
 * Lee las tareas pendientes de TaskFlow desde LocalStorage para el cliente dado.
 */
export function readOpenTaskFlowTitlesForCompany(
  company: Company | null | undefined,
  todayStr: string
): string[] {
  if (!company || typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem('bug_taskflow_items_v2');
    if (!raw) return [];
    const items: Array<{
      title?: string;
      companyId?: string;
      companyName?: string;
      status?: string;
      date?: string;
    }> = JSON.parse(raw);

    const companyNameNorm = normalizeSuggestionText(company.name);
    const titles = items
      .filter((it) => {
        if (it.status === 'done') return false;
        const idMatch = it.companyId && it.companyId === company.id;
        const nameMatch =
          it.companyName && normalizeSuggestionText(it.companyName) === companyNameNorm;
        if (!idMatch && !nameMatch) return false;
        return !it.date || it.date <= todayStr;
      })
      .map((it) => cleanDisplayTitle(it.title || ''))
      .filter(Boolean);

    return Array.from(new Set(titles));
  } catch {
    return [];
  }
}

interface CandidateDraft {
  normalizedKey: string;
  companyTitle: string;
  quotaTitle: string;
  taskflowTitle: string;
  globalTitle: string;
  sources: Set<TaskSuggestionSource>;
  companyUsageCount: number;
  globalUsageCount: number;
  lastCompanyDate: string;
  lastGlobalDate: string;
  originCompanyName?: string;
  quotaHours: number | null;
  temporalAffinityBonus: number;
}

function getOrCreateDraft(
  map: Map<string, CandidateDraft>,
  normKey: string
): CandidateDraft {
  let draft = map.get(normKey);
  if (!draft) {
    draft = {
      normalizedKey: normKey,
      companyTitle: '',
      quotaTitle: '',
      taskflowTitle: '',
      globalTitle: '',
      sources: new Set<TaskSuggestionSource>(),
      companyUsageCount: 0,
      globalUsageCount: 0,
      lastCompanyDate: '',
      lastGlobalDate: '',
      quotaHours: null,
      temporalAffinityBonus: 0,
    };
    map.set(normKey, draft);
  }
  return draft;
}

function resolveMatchKind(normTitle: string, normQuery: string): SuggestionMatchKind {
  if (!normQuery) return 'none';
  if (normTitle.startsWith(normQuery)) return 'prefix';
  const words = normTitle.split(/[\s\-_/:,.()]+/);
  if (words.some((w) => w.startsWith(normQuery))) return 'word_prefix';
  if (normTitle.includes(normQuery)) return 'substring';
  return 'none';
}

function matchTierBoost(kind: SuggestionMatchKind): number {
  switch (kind) {
    case 'prefix':
      return 10_000;
    case 'word_prefix':
      return 5_000;
    case 'substring':
      return 1_500;
    default:
      return 0;
  }
}

/**
 * Construye y puntúa sugerencias de tareas combinando historial del cliente activo,
 * actividades de cuota pactadas, tareas de TaskFlow e historial global del empleado.
 */
export function buildTaskSuggestions({
  selectedCompany,
  entries,
  taskFlowTitles,
  query = '',
  dismissedKeys,
  todayStr = new Date().toISOString().split('T')[0],
  maxQuickChips = 5,
  maxAutocomplete = 8,
}: BuildTaskSuggestionsParams): TaskSuggestionsResult {
  const companyId = selectedCompany?.id || '';
  const dismissed = dismissedKeys || new Set<string>();
  const drafts = new Map<string, CandidateDraft>();
  const nowRef = new Date();
  const nowDay = nowRef.getDay();
  const nowHour = nowRef.getHours() + nowRef.getMinutes() / 60;

  // 1. Historial real de registros horarios (empresa activa + resto de empresas + afinidad semanal/horaria)
  for (const entry of entries) {
    const clean = cleanDisplayTitle(entry.description || '');
    const norm = normalizeSuggestionText(clean);
    if (!norm || IGNORED_NORM_TITLES.has(norm)) continue;

    const draft = getOrCreateDraft(drafts, norm);
    const entryDate = entry.work_date || '';

    draft.globalUsageCount += 1;
    if (!draft.globalTitle || entryDate >= draft.lastGlobalDate) {
      draft.globalTitle = clean;
      draft.lastGlobalDate = entryDate;
      if (entry.company?.name && entry.company_id !== companyId) {
        draft.originCompanyName = entry.company.name;
      }
    }

    if (companyId && entry.company_id === companyId) {
      draft.sources.add('company_history');
      draft.companyUsageCount += 1;
      if (!draft.companyTitle || entryDate >= draft.lastCompanyDate) {
        draft.companyTitle = clean;
        draft.lastCompanyDate = entryDate;
      }

      // Bonus contextual semanal y horario para las tareas del cliente activo
      const [ey, em, ed] = entryDate.slice(0, 10).split('-').map(Number);
      if (ey && em && ed) {
        const dt = new Date(ey, em - 1, ed);
        const days = diffDaysYmd(entryDate, todayStr);
        const decay = Math.exp(-days / 35);
        if (dt.getDay() === nowDay && days >= 1) {
          draft.temporalAffinityBonus += Math.round(90 * decay);
        }
        const extracted = extractEntryHour(entry);
        if (extracted) {
          const dh = Math.min(Math.abs(nowHour - extracted.hour), 24 - Math.abs(nowHour - extracted.hour));
          if (dh <= 2.2) {
            draft.temporalAffinityBonus += Math.round(70 * extracted.reliability * decay);
          }
        }
      }
    } else {
      draft.sources.add('global_history');
    }
  }

  // 2. Actividades de cuota definidas por Coordinación en el cliente activo
  if (selectedCompany && Array.isArray(selectedCompany.quota_activities)) {
    for (const activity of selectedCompany.quota_activities) {
      const clean = cleanDisplayTitle(activity?.title || '');
      const norm = normalizeSuggestionText(clean);
      if (!norm || IGNORED_NORM_TITLES.has(norm)) continue;

      const draft = getOrCreateDraft(drafts, norm);
      draft.sources.add('quota_activity');
      if (!draft.quotaTitle) {
        draft.quotaTitle = clean;
      }
      if (typeof activity.hours === 'number' && activity.hours > 0) {
        draft.quotaHours = activity.hours;
      }
    }
  }

  // 3. Tareas pendientes en TaskFlow para el cliente activo
  for (const rawTitle of taskFlowTitles) {
    const clean = cleanDisplayTitle(rawTitle);
    const norm = normalizeSuggestionText(clean);
    if (!norm || IGNORED_NORM_TITLES.has(norm)) continue;

    const draft = getOrCreateDraft(drafts, norm);
    draft.sources.add('taskflow');
    if (!draft.taskflowTitle) {
      draft.taskflowTitle = clean;
    }
  }

  const allScored: TaskSuggestion[] = [];

  for (const draft of Array.from(drafts.values())) {
    const isCompanySpecific =
      draft.sources.has('company_history') ||
      draft.sources.has('quota_activity') ||
      draft.sources.has('taskflow');

    const hasManagedSource =
      draft.sources.has('quota_activity') || draft.sources.has('taskflow');

    const dismissKey = isCompanySpecific && companyId
      ? `${companyId}::${draft.normalizedKey}`
      : `global::${draft.normalizedKey}`;

    if (
      !hasManagedSource &&
      (dismissed.has(dismissKey) ||
        dismissed.has(`global::${draft.normalizedKey}`) ||
        (companyId && dismissed.has(`${companyId}::${draft.normalizedKey}`)))
    ) {
      continue;
    }

    const title =
      draft.quotaTitle ||
      draft.taskflowTitle ||
      draft.companyTitle ||
      draft.globalTitle;

    if (!title) continue;

    let primarySource: TaskSuggestionSource = 'global_history';
    if (draft.sources.has('company_history')) {
      primarySource = 'company_history';
    } else if (draft.sources.has('taskflow')) {
      primarySource = 'taskflow';
    } else if (draft.sources.has('quota_activity')) {
      primarySource = 'quota_activity';
    }

    let baseScore = 0;
    if (draft.sources.has('company_history')) {
      baseScore +=
        1_000 +
        Math.min(draft.companyUsageCount, 60) * 35 +
        computeRecencyBonus(draft.lastCompanyDate, todayStr, 1) +
        Math.min(draft.temporalAffinityBonus, 260);
    }
    if (draft.sources.has('taskflow')) {
      baseScore += 540;
    }
    if (draft.sources.has('quota_activity')) {
      baseScore += 480;
    }
    if (!isCompanySpecific) {
      baseScore +=
        120 +
        Math.min(draft.globalUsageCount, 60) * 14 +
        computeRecencyBonus(draft.lastGlobalDate, todayStr, 0.55);
    }

    const sourcesOrdered: TaskSuggestionSource[] = [];
    if (draft.sources.has('company_history')) sourcesOrdered.push('company_history');
    if (draft.sources.has('quota_activity')) sourcesOrdered.push('quota_activity');
    if (draft.sources.has('taskflow')) sourcesOrdered.push('taskflow');
    if (draft.sources.has('global_history') && !isCompanySpecific) {
      sourcesOrdered.push('global_history');
    }

    allScored.push({
      dismissKey,
      normalizedKey: draft.normalizedKey,
      title,
      primarySource,
      sources: sourcesOrdered,
      companyUsageCount: draft.companyUsageCount,
      globalUsageCount: draft.globalUsageCount,
      lastUsedDate: draft.lastCompanyDate || draft.lastGlobalDate || null,
      originCompanyName: !isCompanySpecific ? draft.originCompanyName : undefined,
      quotaHours: draft.quotaHours,
      matchKind: 'none',
      score: baseScore,
      canDismiss: !hasManagedSource,
    });
  }

  // Orden base descendente por relevancia en el cliente activo
  const byRelevance = [...allScored].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.title.localeCompare(b.title, 'es');
  });

  // Chips rápidos cuando el input está vacío:
  // Prioridad absoluta al cliente activo; si aún no tiene historial/cuota/TaskFlow, mostrar top 3 globales.
  const companyQuick = byRelevance.filter((s) => s.primarySource !== 'global_history');
  const quickChips =
    companyQuick.length > 0
      ? companyQuick.slice(0, maxQuickChips)
      : byRelevance.slice(0, Math.min(3, maxQuickChips));

  // Autocompletado mientras escribe (o si despliega manualmente con ArrowDown vacío)
  const rawTrimmed = query.trim();
  const normQuery = normalizeSuggestionText(query);

  if (!normQuery) {
    const emptyDropdown = byRelevance.slice(0, maxAutocomplete);
    return {
      quickChips,
      dropdownItems: emptyDropdown,
      topMatch: null,
    };
  }

  const matched: TaskSuggestion[] = [];
  for (const item of byRelevance) {
    const normTitle = item.normalizedKey;
    const kind = resolveMatchKind(normTitle, normQuery);
    if (kind === 'none') continue;

    // Si ya está escrito exactamente igual (incluyendo mayúsculas y tildes), no aportar ruido redundante
    if (item.title === rawTrimmed) continue;

    matched.push({
      ...item,
      matchKind: kind,
      score: matchTierBoost(kind) + item.score,
    });
  }

  matched.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.title.length !== b.title.length) return a.title.length - b.title.length;
    return a.title.localeCompare(b.title, 'es');
  });

  const dropdownItems = matched.slice(0, maxAutocomplete);
  const topCandidate = dropdownItems[0] || null;
  const topMatch =
    topCandidate && getGhostCompletionSuffix(query, topCandidate.title).length > 0
      ? topCandidate
      : null;

  return {
    quickChips,
    dropdownItems,
    topMatch,
  };
}
