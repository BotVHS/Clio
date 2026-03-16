"use client";

import { useState, useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSessions } from "@/lib/hooks";
import type { SessioWithRelations } from "@/lib/types";
import { useRouter } from "next/navigation";

const DAYS_CA = ["Dl", "Dt", "Dc", "Dj", "Dv", "Ds", "Dg"];
const MONTHS_CA = [
  "Gener", "Febrer", "Març", "Abril", "Maig", "Juny",
  "Juliol", "Agost", "Setembre", "Octubre", "Novembre", "Desembre",
];

function sessioColor(s: SessioWithRelations) { return s.comissio?.color ?? "#374151"; }
function sessioLabel(s: SessioWithRelations) {
  if (s.comissio) return s.comissio.nom;
  const tipusPleLabels: Record<string, string> = { ORDINARI: "Ple Ordinari", EXTRAORDINARI: "Ple Extraordinari", CONTROL: "Ple de Control", PRESSUPOSTOS: "Ple de Pressupostos", MONOGRAFIC: "Ple Monogràfic", INVESTIDURA: "Ple d'Investidura" };
  if (s.tipusPle && tipusPleLabels[s.tipusPle]) return tipusPleLabels[s.tipusPle];
  return s.tipusSessio === "PLE" ? "Ple" : "Sessió";
}

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}
function getFirstDayOfWeek(year: number, month: number) {
  const day = new Date(year, month - 1, 1).getDay();
  return day === 0 ? 6 : day - 1;
}

export function MiniCalendar() {
  const router = useRouter();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const { data: sessions } = useSessions(year, month);

  const sessionsByDay = useMemo(() => {
    const map = new Map<number, SessioWithRelations[]>();
    sessions?.forEach((s) => {
      const d = new Date(s.data).getDate();
      map.set(d, [...(map.get(d) || []), s]);
    });
    return map;
  }, [sessions]);

  const daysInMonth = getDaysInMonth(year, month);
  const firstDay = getFirstDayOfWeek(year, month);
  const isToday = (day: number) =>
    day === now.getDate() && month === now.getMonth() + 1 && year === now.getFullYear();

  const prevMonth = () => {
    if (month === 1) { setMonth(12); setYear(year - 1); }
    else setMonth(month - 1);
  };
  const nextMonth = () => {
    if (month === 12) { setMonth(1); setYear(year + 1); }
    else setMonth(month + 1);
  };

  return (
    <div className="bg-surface border border-border rounded-card p-16 select-none">
      {/* Header */}
      <div className="flex items-center justify-between mb-12">
        <button onClick={prevMonth} className="p-4 text-text-tertiary hover:text-text-primary">
          <ChevronLeft size={16} />
        </button>
        <span className="text-[13px] font-semibold text-text-primary">
          {MONTHS_CA[month - 1]} {year}
        </span>
        <button onClick={nextMonth} className="p-4 text-text-tertiary hover:text-text-primary">
          <ChevronRight size={16} />
        </button>
      </div>

      {/* Day headers */}
      <div className="grid grid-cols-7 mb-4">
        {DAYS_CA.map((d) => (
          <div key={d} className="text-center text-[10px] font-semibold text-text-tertiary">
            {d}
          </div>
        ))}
      </div>

      {/* Days */}
      <div className="grid grid-cols-7 gap-y-2">
        {Array.from({ length: firstDay }).map((_, i) => (
          <div key={`e-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const day = i + 1;
          const daySessions = sessionsByDay.get(day) || [];
          const today = isToday(day);
          const hasSessions = daySessions.length > 0;
          const firstSession = daySessions[0];

          return (
            <button
              key={day}
              onClick={() => hasSessions && firstSession
                ? router.push(`/agenda?sessio=${firstSession.id}`)
                : router.push("/agenda")}
              className={`flex flex-col items-center py-3 rounded-small transition-colors ${
                today ? "bg-text-primary text-white font-semibold" : hasSessions ? "hover:bg-background cursor-pointer" : "cursor-default"
              }`}
            >
              <span className="text-[12px]">{day}</span>
              {hasSessions && (
                <div className="flex gap-[2px] mt-[1px]">
                  {daySessions.slice(0, 3).map((s) => (
                    <div
                      key={s.id}
                      className="w-[4px] h-[4px] rounded-full"
                      style={{ backgroundColor: today ? "white" : sessioColor(s) }}
                    />
                  ))}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Sessions this month */}
      {sessions && sessions.length > 0 && (
        <div className="mt-12 pt-12 border-t border-border space-y-6">
          {sessions.slice(0, 4).map((s) => (
            <button
              key={s.id}
              onClick={() => router.push(`/agenda?sessio=${s.id}`)}
              className="flex items-center gap-8 w-full text-left hover:opacity-80 transition-opacity"
            >
              <div className="w-[6px] h-[6px] rounded-full shrink-0" style={{ backgroundColor: sessioColor(s) }} />
              <span className="text-[12px] text-text-secondary truncate">{sessioLabel(s)}</span>
              <span className="text-[11px] text-text-tertiary ml-auto shrink-0">
                {new Date(s.data).getDate()}/{month}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
