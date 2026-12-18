import type { ClientType, EntryComputeType, UserRole } from '@/types/database';
import type { QuotaHealthStatus } from '@/lib/quota-math';
import type { HostingAlert } from '@/types/hosting';

export type ExecutiveViewTab = 'overview' | 'radar' | 'inactive' | 'quotas' | 'alerts';

export interface ExecutiveLiveWorker {
  userId: string;
  fullName: string;
  email: string;
  role: UserRole;
  department: string | null;
  avatarUrl: string | null;
  companyId: string | null;
  companyName: string;
  companyLogoUrl: string | null;
  companyClientType: ClientType | null;
  description: string;
  computeType: EntryComputeType;
  startedAt: string;
  updatedAt: string;
}

export interface ExecutiveIdleWorker {
  userId: string;
  fullName: string;
  department: string | null;
  avatarUrl: string | null;
  todayMinutes: number;
  lastCompanyName: string | null;
}

export interface ExecutiveWatchlistEntry {
  companyId: string;
  companyName?: string;
  flaggedBy: string | null;
  flaggedByName: string;
  priority: 'normal' | 'alta';
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutiveInactiveCompany {
  companyId: string;
  name: string;
  logoUrl: string | null;
  clientType: ClientType;
  monthlyHoursQuota: number | null;
  accountManager: string | null;
  lastActivityDate: string | null; // YYYY-MM-DD o null si nunca
  daysSinceLastActivity: number | null; // null si nunca ha tenido registros
  lastDescription: string | null;
  lastWorkerName: string | null;
  currentMonthMinutes: number;
  isWatchlisted: boolean;
  watchlistNote: string | null;
  watchlistPriority: 'normal' | 'alta' | null;
}

export interface ExecutiveQuotaItem {
  companyId: string;
  name: string;
  logoUrl: string | null;
  accountManager: string | null;
  targetMin: number;
  cuotaMin: number;
  puntualMin: number;
  totalMin: number;
  deltaMin: number;
  percent: number;
  onPace: boolean;
  status: QuotaHealthStatus;
  statusLabel: string;
  deltaLabel: string;
  isWatchlisted: boolean;
  watchlistNote: string | null;
}

export type ExecutiveChartGranularity = 'day' | 'week' | 'month';

export interface ExecutiveWeeklyPoint {
  weekNumber: number; // 1..6
  weekLabel: string; // 'Sem 1', ...
  rangeLabel: string; // '1–6 dic', '7–13 dic', ...
  isCurrentWeek: boolean;
  isFuture: boolean;
  cuotaMinutes: number;
  puntualMinutes: number;
  currentMinutes: number;
  previousMinutes: number;
}

export interface ExecutiveMonthlyPoint {
  monthKey: string; // 'YYYY-MM'
  monthNumber: number; // 1..12
  shortLabel: string; // 'Ene', 'Feb', ...
  isSelected: boolean;
  isCurrentMonth: boolean;
  isFuture: boolean;
  cuotaMinutes: number;
  puntualMinutes: number;
  totalMinutes: number;
}

export interface ExecutiveDailyPoint {
  day: number; // 1..28/29/30/31
  dateIso: string; // YYYY-MM-DD
  weekdayLabel: string; // 'L' | 'M' | 'X' | 'J' | 'V' | 'S' | 'D'
  isWeekend: boolean;
  isToday: boolean;
  isFuture: boolean;
  cuotaMinutes: number;
  puntualMinutes: number;
  totalMinutes: number;
  previousMinutes: number;
}

export interface ExecutiveExtraClient {
  companyId: string;
  name: string;
  logoUrl: string | null;
  clientType: ClientType;
  extraMinutes: number;
  cuotaMinutes: number;
  totalMinutes: number;
}

export type ExecutiveTopClient = ExecutiveExtraClient;

export interface ExecutiveTrendSummary {
  monthKey: string; // YYYY-MM
  prevMonthKey: string;
  expectedPacePercent: number;
  currentTotalMinutes: number;
  prevTotalMinutes: number;
  deltaPercent: number | null;
  currentCuotaMinutes: number;
  prevCuotaMinutes: number;
  currentPuntualMinutes: number;
  prevPuntualMinutes: number;
  activeCompaniesInMonth: number;
  activeWorkersInMonth: number;
  dailySeries: ExecutiveDailyPoint[];
  weeklySeries: ExecutiveWeeklyPoint[];
  monthlySeries: ExecutiveMonthlyPoint[];
  topClients: ExecutiveTopClient[];
  topExtraClients: ExecutiveExtraClient[];
}

export interface ExecutiveHostingAlertItem {
  id: string;
  name: string;
  serviceType: string;
  clientName: string | null;
  companyId: string | null;
  provider: string;
  expirationDate: string;
  daysRemaining: number;
  urgency: HostingAlert['urgency'];
  autoRenew: boolean;
}

export interface ExecutiveStorageQueueItem {
  id: string;
  companyId: string;
  companyName: string;
  fileName: string;
  uploadedByName: string;
  createdAt: string;
  hoursWaiting: number;
}

export interface ExecutiveStorageUnseenItem {
  id: string;
  companyId: string;
  companyName: string;
  fileName: string;
  publishedByName: string;
  publishedAt: string;
  daysPendingDownload: number;
}

export interface ExecutiveOverdueTaskItem {
  id: string;
  title: string;
  companyId: string | null;
  companyName: string;
  date: string;
  daysOverdue: number;
  priority: string;
  status: string;
  assignees: string[];
}

export interface ExecutiveEcosystemAlerts {
  totalAlerts: number;
  hostingExpiring: ExecutiveHostingAlertItem[];
  storageQueuePending: ExecutiveStorageQueueItem[];
  storageUndownloaded: ExecutiveStorageUnseenItem[];
  overdueTasks: ExecutiveOverdueTaskItem[];
}

export interface ExecutiveAlertRecord {
  id: string;
  senderName: string;
  senderRole: string;
  companyId: string | null;
  companyName: string | null;
  title: string;
  message: string;
  urgency: 'normal' | 'alta';
  recipientsCount: number;
  createdAt: string;
}

export interface ExecutiveOverviewResponse {
  ok: true;
  generatedAt: string;
  monthKey: string;
  inactiveThresholdDays: number;
  tablesStatus: {
    activeTimers: boolean;
    watchlist: boolean;
    alerts: boolean;
  };
  kpis: {
    liveWorkersCount: number;
    totalTeamCount: number;
    inactiveCompaniesCount: number;
    inactiveCuotaCount: number;
    quotaOverCount: number;
    quotaLimitCount: number;
    quotaAlertCount: number;
    quotaExactCount: number;
    quotaHealthyCount: number;
    ecosystemAlertsCount: number;
    watchlistCount: number;
  };
  liveRadar: ExecutiveLiveWorker[];
  idleTeam: ExecutiveIdleWorker[];
  inactiveCompanies: ExecutiveInactiveCompany[];
  allActiveCompanies: Array<{ id: string; name: string; clientType: ClientType; logoUrl: string | null }>;
  quotaTrafficLight: {
    isEndOrClosedMonth: boolean;
    expectedPacePercent: number;
    overCount: number;
    limitCount: number;
    alertCount: number;
    exactCount: number;
    onPaceCount: number;
    inProgressCount: number;
    perfectCount: number;
    items: ExecutiveQuotaItem[];
  };
  trends: ExecutiveTrendSummary;
  ecosystem: ExecutiveEcosystemAlerts;
  watchlist: ExecutiveWatchlistEntry[];
  recentAlerts: ExecutiveAlertRecord[];
}
