import { Company, TimeEntry } from '@/types/database';
import { safeGetLocalStorage, safeSetLocalStorage } from '@/lib/utils';

export type PredictionSignalKind =
  | 'synergy'
  | 'weekly'
  | 'hourly'
  | 'recent'
  | 'transition'
  | 'taskflow'
  | 'habit';

export interface CompanyUsageSignal {
  companyId: string;
  ts: number;
  dayOfWeek: number;
  hour: number;
}

export interface CompanyPredictionBreakdown {
  weeklyPercent: number;
  hourlyPercent: number;
  recentPercent: number;
  contextPercent: number;
}

export interface SmartCompanyPrediction {
  company: Company;
  score: number;
  confidencePercent: number;
  primarySignal: PredictionSignalKind;
  primaryReason: string;
  shortTag: string;
  detailTooltip: string;
  breakdown: CompanyPredictionBreakdown;
  predictedTaskTitle?: string;
}

export interface SmartPredictionResult {
  predictions: SmartCompanyPrediction[];
  topPrediction: SmartCompanyPrediction | null;
  hasEnoughData: boolean;
  analyzedEntriesCount: number;
  contextLabel: string;
}

export interface ManualCompanyPick {
  companyId: string;
  workDate: string;
  ts: number;
}

const WEEKDAY_PLURAL_ES = [
  'los domingos',
  'los lunes',
  'los martes',
  'los miércoles',
  'los jueves',
  'los viernes',
  'los sábados',
];

const WEEKDAY_SHORT_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

const MAX_USAGE_SIGNALS = 80;
const IGNORED_TASK_DESCRIPTIONS = new Set(['', 'sin descripcion', 'sin descripción']);

function normalizeText(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function getLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseYmdToLocalDate(ymd?: string | null): Date | null {
  if (!ymd || typeof ymd !== 'string') return null;
  const parts = ymd.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

function diffDaysLocal(entryDate: Date, todayDate: Date): number {
  const eUtc = Date.UTC(entryDate.getFullYear(), entryDate.getMonth(), entryDate.getDate());
  const tUtc = Date.UTC(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate());
  return Math.max(0, Math.round((tUtc - eUtc) / 86_400_000));
}

/**
 * Extrae la hora local (0..24) de un TimeEntry priorizando `start_time`
 * y usando `created_at` solo si el registro se guardó el mismo día (`work_date`).
 */
export function extractEntryHour(entry: TimeEntry): { hour: number; reliability: number } | null {
  const rawStart = entry.start_time?.trim();
  if (rawStart) {
    const hhmmMatch = rawStart.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (hhmmMatch) {
      const h = parseInt(hhmmMatch[1], 10);
      const m = parseInt(hhmmMatch[2], 10);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        return { hour: h + m / 60, reliability: 1.0 };
      }
    }

    const parsedStart = new Date(rawStart);
    if (!Number.isNaN(parsedStart.getTime())) {
      return {
        hour: parsedStart.getHours() + parsedStart.getMinutes() / 60,
        reliability: 1.0,
      };
    }
  }

  if (entry.created_at) {
    const parsedCreated = new Date(entry.created_at);
    if (!Number.isNaN(parsedCreated.getTime())) {
      const createdYmd = getLocalYmd(parsedCreated);
      if (!entry.work_date || createdYmd === entry.work_date.slice(0, 10)) {
        // Ajustar ligeramente hacia la hora de inicio aproximada si conocemos duración
        const durationHours = Math.min(4, Math.max(0, (entry.duration_minutes || 0) / 60));
        const approxStartHour = Math.max(
          0,
          parsedCreated.getHours() + parsedCreated.getMinutes() / 60 - durationHours * 0.5
        );
        return { hour: approxStartHour, reliability: 0.72 };
      }
    }
  }

  return null;
}

function circularHourDiff(h1: number, h2: number): number {
  const raw = Math.abs(h1 - h2);
  return Math.min(raw, 24 - raw);
}

function formatHourBand(hour: number): string {
  const start = Math.max(0, Math.floor(hour) - 1);
  const end = Math.min(23, Math.floor(hour) + 2);
  return `${String(start).padStart(2, '0')}:00-${String(end).padStart(2, '0')}:00`;
}

function getDayPeriodLabel(hour: number): string {
  if (hour < 10.5) return 'primera hora';
  if (hour < 13.5) return 'media mañana';
  if (hour < 15.5) return 'mediodía';
  if (hour < 19) return 'la tarde';
  return 'última hora';
}

function readTodayTaskFlowCompanyIds(
  companies: Company[],
  todayStr: string,
  userName?: string | null
): Map<string, { count: number; topTitle?: string }> {
  const result = new Map<string, { count: number; topTitle?: string }>();
  if (typeof window === 'undefined' || companies.length === 0) return result;

  try {
    const raw = localStorage.getItem('bug_taskflow_items_v2');
    if (!raw) return result;
    const items = JSON.parse(raw) as Array<{
      title?: string;
      companyId?: string;
      companyName?: string;
      status?: string;
      date?: string;
      assignees?: string[];
      createdBy?: string;
    }>;

    if (!Array.isArray(items)) return result;

    const byName = new Map<string, string>();
    for (const c of companies) {
      if (c.is_active) byName.set(normalizeText(c.name), c.id);
    }

    const normUser = userName ? normalizeText(userName) : '';

    for (const item of items) {
      if (!item || item.status === 'done') continue;
      if (!item.date || item.date !== todayStr) continue;

      let matchedId = item.companyId && companies.some((c) => c.id === item.companyId && c.is_active)
        ? item.companyId
        : undefined;
      if (!matchedId && item.companyName) {
        matchedId = byName.get(normalizeText(item.companyName));
      }
      if (!matchedId) continue;

      const isForUser =
        !normUser ||
        (item.createdBy && normalizeText(item.createdBy) === normUser) ||
        (Array.isArray(item.assignees) &&
          item.assignees.some((a) => normalizeText(a) === normUser));

      const weight = isForUser ? 2 : 1;
      const prev = result.get(matchedId) || { count: 0 };
      result.set(matchedId, {
        count: prev.count + weight,
        topTitle: prev.topTitle || (item.title ? item.title.trim() : undefined),
      });
    }
  } catch {
    // Ignorar caché corrupta de TaskFlow
  }

  return result;
}

// ============================================================================
// PERSISTENCIA POR PERFIL (MODO INTELIGENTE, SELECCIÓN MANUAL Y SEÑALES DE USO)
// ============================================================================

export function getSmartModeStorageKey(userId?: string): string {
  return userId ? `bug_clockify_smart_mode_${userId}` : 'bug_clockify_smart_mode_default';
}

export function loadSmartModePreference(userId?: string): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(getSmartModeStorageKey(userId));
    if (raw === 'false') return false;
    return true; // Activado por defecto para afinar la experiencia desde el primer uso
  } catch {
    return true;
  }
}

export function saveSmartModePreference(enabled: boolean, userId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getSmartModeStorageKey(userId), enabled ? 'true' : 'false');
  } catch {}
}

export function getManualPickStorageKey(userId?: string): string {
  return userId ? `bug_clockify_manual_pick_${userId}` : 'bug_clockify_manual_pick_default';
}

export function loadManualCompanyPick(userId?: string): ManualCompanyPick | null {
  return safeGetLocalStorage<ManualCompanyPick | null>(getManualPickStorageKey(userId), null);
}

export function saveManualCompanyPick(companyId: string, userId?: string, now = new Date()): void {
  if (typeof window === 'undefined') return;
  try {
    if (!companyId) {
      localStorage.removeItem(getManualPickStorageKey(userId));
      return;
    }
    const payload: ManualCompanyPick = {
      companyId,
      workDate: getLocalYmd(now),
      ts: now.getTime(),
    };
    safeSetLocalStorage(getManualPickStorageKey(userId), payload);
    if (userId) {
      localStorage.setItem('bug_clockify_active_company_owner', userId);
    }
  } catch {}
}

export function clearManualCompanyPick(userId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(getManualPickStorageKey(userId));
  } catch {}
}

export function getUsageSignalsStorageKey(userId?: string): string {
  return userId ? `bug_clockify_usage_signals_${userId}` : 'bug_clockify_usage_signals_default';
}

export function loadCompanyUsageSignals(userId?: string): CompanyUsageSignal[] {
  const arr = safeGetLocalStorage<CompanyUsageSignal[]>(getUsageSignalsStorageKey(userId), []);
  return Array.isArray(arr) ? arr.filter((s) => s && typeof s.companyId === 'string') : [];
}

export function recordCompanyUsageSignal(
  companyId: string,
  userId?: string,
  now = new Date()
): CompanyUsageSignal[] {
  if (!companyId || typeof window === 'undefined') return [];
  const existing = loadCompanyUsageSignals(userId);
  const ts = now.getTime();
  // Evitar ruido duplicado si el usuario clica la misma empresa en menos de 10 minutos
  const last = existing[0];
  if (last && last.companyId === companyId && ts - last.ts < 10 * 60 * 1000) {
    return existing;
  }

  const nextSignal: CompanyUsageSignal = {
    companyId,
    ts,
    dayOfWeek: now.getDay(),
    hour: parseFloat((now.getHours() + now.getMinutes() / 60).toFixed(2)),
  };

  const next = [nextSignal, ...existing].slice(0, MAX_USAGE_SIGNALS);
  safeSetLocalStorage(getUsageSignalsStorageKey(userId), next, MAX_USAGE_SIGNALS);
  return next;
}

// ============================================================================
// MOTOR DE PREDICCIÓN MULTI-SEÑAL POR PERFIL
// ============================================================================

interface CompanyAccumulator {
  company: Company;
  weeklyScore: number;
  hourlyScore: number;
  synergyScore: number;
  recentScore: number;
  transitionScore: number;
  taskflowScore: number;
  habitScore: number;
  sameWeekdayDates: Set<string>;
  sameHourHits: number;
  distinctActiveDates: Set<string>;
  totalMinutes45d: number;
  lastEntryDaysAgo: number | null;
  transitionFromCompanyName?: string;
  taskScores: Map<string, { title: string; score: number }>;
}

export interface PredictSmartCompaniesParams {
  companies: Company[];
  entries: TimeEntry[];
  usageSignals?: CompanyUsageSignal[];
  now?: Date;
  userName?: string | null;
  maxResults?: number;
}

/**
 * Motor predictivo local por perfil:
 * Combina tendencia semanal (mismo día de la semana), tendencia horaria (franja actual),
 * sinergia día+hora, últimos usos/recencia, transiciones secuenciales en el mismo día,
 * frecuencia habitual y agenda de hoy en TaskFlow.
 */
export function predictSmartCompanies({
  companies,
  entries,
  usageSignals = [],
  now = new Date(),
  userName,
  maxResults = 6,
}: PredictSmartCompaniesParams): SmartPredictionResult {
  const activeCompanies = companies.filter((c) => c.is_active);
  const nowDay = now.getDay();
  const nowHour = now.getHours() + now.getMinutes() / 60;
  const todayStr = getLocalYmd(now);
  const hourBand = formatHourBand(nowHour);
  const contextLabel = `${WEEKDAY_SHORT_ES[nowDay]} · ${hourBand}`;

  if (activeCompanies.length === 0) {
    return {
      predictions: [],
      topPrediction: null,
      hasEnoughData: false,
      analyzedEntriesCount: 0,
      contextLabel,
    };
  }

  const accMap = new Map<string, CompanyAccumulator>();
  for (const company of activeCompanies) {
    accMap.set(company.id, {
      company,
      weeklyScore: 0,
      hourlyScore: 0,
      synergyScore: 0,
      recentScore: 0,
      transitionScore: 0,
      taskflowScore: 0,
      habitScore: 0,
      sameWeekdayDates: new Set<string>(),
      sameHourHits: 0,
      distinctActiveDates: new Set<string>(),
      totalMinutes45d: 0,
      lastEntryDaysAgo: null,
      taskScores: new Map(),
    });
  }

  const validEntries = entries.filter((e) => e && e.company_id && accMap.has(e.company_id));

  // Ordenar registros cronológicamente para detectar transiciones (Cliente A -> Cliente B en el mismo día)
  const sortedChrono = [...validEntries].sort((a, b) => {
    const aKey = `${a.work_date || ''}T${a.start_time || a.created_at || ''}`;
    const bKey = `${b.work_date || ''}T${b.start_time || b.created_at || ''}`;
    return aKey.localeCompare(bKey);
  });

  // Identificar el registro más reciente de hoy para transiciones Markov de 1 paso
  const todayEntries = sortedChrono.filter((e) => (e.work_date || '').slice(0, 10) === todayStr);
  const latestTodayEntry = todayEntries.length > 0 ? todayEntries[todayEntries.length - 1] : null;
  const latestOverallEntry = sortedChrono.length > 0 ? sortedChrono[sortedChrono.length - 1] : null;

  const transitionCounts = new Map<string, number>();
  if (latestTodayEntry) {
    for (let i = 0; i < sortedChrono.length - 1; i++) {
      const curr = sortedChrono[i];
      const next = sortedChrono[i + 1];
      if (
        curr.work_date === next.work_date &&
        curr.company_id === latestTodayEntry.company_id &&
        next.company_id !== curr.company_id
      ) {
        transitionCounts.set(next.company_id, (transitionCounts.get(next.company_id) || 0) + 1);
      }
    }
  }

  // 1. Procesar historial real de TimeEntry del usuario
  const todayHitsPerCompany = new Map<string, number>();

  for (const entry of validEntries) {
    const acc = accMap.get(entry.company_id);
    if (!acc) continue;

    const entryDate = parseYmdToLocalDate(entry.work_date);
    if (!entryDate) continue;

    const entryYmd = entry.work_date.slice(0, 10);
    const daysAgo = diffDaysLocal(entryDate, now);
    const entryDay = entryDate.getDay();
    const durationFactor = 0.75 + 0.25 * Math.min((entry.duration_minutes || 30) / 60, 2);

    if (acc.lastEntryDaysAgo === null || daysAgo < acc.lastEntryDaysAgo) {
      acc.lastEntryDaysAgo = daysAgo;
    }

    if (daysAgo <= 45) {
      acc.distinctActiveDates.add(entryYmd);
      acc.totalMinutes45d += Math.max(0, entry.duration_minutes || 0);
    }

    // A) Tendencia semanal (mismo día de la semana)
    const isSameWeekday = entryDay === nowDay;
    if (isSameWeekday && daysAgo >= 1) {
      const weeklyDecay = Math.exp(-daysAgo / 35);
      acc.weeklyScore += 28 * weeklyDecay * durationFactor;
      acc.sameWeekdayDates.add(entryYmd);
    }

    // B) Tendencia horaria (similitud gaussiana contra la hora actual)
    const extractedHour = extractEntryHour(entry);
    let hourSim = 0;
    if (extractedHour) {
      const dh = circularHourDiff(nowHour, extractedHour.hour);
      hourSim = Math.exp(-0.5 * Math.pow(dh / 1.85, 2));
      const hourlyDecay = Math.exp(-daysAgo / 30);
      acc.hourlyScore += 25 * hourSim * extractedHour.reliability * hourlyDecay;
      if (dh <= 2.2) {
        acc.sameHourHits += 1;
      }

      // C) Sinergia día de semana + franja horaria
      if (isSameWeekday && daysAgo >= 1 && dh <= 2.2) {
        acc.synergyScore += 20 * hourSim * extractedHour.reliability * Math.exp(-daysAgo / 35);
      }
    }

    // D) Recencia / últimos usos (con tope suave para múltiples entradas el mismo día)
    if (daysAgo === 0) {
      const hits = (todayHitsPerCompany.get(entry.company_id) || 0) + 1;
      todayHitsPerCompany.set(entry.company_id, hits);
      if (hits === 1) acc.recentScore += 32;
      else if (hits <= 3) acc.recentScore += 8;
    } else if (daysAgo === 1) {
      acc.recentScore += 22;
    } else if (daysAgo <= 3) {
      acc.recentScore += 14;
    } else if (daysAgo <= 7) {
      acc.recentScore += 8;
    } else if (daysAgo <= 14) {
      acc.recentScore += 4;
    } else if (daysAgo <= 30) {
      acc.recentScore += 1.5;
    }

    // E) Predecir también la tarea más probable para este cliente en este día/hora
    const cleanDesc = (entry.description || '').replace(/\s+/g, ' ').trim();
    const normDesc = normalizeText(cleanDesc);
    if (normDesc && !IGNORED_TASK_DESCRIPTIONS.has(normDesc)) {
      const taskWeight =
        (isSameWeekday ? 2.4 : 1) *
        (1 + hourSim * 1.4) *
        Math.exp(-daysAgo / 28);
      const prevTask = acc.taskScores.get(normDesc);
      acc.taskScores.set(normDesc, {
        title: cleanDesc,
        score: (prevTask?.score || 0) + taskWeight,
      });
    }
  }

  // Continuidad inmediata del último registro
  if (latestTodayEntry) {
    const latestAcc = accMap.get(latestTodayEntry.company_id);
    if (latestAcc) {
      latestAcc.recentScore += 14;
    }
    const latestCompName = accMap.get(latestTodayEntry.company_id)?.company.name;
    for (const [nextCompId, count] of Array.from(transitionCounts.entries())) {
      const targetAcc = accMap.get(nextCompId);
      if (targetAcc && count >= 1) {
        targetAcc.transitionScore += Math.min(count, 4) * 14;
        targetAcc.transitionFromCompanyName = latestCompName;
      }
    }
  } else if (latestOverallEntry) {
    const latestDate = parseYmdToLocalDate(latestOverallEntry.work_date);
    const daysSinceLatest = latestDate ? diffDaysLocal(latestDate, now) : 99;
    if (daysSinceLatest <= 4) {
      const latestAcc = accMap.get(latestOverallEntry.company_id);
      if (latestAcc) {
        latestAcc.recentScore += 14;
      }
    }
  }

  // 2. Incorporar señales ligeras de uso / selección reciente del perfil
  const nowMs = now.getTime();
  for (const signal of usageSignals) {
    const acc = accMap.get(signal.companyId);
    if (!acc) continue;
    const hoursAgo = Math.max(0, (nowMs - signal.ts) / 3_600_000);
    const daysAgo = hoursAgo / 24;

    if (daysAgo <= 14) {
      acc.recentScore += 10 * Math.exp(-hoursAgo / 60);
    }
    if (signal.dayOfWeek === nowDay && daysAgo >= 0.8 && daysAgo <= 35) {
      acc.weeklyScore += 8 * Math.exp(-daysAgo / 28);
    }
    const dh = circularHourDiff(nowHour, signal.hour);
    const hourSim = Math.exp(-0.5 * Math.pow(dh / 2.0, 2));
    if (daysAgo <= 28) {
      acc.hourlyScore += 6 * hourSim * Math.exp(-daysAgo / 21);
    }
  }

  // 3. Incorporar agenda de hoy en TaskFlow
  const taskflowToday = readTodayTaskFlowCompanyIds(activeCompanies, todayStr, userName);
  for (const [compId, info] of Array.from(taskflowToday.entries())) {
    const acc = accMap.get(compId);
    if (!acc) continue;
    acc.taskflowScore += 24 + Math.min(info.count, 3) * 6;
    if (info.topTitle) {
      const norm = normalizeText(info.topTitle);
      const prev = acc.taskScores.get(norm);
      acc.taskScores.set(norm, {
        title: info.topTitle,
        score: (prev?.score || 0) + 6,
      });
    }
  }

  // 4. Consolidar puntuaciones y consistencia por empresa
  const scoredList: Array<{
    acc: CompanyAccumulator;
    totalScore: number;
    weeklyTotal: number;
    hourlyTotal: number;
    recentTotal: number;
    contextTotal: number;
  }> = [];

  for (const acc of Array.from(accMap.values())) {
    // Bonus de consistencia semanal (repetido en múltiples semanas distintas en este día)
    if (acc.sameWeekdayDates.size >= 2) {
      acc.weeklyScore += Math.min(acc.sameWeekdayDates.size, 6) * 14;
    }

    // Frecuencia habitual de los últimos 45 días (escala logarítmica para no sesgar por 1 día largo)
    if (acc.distinctActiveDates.size > 0) {
      acc.habitScore =
        Math.min(acc.distinctActiveDates.size, 25) * 2.2 +
        Math.log1p(acc.totalMinutes45d / 60) * 4.5;
    }

    // Tope de recencia para que un cliente puntual usado 10 veces hoy no aplaste hábitos semanales reales
    const cappedRecent = Math.min(acc.recentScore, 75);
    const weeklyTotal = acc.weeklyScore + acc.synergyScore * 0.55;
    const hourlyTotal = acc.hourlyScore + acc.synergyScore * 0.45;
    const recentTotal = cappedRecent + acc.habitScore * 0.65;
    const contextTotal = acc.transitionScore + acc.taskflowScore + acc.habitScore * 0.35;

    const totalScore = weeklyTotal + hourlyTotal + recentTotal + contextTotal;
    if (totalScore > 0.5) {
      scoredList.push({
        acc,
        totalScore,
        weeklyTotal,
        hourlyTotal,
        recentTotal,
        contextTotal,
      });
    }
  }

  scoredList.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (a.acc.company.client_type !== b.acc.company.client_type) {
      return a.acc.company.client_type === 'cuota' ? -1 : 1;
    }
    return a.acc.company.name.localeCompare(b.acc.company.name, 'es');
  });

  const hasEnoughData = scoredList.length > 0;
  if (!hasEnoughData) {
    return {
      predictions: [],
      topPrediction: null,
      hasEnoughData: false,
      analyzedEntriesCount: validEntries.length,
      contextLabel,
    };
  }

  // Normalizar probabilidades con softmax calibrado y factor de madurez según muestra real
  const topCandidates = scoredList.slice(0, maxResults);
  const maxScore = topCandidates[0].totalScore;
  const temperature = Math.max(18, maxScore * 0.36);
  const expValues = topCandidates.map((item) => Math.exp((item.totalScore - maxScore) / temperature));
  const sumExp = expValues.reduce((s, v) => s + v, 0) || 1;
  // Con pocos registros (ej. 1-3), moderar ligeramente el % para que sea realista
  const sampleEvidence = validEntries.length + usageSignals.length * 0.5 + taskflowToday.size * 1.5;
  const maturityFactor = Math.min(1, 0.58 + 0.42 * (1 - Math.exp(-sampleEvidence / 6)));

  const predictions: SmartCompanyPrediction[] = topCandidates.map((item, idx) => {
    const { acc, totalScore, weeklyTotal, hourlyTotal, recentTotal, contextTotal } = item;
    const rawShare = expValues[idx] / sumExp;
    const confidencePercent = Math.max(
      12,
      Math.min(95, Math.round(rawShare * 100 * maturityFactor + (idx === 0 ? 12 : 4)))
    );

    const safeTotal = totalScore || 1;
    const weeklyPercent = Math.round((weeklyTotal / safeTotal) * 100);
    const hourlyPercent = Math.round((hourlyTotal / safeTotal) * 100);
    const contextPercent = Math.round((contextTotal / safeTotal) * 100);
    const recentPercent = Math.max(0, 100 - weeklyPercent - hourlyPercent - contextPercent);

    // Determinar razón principal clara para el usuario
    let primarySignal: PredictionSignalKind = 'recent';
    let primaryReason = 'Uso reciente en tu perfil';
    let shortTag = 'Reciente';

    if (acc.synergyScore >= 14 && weeklyTotal >= 20 && hourlyTotal >= 16) {
      primarySignal = 'synergy';
      primaryReason = `Habitual ${WEEKDAY_PLURAL_ES[nowDay]} a ${getDayPeriodLabel(nowHour)}`;
      shortTag = `${WEEKDAY_SHORT_ES[nowDay]} · ${String(Math.floor(nowHour)).padStart(2, '0')}h`;
    } else if (acc.taskflowScore >= 24 && acc.taskflowScore >= weeklyTotal && acc.taskflowScore >= recentTotal * 0.75) {
      primarySignal = 'taskflow';
      primaryReason = 'Tienes tarea programada hoy en TaskFlow';
      shortTag = 'Agenda hoy';
    } else if (acc.transitionScore >= 20 && acc.transitionScore >= weeklyTotal) {
      primarySignal = 'transition';
      primaryReason = acc.transitionFromCompanyName
        ? `Sueles trabajarlo tras ${acc.transitionFromCompanyName}`
        : 'Siguiente cliente habitual en tu jornada';
      shortTag = 'Secuencia';
    } else if (weeklyTotal >= hourlyTotal && weeklyTotal >= recentTotal && acc.weeklyScore >= 14) {
      primarySignal = 'weekly';
      primaryReason = `Tendencia semanal (${WEEKDAY_PLURAL_ES[nowDay]})`;
      shortTag = WEEKDAY_SHORT_ES[nowDay];
    } else if (hourlyTotal >= recentTotal && acc.hourlyScore >= 14) {
      primarySignal = 'hourly';
      primaryReason = `Habitual en esta franja (${hourBand})`;
      shortTag = `${String(Math.floor(nowHour)).padStart(2, '0')}h`;
    } else if (acc.lastEntryDaysAgo !== null && acc.lastEntryDaysAgo <= 1) {
      primarySignal = 'recent';
      primaryReason = acc.lastEntryDaysAgo === 0 ? 'Activo hoy en tu jornada' : 'Trabajado ayer';
      shortTag = acc.lastEntryDaysAgo === 0 ? 'Hoy' : 'Ayer';
    } else if (acc.habitScore >= 12) {
      primarySignal = 'habit';
      primaryReason = 'Uno de tus clientes más frecuentes';
      shortTag = 'Frecuente';
    }

    // Mejor tarea probable en este cliente
    let predictedTaskTitle: string | undefined;
    let bestTaskScore = 0;
    for (const taskInfo of Array.from(acc.taskScores.values())) {
      if (taskInfo.score > bestTaskScore) {
        bestTaskScore = taskInfo.score;
        predictedTaskTitle = taskInfo.title;
      }
    }

    const detailParts = [
      `${acc.company.name} (${confidencePercent}%)`,
      primaryReason,
      `Semanal ${WEEKDAY_SHORT_ES[nowDay]}: ${weeklyPercent}%`,
      `Franja ${hourBand}: ${hourlyPercent}%`,
      `Últimos usos: ${recentPercent}%`,
    ];
    if (predictedTaskTitle) {
      detailParts.push(`Tarea probable: ${predictedTaskTitle}`);
    }

    return {
      company: acc.company,
      score: parseFloat(totalScore.toFixed(2)),
      confidencePercent,
      primarySignal,
      primaryReason,
      shortTag,
      detailTooltip: detailParts.join(' · '),
      breakdown: {
        weeklyPercent,
        hourlyPercent,
        recentPercent,
        contextPercent,
      },
      predictedTaskTitle,
    };
  });

  return {
    predictions,
    topPrediction: predictions[0] || null,
    hasEnoughData: true,
    analyzedEntriesCount: validEntries.length,
    contextLabel,
  };
}
