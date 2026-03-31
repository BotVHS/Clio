"use client";

import { useState, useMemo } from "react";
import { useIntervencionsByMonth } from "@/lib/hooks";
import type { IntervencioWithRelations } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

const DAYS_CA = ["Dl", "Dt", "Dc", "Dj", "Dv", "Ds", "Dg"];
const MONTHS_CA = [
  "Gener", "Febrer", "Març", "Abril", "Maig", "Juny",
  "Juliol", "Agost", "Setembre", "Octubre", "Novembre", "Desembre",
];

const tipusLabels: Record<string, string> = {
  PREGUNTA_GOVERN: "Pregunta al Govern",
  RESPOSTA_GOVERN: "Resposta del Govern",
  DEFENSA_PROPOSICIO: "Defensa de proposició",
  POSICIONAMENT: "Posicionament",
  COMPAREIXENCA_EXPOSICIO: "Compareixença",
  SESSIO_INFORMATIVA: "Sessió informativa",
  PROPOSTA_RESOLUCIO: "Proposta de resolució",
  DEBAT_GENERAL: "Debat general",
};

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number) {
  const day = new Date(year, month - 1, 1).getDay();
  return day === 0 ? 6 : day - 1;
}

export default function AgendaPage() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const { data: intervencionsData } = useIntervencionsByMonth(year, month);

  const prevMonth = () => {
    if (month === 1) { setMonth(12); setYear(year - 1); }
    else { setMonth(month - 1); }
    setSelectedDay(null);
  };

  const nextMonth = () => {
    if (month === 12) { setMonth(1); setYear(year + 1); }
    else { setMonth(month + 1); }
    setSelectedDay(null);
  };

  const intervenciosByDay = useMemo(() => {
    const map = new Map<number, IntervencioWithRelations[]>();
    intervencionsData?.items?.forEach((iv) => {
      const d = new Date(iv.data).getUTCDate();
      const existing = map.get(d) || [];
      existing.push(iv);
      map.set(d, existing);
    });
    return map;
  }, [intervencionsData]);

  const daysInMonth = getDaysInMonth(year, month);
  const firstDay = getFirstDayOfWeek(year, month);
  const isToday = (day: number) =>
    day === now.getDate() && month === now.getMonth() + 1 && year === now.getFullYear();

  const selectedIntervencions: IntervencioWithRelations[] = selectedDay
    ? intervenciosByDay.get(selectedDay) || []
    : [];

  return (
    <div className="space-y-24">
      <h1 className="text-page-title">Agenda</h1>

      {/* Month navigation */}
      <div className="flex items-center justify-between">
        <button onClick={prevMonth} className="w-[36px] h-[36px] flex items-center justify-center rounded-card border border-border bg-surface shadow-card text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-all">
          <ChevronLeft size={16} />
        </button>
        <h2 className="text-[16px] font-bold text-text-primary tracking-tight">
          {MONTHS_CA[month - 1]} {year}
        </h2>
        <button onClick={nextMonth} className="w-[36px] h-[36px] flex items-center justify-center rounded-card border border-border bg-surface shadow-card text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-all">
          <ChevronRight size={16} />
        </button>
      </div>

      {/* Calendar grid */}
      <div className="bg-surface border border-border rounded-card p-16 shadow-card">
        <div className="grid grid-cols-7 mb-12">
          {DAYS_CA.map((d) => (
            <div key={d} className="text-center text-[11px] font-bold text-text-tertiary tracking-widest uppercase">
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-y-2">
          {Array.from({ length: firstDay }).map((_, i) => (
            <div key={`empty-${i}`} />
          ))}

          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            const dayIntervencions = intervenciosByDay.get(day) || [];
            const selected = selectedDay === day;
            const today = isToday(day);

            const colors = Array.from(
              new Set(dayIntervencions.map((iv) => iv.comissio?.color ?? "#0f4c81"))
            ).slice(0, 3);

            return (
              <button
                key={day}
                onClick={() => setSelectedDay(selected ? null : day)}
                className={`relative flex flex-col items-center py-6 rounded-card transition-all ${
                  selected
                    ? "bg-brand text-white shadow-card"
                    : today
                    ? "bg-brand-light text-brand font-bold"
                    : "hover:bg-background text-text-primary"
                }`}
              >
                <span className="text-[13px] leading-none">{day}</span>
                {dayIntervencions.length > 0 && (
                  <div className="flex gap-[3px] mt-[4px]">
                    {colors.map((color, idx) => (
                      <div
                        key={idx}
                        className="w-[5px] h-[5px] rounded-full"
                        style={{ backgroundColor: selected ? "rgba(255,255,255,0.7)" : today ? "#0f4c81" : color }}
                      />
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected day details */}
      {selectedDay !== null && (
        <div className="space-y-12">
          <p className="text-section-label uppercase text-text-tertiary">
            {selectedDay} {MONTHS_CA[month - 1]}
          </p>

          {selectedIntervencions.length > 0 ? (
            <div className="space-y-8">
              {selectedIntervencions.map((iv) => (
                <Link key={iv.id} href={`/intervencio/${iv.id}`}>
                  <Card hover className="mb-8">
                    <div className="flex items-center gap-8 mb-4">
                      {iv.comissio && <Badge label={iv.comissio.nom} color={iv.comissio.color} size="sm" />}
                      <span className="text-[11px] text-text-tertiary uppercase tracking-wide">
                        {tipusLabels[iv.tipusIntervencio] || iv.tipusIntervencio}
                      </span>
                    </div>
                    <p className="text-[14px] font-medium">{iv.politic}</p>
                    {iv.resum && (
                      <p className="text-[13px] text-text-secondary mt-6 leading-relaxed line-clamp-3">{iv.resum}</p>
                    )}
                    {iv.paginesPDF && (
                      <p className="text-[11px] text-text-tertiary mt-4">{iv.paginesPDF}</p>
                    )}
                  </Card>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-text-tertiary">Cap intervenció aquest dia</p>
          )}
        </div>
      )}
    </div>
  );
}
