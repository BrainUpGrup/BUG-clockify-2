'use client';

import React from 'react';
import { X } from 'lucide-react';
import { TaskFlowItem } from '@/lib/calendar-export';
import { MONTH_NAMES } from './calendar-constants';

/** Vista anual de 12 meses en TaskFlow. */
export function YearView({
  year,
  items,
  todayStr,
  onSelectDate,
  onSelectMonth,
}: {
  year: number;
  items: TaskFlowItem[];
  todayStr: string;
  onSelectDate: (dateStr: string) => void;
  onSelectMonth: (monthIdx: number) => void;
}) {
  return (
    <div className="flex-1 p-4 overflow-y-auto">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {MONTH_NAMES.map((mName, mIdx) => {
          const firstDay = new Date(year, mIdx, 1);
          let startDay = firstDay.getDay() - 1;
          if (startDay === -1) startDay = 6;
          const daysInThisMonth = new Date(year, mIdx + 1, 0).getDate();

          return (
            <div
              key={mName}
              className="p-3 bg-[#F8F6FC]/60 border border-[#D8CFF0] rounded-lg hover:border-[#8E0E75] hover:bg-white transition-all space-y-2 shadow-2xs"
            >
              {/* Título de Mes Clicable */}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onSelectMonth(mIdx)}
                  className="text-xs font-black uppercase text-[#292929] hover:text-[#8E0E75] cursor-pointer"
                >
                  {mName}
                </button>
                <span className="text-[11px] font-bold text-slate-400">
                  {items.filter(it => it.date.startsWith(`${year}-${String(mIdx + 1).padStart(2, '0')}`)).length} tareas
                </span>
              </div>

              {/* Cabecera L M X J V S D */}
              <div className="grid grid-cols-7 text-center text-[11px] font-bold text-slate-400">
                {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d, i) => (
                  <span key={i}>{d}</span>
                ))}
              </div>

              {/* Matriz de Días del Mini Mes */}
              <div className="grid grid-cols-7 gap-1 text-center text-[11px]">
                {/* Días vacíos de inicio */}
                {Array.from({ length: startDay }).map((_, i) => (
                  <span key={`empty_${i}`} className="h-5" />
                ))}

                {/* Días del mes */}
                {Array.from({ length: daysInThisMonth }, (_, i) => {
                  const dayNum = i + 1;
                  const dateStr = `${year}-${String(mIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                  const isToday = dateStr === todayStr;
                  const dayItems = items.filter(it => it.date === dateStr);
                  const hasTasks = dayItems.length > 0;
                  const hasPending = dayItems.some(it => it.status !== 'done');

                  return (
                    <button
                      key={dayNum}
                      type="button"
                      onClick={() => onSelectDate(dateStr)}
                      className={`h-5 w-5 mx-auto rounded-full flex items-center justify-center font-bold text-[11px] transition-all cursor-pointer relative ${
                        isToday
                          ? 'bg-[#1A73E8] text-white shadow-xs'
                          : hasTasks
                          ? 'bg-[#8E0E75]/15 text-[#8E0E75] hover:bg-[#8E0E75] hover:text-white'
                          : 'text-[#292929] hover:bg-slate-200'
                      }`}
                      title={`${dayNum} ${mName} (${dayItems.length} tareas)`}
                    >
                      <span>{dayNum}</span>
                      {hasPending && (
                        <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-[#8E0E75] ring-1 ring-white" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
