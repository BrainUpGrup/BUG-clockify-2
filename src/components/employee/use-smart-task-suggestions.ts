'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { Company, TimeEntry } from '@/types/database';
import { useAuth } from '@/context/auth-context';
import {
  buildTaskSuggestions,
  loadDismissedTaskSuggestions,
  saveDismissedTaskSuggestions,
  readOpenTaskFlowTitlesForCompany,
  TaskSuggestionsResult,
} from '@/lib/task-suggestions';

const DISMISSED_UPDATED_EVENT = 'bug-dismissed-task-suggestions-updated';

interface UseSmartTaskSuggestionsParams {
  selectedCompany?: Company | null;
  entries: TimeEntry[];
  query: string;
  todayStr?: string;
  maxQuickChips?: number;
  maxAutocomplete?: number;
}

/**
 * Hook compartido que combina historial horario, actividades de cuota y tareas TaskFlow
 * para generar sugerencias y autocompletado inteligente en el cliente activo.
 */
export function useSmartTaskSuggestions({
  selectedCompany,
  entries,
  query,
  todayStr,
  maxQuickChips = 5,
  maxAutocomplete = 8,
}: UseSmartTaskSuggestionsParams): TaskSuggestionsResult & {
  dismissSuggestion: (dismissKey: string) => void;
} {
  const { user } = useAuth();
  const effectiveToday = todayStr || new Date().toISOString().split('T')[0];

  const [taskFlowTitles, setTaskFlowTitles] = useState<string[]>([]);
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const syncDismissed = () => {
      setDismissedKeys(loadDismissedTaskSuggestions(user?.id));
    };
    syncDismissed();
    window.addEventListener(DISMISSED_UPDATED_EVENT, syncDismissed);
    return () => window.removeEventListener(DISMISSED_UPDATED_EVENT, syncDismissed);
  }, [user?.id]);

  useEffect(() => {
    const refreshTaskFlow = () => {
      setTaskFlowTitles(readOpenTaskFlowTitlesForCompany(selectedCompany, effectiveToday));
    };
    refreshTaskFlow();

    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key === 'bug_taskflow_items_v2') refreshTaskFlow();
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('bug-taskflow-updated', refreshTaskFlow);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('bug-taskflow-updated', refreshTaskFlow);
    };
  }, [selectedCompany, effectiveToday]);

  const dismissSuggestion = useCallback(
    (dismissKey: string) => {
      const next = new Set(loadDismissedTaskSuggestions(user?.id));
      next.add(dismissKey);
      saveDismissedTaskSuggestions(next, user?.id);
      setDismissedKeys(next);
      window.dispatchEvent(new CustomEvent(DISMISSED_UPDATED_EVENT));
    },
    [user?.id]
  );

  const result = useMemo(
    () =>
      buildTaskSuggestions({
        selectedCompany,
        entries,
        taskFlowTitles,
        query,
        dismissedKeys,
        todayStr: effectiveToday,
        maxQuickChips,
        maxAutocomplete,
      }),
    [
      selectedCompany,
      entries,
      taskFlowTitles,
      query,
      dismissedKeys,
      effectiveToday,
      maxQuickChips,
      maxAutocomplete,
    ]
  );

  return {
    ...result,
    dismissSuggestion,
  };
}
