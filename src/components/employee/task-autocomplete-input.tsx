'use client';

import React, { useState, useRef, useEffect, useId } from 'react';
import {
  Clock,
  CheckCircle2,
  Sparkles,
  Layers,
  CornerDownLeft,
  X,
  ArrowUpDown,
} from 'lucide-react';
import {
  TaskSuggestion,
  TaskSuggestionSource,
  getGhostCompletionSuffix,
  normalizeSuggestionText,
} from '@/lib/task-suggestions';

interface TaskAutocompleteInputProps {
  value: string;
  onChange: (value: string) => void;
  suggestions: TaskSuggestion[];
  topMatch: TaskSuggestion | null;
  companyName?: string;
  placeholder?: string;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  isError?: boolean;
  disabled?: boolean;
  variant?: 'hero' | 'inline';
  inputRef?: React.RefObject<HTMLInputElement>;
  onDismissSuggestion?: (dismissKey: string) => void;
  onSubmitKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onEscapeKeyDown?: () => void;
  onBlurInput?: () => void;
}

function getSourceMeta(item: TaskSuggestion): {
  label: string;
  badgeClass: string;
  icon: React.ReactNode;
} {
  const source: TaskSuggestionSource = item.primarySource;
  if (source === 'company_history') {
    const countLabel =
      item.companyUsageCount > 1 ? `Habitual · ${item.companyUsageCount}x` : 'Reciente';
    return {
      label: countLabel,
      badgeClass: 'bg-[#F8F6FC] text-[#8E0E75] border-[#D8CFF0]',
      icon: <Clock className="h-3 w-3 text-[#8E0E75]" />,
    };
  }
  if (source === 'taskflow') {
    return {
      label: 'TaskFlow',
      badgeClass: 'bg-[#191654]/10 text-[#191654] border-[#191654]/25',
      icon: <Sparkles className="h-3 w-3 text-[#191654]" />,
    };
  }
  if (source === 'quota_activity') {
    const hoursLabel =
      typeof item.quotaHours === 'number' && item.quotaHours > 0
        ? `Cuota · ${item.quotaHours}h`
        : 'Cuota';
    return {
      label: hoursLabel,
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
      icon: <CheckCircle2 className="h-3 w-3 text-emerald-600" />,
    };
  }
  return {
    label: item.originCompanyName ? `De ${item.originCompanyName}` : 'General',
    badgeClass: 'bg-slate-100 text-[#4A4A4A] border-slate-300',
    icon: <Layers className="h-3 w-3 text-[#4A4A4A]" />,
  };
}

/**
 * Resalta dentro del título los fragmentos que coinciden con la búsqueda (sin distinguir tildes).
 */
function HighlightedSuggestionTitle({ title, query }: { title: string; query: string }) {
  const normQuery = normalizeSuggestionText(query);
  if (!normQuery) {
    return <span className="truncate">{title}</span>;
  }

  // Mapeo carácter a carácter (normalización simple por posición cuando NFD no cambia longitud base)
  const chars = Array.from(title);
  const normPerChar = chars.map((ch) =>
    ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  );
  const joinedNorm = normPerChar.join('');
  const matchIdx = joinedNorm.indexOf(normQuery);

  if (matchIdx < 0) {
    return <span className="truncate">{title}</span>;
  }

  // Localizar rango real en `chars`
  let normPos = 0;
  let startCharIdx = -1;
  let endCharIdx = -1;
  const targetEnd = matchIdx + normQuery.length;

  for (let i = 0; i < chars.length; i++) {
    const segLen = normPerChar[i].length;
    if (startCharIdx === -1 && normPos + segLen > matchIdx) {
      startCharIdx = i;
    }
    normPos += segLen;
    if (startCharIdx !== -1 && normPos >= targetEnd) {
      endCharIdx = i + 1;
      break;
    }
  }

  if (startCharIdx === -1 || endCharIdx === -1) {
    return <span className="truncate">{title}</span>;
  }

  const before = chars.slice(0, startCharIdx).join('');
  const match = chars.slice(startCharIdx, endCharIdx).join('');
  const after = chars.slice(endCharIdx).join('');

  return (
    <span className="truncate">
      {before}
      <mark className="bg-[#8E0E75]/15 text-[#8E0E75] font-black rounded-xs px-0.5">
        {match}
      </mark>
      {after}
    </span>
  );
}

export function TaskAutocompleteInput({
  value,
  onChange,
  suggestions,
  topMatch,
  companyName,
  placeholder,
  ariaLabel = 'Descripción de la tarea',
  ariaInvalid = false,
  isError = false,
  disabled = false,
  variant = 'hero',
  inputRef: externalRef,
  onDismissSuggestion,
  onSubmitKeyDown,
  onEscapeKeyDown,
  onBlurInput,
}: TaskAutocompleteInputProps) {
  const internalRef = useRef<HTMLInputElement>(null);
  const inputElRef = externalRef || internalRef;
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const listId = `${baseId}-suggestions`;

  const [isFocused, setIsFocused] = useState(false);
  const [manuallyOpened, setManuallyOpened] = useState(false);
  const [manuallyDismissed, setManuallyDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isScrolledHorizontally, setIsScrolledHorizontally] = useState(false);

  const hasTyped = value.trim().length > 0;
  const showDropdown =
    !disabled &&
    isFocused &&
    !manuallyDismissed &&
    suggestions.length > 0 &&
    (hasTyped || manuallyOpened);

  const ghostSuffix =
    !disabled &&
    isFocused &&
    !manuallyDismissed &&
    !isScrolledHorizontally &&
    hasTyped &&
    topMatch
      ? getGhostCompletionSuffix(value, topMatch.title)
      : '';

  const showGhost = ghostSuffix.length > 0;

  // Cerrar si se hace clic fuera del contenedor
  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsFocused(false);
        setManuallyOpened(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Mantener visible el elemento seleccionado por teclado dentro de la lista
  useEffect(() => {
    if (!showDropdown || activeIndex < 0) return;
    const itemEl = listRef.current?.querySelector(
      `[data-suggestion-index="${activeIndex}"]`
    ) as HTMLElement | null;
    itemEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, showDropdown]);

  // Resetear índice activo cuando cambia el listado filtrado
  useEffect(() => {
    setActiveIndex(-1);
  }, [value, suggestions.length]);

  const applySuggestion = (item: TaskSuggestion) => {
    onChange(item.title);
    setManuallyOpened(false);
    setManuallyDismissed(true);
    setActiveIndex(-1);
    setIsScrolledHorizontally(false);
    requestAnimationFrame(() => {
      inputElRef.current?.focus();
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Ctrl/Cmd + Enter siempre prioriza la acción principal (Iniciar / Parar / Guardar)
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      setManuallyOpened(false);
      setManuallyDismissed(true);
      onSubmitKeyDown?.(e);
      return;
    }

    if (e.key === 'ArrowDown') {
      if (suggestions.length > 0) {
        e.preventDefault();
        setManuallyDismissed(false);
        if (!showDropdown) {
          setManuallyOpened(true);
          setActiveIndex(0);
        } else {
          setActiveIndex((prev) =>
            prev < suggestions.length - 1 ? prev + 1 : 0
          );
        }
        return;
      }
    }

    if (e.key === 'ArrowUp' && showDropdown && suggestions.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev > 0 ? prev - 1 : -1));
      return;
    }

    if (e.key === 'Tab') {
      if (showDropdown && activeIndex >= 0 && suggestions[activeIndex]) {
        e.preventDefault();
        applySuggestion(suggestions[activeIndex]);
        return;
      }
      if (showGhost && topMatch) {
        e.preventDefault();
        applySuggestion(topMatch);
        return;
      }
    }

    if (e.key === 'ArrowRight' && showGhost && topMatch) {
      const el = inputElRef.current;
      if (
        el &&
        el.selectionStart === value.length &&
        el.selectionEnd === value.length
      ) {
        e.preventDefault();
        applySuggestion(topMatch);
        return;
      }
    }

    if (e.key === 'Escape') {
      if (showDropdown || showGhost) {
        e.preventDefault();
        e.stopPropagation();
        setManuallyOpened(false);
        setManuallyDismissed(true);
        setActiveIndex(-1);
        return;
      }
      onEscapeKeyDown?.();
      return;
    }

    if (e.key === 'Enter') {
      if (showDropdown && activeIndex >= 0 && suggestions[activeIndex]) {
        e.preventDefault();
        applySuggestion(suggestions[activeIndex]);
        return;
      }
      setManuallyOpened(false);
      setManuallyDismissed(true);
      onSubmitKeyDown?.(e);
    }
  };

  const isHero = variant === 'hero';

  const wrapperClasses = isHero
    ? `relative w-full rounded-xl border-2 bg-white transition-all shadow-xs ${
        isError
          ? 'border-red-400 focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-500/15'
          : isFocused
          ? 'border-[#8E0E75] ring-2 ring-[#8E0E75]/15'
          : 'border-[#D8CFF0]'
      }`
    : `relative w-full rounded-xl border-2 bg-white transition-all shadow-md ${
        isError ? 'border-red-400' : 'border-[#8E0E75]'
      }`;

  const textSizingClasses = isHero
    ? 'text-base sm:text-lg font-semibold leading-normal'
    : 'text-sm sm:text-base font-bold leading-normal';

  const paddingClasses = isHero
    ? showGhost
      ? 'pl-5 pr-20 py-3.5 sm:py-4'
      : 'px-5 py-3.5 sm:py-4'
    : showGhost
    ? 'pl-3.5 pr-16 py-2'
    : 'px-3.5 py-2';

  const overlayPaddingClasses = isHero
    ? 'pl-5 pr-20 py-3.5 sm:py-4'
    : 'pl-3.5 pr-16 py-2';

  return (
    <div ref={containerRef} className="relative w-full">
      <div className={wrapperClasses}>
        {/* Capa Ghost Text inline exactamente alineada con el input */}
        {showGhost && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre select-none z-0 ${overlayPaddingClasses} ${textSizingClasses}`}
          >
            <span className="text-transparent">{value}</span>
            <span className="text-slate-400/80">{ghostSuffix}</span>
          </div>
        )}

        <input
          ref={inputElRef}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="both"
          aria-expanded={showDropdown}
          aria-controls={showDropdown ? listId : undefined}
          aria-activedescendant={
            showDropdown && activeIndex >= 0
              ? `${baseId}-opt-${activeIndex}`
              : undefined
          }
          aria-label={ariaLabel}
          aria-invalid={ariaInvalid}
          disabled={disabled}
          value={value}
          onChange={(e) => {
            setManuallyDismissed(false);
            setIsScrolledHorizontally(e.currentTarget.scrollLeft > 0);
            onChange(e.target.value);
          }}
          onFocus={() => {
            setIsFocused(true);
            setManuallyDismissed(false);
          }}
          onBlur={() => {
            setIsFocused(false);
            setManuallyOpened(false);
            setActiveIndex(-1);
            onBlurInput?.();
          }}
          onScroll={(e) => {
            setIsScrolledHorizontally(e.currentTarget.scrollLeft > 0);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`relative z-10 w-full bg-transparent text-[#292929] placeholder:text-slate-400 outline-none ${paddingClasses} ${textSizingClasses}`}
        />

        {/* Pill visual para completar con Tab sin ocupar espacio extra */}
        {showGhost && (
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => topMatch && applySuggestion(topMatch)}
            title={`Pulsar Tab para autocompletar: ${topMatch?.title}`}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F8F6FC] hover:bg-[#8E0E75] text-[#8E0E75] hover:text-white border border-[#D8CFF0] hover:border-[#8E0E75] text-[11px] font-black uppercase tracking-tight shadow-2xs transition-colors cursor-pointer"
          >
            <span>Tab</span>
          </button>
        )}
      </div>

      {/* Desplegable In-App propio (DM-02) */}
      {showDropdown && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-2xl border-2 border-[#D8CFF0] bg-white shadow-2xl shadow-[#191654]/15 overflow-hidden animate-in fade-in zoom-in-95 duration-100"
        >
          {/* Cabecera compacta contextual */}
          <div className="px-3.5 py-2 bg-[#F8F6FC] border-b border-[#EAE4F5] flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-tight text-[#191654]">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Sparkles className="h-3.5 w-3.5 text-[#8E0E75] shrink-0" />
              <span className="truncate">
                {companyName
                  ? `Autocompletado inteligente · ${companyName}`
                  : 'Autocompletado de tareas'}
              </span>
            </span>
            <span className="text-[10px] font-bold text-[#8E0E75] shrink-0 tabular-nums">
              {suggestions.length} {suggestions.length === 1 ? 'opción' : 'opciones'}
            </span>
          </div>

          {/* Listado acotado Zero-Scroll */}
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            className="max-h-[248px] overflow-y-auto p-1.5 space-y-1"
          >
            {suggestions.map((item, idx) => {
              const isActive = idx === activeIndex;
              const isTopGhostCandidate =
                showGhost && topMatch?.normalizedKey === item.normalizedKey && activeIndex === -1;
              const meta = getSourceMeta(item);

              return (
                <div
                  key={`${item.dismissKey}-${idx}`}
                  id={`${baseId}-opt-${idx}`}
                  data-suggestion-index={idx}
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => applySuggestion(item)}
                  className={`group/item w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-left cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[#8E0E75] text-white shadow-xs'
                      : isTopGhostCandidate
                      ? 'bg-[#F8F6FC] text-[#191654] ring-1 ring-inset ring-[#8E0E75]/35'
                      : 'text-[#292929] hover:bg-[#F8F6FC]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className={`text-sm font-bold truncate ${
                        isActive ? 'text-white' : 'text-[#292929]'
                      }`}
                    >
                      {isActive ? (
                        item.title
                      ) : (
                        <HighlightedSuggestionTitle title={item.title} query={value} />
                      )}
                    </span>

                    {/* Insignia secundaria si también coincide con Cuota o TaskFlow */}
                    {item.primarySource === 'company_history' &&
                      item.sources.includes('quota_activity') && (
                        <span
                          className={`hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-tight border shrink-0 ${
                            isActive
                              ? 'bg-white/20 text-white border-white/30'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          Cuota
                        </span>
                      )}
                    {item.primarySource === 'company_history' &&
                      item.sources.includes('taskflow') && (
                        <span
                          className={`hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-tight border shrink-0 ${
                            isActive
                              ? 'bg-white/20 text-white border-white/30'
                              : 'bg-[#191654]/10 text-[#191654] border-[#191654]/20'
                          }`}
                        >
                          TaskFlow
                        </span>
                      )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold uppercase tracking-tight border tabular-nums ${
                        isActive
                          ? 'bg-white/20 text-white border-white/30'
                          : meta.badgeClass
                      }`}
                    >
                      {!isActive && meta.icon}
                      <span>{meta.label}</span>
                    </span>

                    {isTopGhostCandidate && (
                      <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-black bg-white text-[#8E0E75] border border-[#D8CFF0]">
                        Tab
                      </kbd>
                    )}

                    {item.canDismiss && onDismissSuggestion && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDismissSuggestion(item.dismissKey);
                        }}
                        title="Ocultar esta sugerencia del historial"
                        aria-label={`Ocultar sugerencia ${item.title}`}
                        className={`p-1 rounded-md transition-opacity cursor-pointer ${
                          isActive
                            ? 'text-white/80 hover:text-white hover:bg-white/20'
                            : 'text-slate-400 opacity-0 group-hover/item:opacity-100 hover:text-red-600 hover:bg-red-50'
                        }`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pie mínimo con leyenda de atajos */}
          <div className="px-3.5 py-1.5 bg-[#FAF8FD] border-t border-[#EAE4F5] flex items-center justify-between text-[10px] font-semibold text-[#4A4A4A]">
            <span className="inline-flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <ArrowUpDown className="h-3 w-3 text-[#8E0E75]" />
                Flechas elegir
              </span>
              <span>•</span>
              <span>Tab / Clic rellenar</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[#8E0E75] font-bold">
              <CornerDownLeft className="h-3 w-3" />
              {activeIndex >= 0 ? 'Enter aplica' : 'Enter inicia'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
