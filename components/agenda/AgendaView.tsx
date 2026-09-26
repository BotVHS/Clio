"use client";

/**
 * Agenda de terminis parlamentaris: graella mensual i vista de llista, filtres
 * per tipus i comissió, creació/edició i detall (documents vinculats + dossier).
 * Les dates es mostren sempre a Europe/Madrid (lib/terminis-core).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, List, Loader2, Plus, CalendarClock, FileText } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { EmptyState, btn } from "@/components/drive/preview/ui";
import { useComissions, useMyPermissions } from "@/lib/hooks";
import {
  TERMINI_TIPUS,
  TERMINI_TIPUS_INFO,
  formatTerminiDate,
  formatTerminiTime,
  madridDayKey,
  madridMonthRange,
  madridParts,
  monthGrid,
  type TerminiTipusKey,
} from "@/lib/terminis-core";
import { apiJson, type Termini } from "./terminis-client";
import { TerminiDetailSheet, TerminiFormSheet, TipusBadge } from "./TerminiDialogs";

const MONTHS_CA = ["Gener", "Febrer", "Març", "Abril", "Maig", "Juny", "Juliol", "Agost", "Setembre", "Octubre", "Novembre", "Desembre"];
const DAYS_CA = ["Dl", "Dt", "Dc", "Dj", "Dv", "Ds", "Dg"];

type Vista = "mes" | "llista";

export function AgendaView() {
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: perms } = useMyPermissions();
  const { data: comissions } = useComissions();
  const canCreate = perms?.role === "ADMIN" || perms?.effective?.agenda === "EDIT";

  const today = madridParts(new Date());
  const todayKey = madridDayKey(new Date());
  const [year, setYear] = useState(today.year);
  const [month, setMonth] = useState(today.month);
  const [vista, setVista] = useState<Vista>("mes");
  const [tipusFilter, setTipusFilter] = useState<Set<TerminiTipusKey>>(new Set());
  const [comissioId, setComissioId] = useState("");
  const [items, setItems] = useState<Termini[] | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [detail, setDetail] = useState<Termini | null>(null);
  const [form, setForm] = useState<{ termini: Termini | null; day: string | null } | null>(null);

  const load = useCallback(async () => {
    const { from, to } = madridMonthRange(year, month);
    const sp = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
    if (tipusFilter.size) sp.set("tipus", Array.from(tipusFilter).join(","));
    if (comissioId) sp.set("comissioId", comissioId);
    try {
      const data = await apiJson<{ items: Termini[] }>(`/api/terminis?${sp}`);
      setItems(data.items);
    } catch (e) {
      toast((e as Error).message, "error");
      setItems([]);
    }
  }, [year, month, tipusFilter, comissioId, toast]);

  useEffect(() => { setItems(null); load(); }, [load]);

  // Enllaç directe (?termini=<id>) des de les notificacions i del panell del Drive
  const deepLink = searchParams.get("termini");
  useEffect(() => {
    if (!deepLink) return;
    apiJson<Termini>(`/api/terminis/${encodeURIComponent(deepLink)}`)
      .then((t) => {
        const p = madridParts(new Date(t.data));
        setYear(p.year); setMonth(p.month); setSelectedDay(madridDayKey(new Date(t.data)));
        setDetail(t);
      })
      .catch((e) => toast((e as Error).message, "error"));
  }, [deepLink, toast]);

  function closeDetail() {
    setDetail(null);
    if (deepLink) router.replace("/agenda");
  }

  const byDay = useMemo(() => {
    const map = new Map<string, Termini[]>();
    for (const t of items ?? []) {
      const k = madridDayKey(new Date(t.data));
      map.set(k, [...(map.get(k) ?? []), t]);
    }
    return map;
  }, [items]);

  function shiftMonth(delta: number) {
    const m = month + delta;
    const y = year + Math.floor((m - 1) / 12);
    setYear(y);
    setMonth(((m - 1) % 12 + 12) % 12 + 1);
    setSelectedDay(null);
  }

  function upsert(t: Termini) {
    setItems((prev) => {
      const list = (prev ?? []).filter((x) => x.id !== t.id);
      list.push(t);
      return list.sort((a, b) => a.data.localeCompare(b.data));
    });
    setDetail((d) => (d && d.id === t.id ? t : d));
  }

  function toggleTipus(k: TerminiTipusKey) {
    setTipusFilter((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k); else next.add(k);
      return next;
    });
  }

  const grid = monthGrid(year, month);
  const listDays = Array.from(byDay.keys()).sort();
  const dayItems = selectedDay ? byDay.get(selectedDay) ?? [] : [];

  return (
    <div className="space-y-16 max-w-[1100px]">
      <div className="flex flex-wrap items-end gap-12">
        <div className="space-y-4 flex-1 min-w-[220px]">
          <h1 className="text-[24px] font-bold text-text-primary tracking-tight leading-none">Agenda de terminis</h1>
          <p className="text-[12px] text-text-secondary">
            Terminis d&apos;esmenes, sessions, comissions i respostes del Govern, amb recordatoris i dossier de sessió.{" "}
            <Link href="/intervencions?view=calendari" className="text-brand hover:underline">Calendari d&apos;intervencions</Link>
          </p>
        </div>
        {canCreate && (
          <button type="button" className={btn.primary} onClick={() => setForm({ termini: null, day: selectedDay })}>
            <Plus size={14} /> Nou termini
          </button>
        )}
      </div>

      {/* Barra: mes + vista + filtres */}
      <div className="flex flex-wrap items-center gap-8 bg-surface border border-border rounded-card px-10 py-8 shadow-card">
        <button onClick={() => shiftMonth(-1)} aria-label="Mes anterior" className={btn.icon}><ChevronLeft size={15} /></button>
        <h2 className="text-[14px] font-bold text-text-primary tracking-tight min-w-[130px] text-center">{MONTHS_CA[month - 1]} {year}</h2>
        <button onClick={() => shiftMonth(1)} aria-label="Mes següent" className={btn.icon}><ChevronRight size={15} /></button>
        <button
          type="button"
          onClick={() => { setYear(today.year); setMonth(today.month); setSelectedDay(todayKey); }}
          className={`${btn.ghost} !min-h-0 !py-4 !text-[12px]`}
        >
          Avui
        </button>
        <div className="ml-auto flex items-center gap-4 rounded-small border border-border p-2">
          <button
            type="button" onClick={() => setVista("mes")} aria-pressed={vista === "mes"}
            className={`inline-flex items-center gap-4 px-8 py-4 rounded-small text-[12px] ${vista === "mes" ? "bg-brand text-white" : "text-text-secondary hover:bg-background"}`}
          >
            <CalendarDays size={13} /> Mes
          </button>
          <button
            type="button" onClick={() => setVista("llista")} aria-pressed={vista === "llista"}
            className={`inline-flex items-center gap-4 px-8 py-4 rounded-small text-[12px] ${vista === "llista" ? "bg-brand text-white" : "text-text-secondary hover:bg-background"}`}
          >
            <List size={13} /> Llista
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-6">
        {TERMINI_TIPUS.map((k) => {
          const active = tipusFilter.has(k);
          const info = TERMINI_TIPUS_INFO[k];
          return (
            <button
              key={k} type="button" onClick={() => toggleTipus(k)} aria-pressed={active}
              className={`inline-flex items-center gap-6 px-10 py-4 rounded-pill border text-[12px] transition-colors ${
                active ? "border-transparent text-white" : "border-border text-text-secondary bg-surface hover:border-text-tertiary"
              }`}
              style={active ? { backgroundColor: info.color } : undefined}
            >
              <span className="w-[8px] h-[8px] rounded-full" style={{ backgroundColor: active ? "#fff" : info.color }} />
              {info.label}
            </button>
          );
        })}
        <select
          aria-label="Filtra per comissió"
          value={comissioId}
          onChange={(e) => setComissioId(e.target.value)}
          className="ml-auto min-h-[32px] px-8 bg-surface border border-border rounded-small text-[12px] text-text-primary"
        >
          <option value="">Totes les comissions</option>
          {(comissions ?? []).map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
        </select>
      </div>

      {items === null ? (
        <p className="text-[12px] text-text-tertiary inline-flex items-center gap-6"><Loader2 size={12} className="animate-spin" /> Carregant…</p>
      ) : vista === "mes" ? (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-16">
          <div className="bg-surface border border-border rounded-card p-8 sm:p-12 shadow-card">
            <div className="grid grid-cols-7 mb-6">
              {DAYS_CA.map((d) => <div key={d} className="text-center text-[11px] font-bold text-text-tertiary tracking-widest uppercase py-4">{d}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-2">
              {grid.map((key, i) => {
                if (!key) return <div key={`e-${i}`} className="min-h-[56px] sm:min-h-[92px]" />;
                const dayTs = byDay.get(key) ?? [];
                const selected = selectedDay === key;
                const isToday = key === todayKey;
                return (
                  <div
                    key={key}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedDay(selected ? null : key)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedDay(selected ? null : key); } }}
                    className={`min-h-[56px] sm:min-h-[92px] rounded-small border p-4 text-left cursor-pointer transition-colors overflow-hidden ${
                      selected ? "border-brand bg-brand-light/60" : "border-border hover:bg-background"
                    }`}
                  >
                    <span className={`inline-flex items-center justify-center w-[22px] h-[22px] rounded-full text-[12px] ${isToday ? "bg-brand text-white font-bold" : "text-text-primary"}`}>
                      {Number(key.slice(8))}
                    </span>
                    {/* Mòbil: punts; escriptori: etiquetes */}
                    <div className="flex sm:hidden gap-[3px] mt-2 flex-wrap">
                      {dayTs.slice(0, 4).map((t) => (
                        <span key={t.id} className="w-[6px] h-[6px] rounded-full" style={{ backgroundColor: TERMINI_TIPUS_INFO[t.tipus].color }} />
                      ))}
                    </div>
                    <div className="hidden sm:block space-y-2 mt-2">
                      {dayTs.slice(0, 3).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setDetail(t); }}
                          className="block w-full truncate text-left text-[11px] leading-tight px-4 py-2 rounded-[4px] text-white hover:opacity-90"
                          style={{ backgroundColor: TERMINI_TIPUS_INFO[t.tipus].color }}
                          title={`${formatTerminiTime(new Date(t.data))} · ${t.titol}`}
                        >
                          {formatTerminiTime(new Date(t.data))} {t.titol}
                        </button>
                      ))}
                      {dayTs.length > 3 && <p className="text-[10px] text-text-tertiary px-4">+{dayTs.length - 3} més</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-8">
            <p className="text-[10px] font-bold uppercase tracking-widest text-text-tertiary">
              {selectedDay ? formatTerminiDate(new Date(`${selectedDay}T12:00:00Z`)) : "Selecciona un dia"}
            </p>
            {selectedDay && (dayItems.length ? (
              dayItems.map((t) => <TerminiRow key={t.id} t={t} onOpen={() => setDetail(t)} />)
            ) : (
              <p className="text-[13px] text-text-tertiary">Cap termini aquest dia.</p>
            ))}
            {selectedDay && canCreate && (
              <button type="button" className={`${btn.ghost} !text-[12px]`} onClick={() => setForm({ termini: null, day: selectedDay })}>
                <Plus size={13} /> Afegir un termini aquest dia
              </button>
            )}
          </div>
        </div>
      ) : listDays.length === 0 ? (
        <EmptyState icon={<CalendarClock size={22} />} title="Cap termini aquest mes" description="Canvia de mes o treu els filtres." />
      ) : (
        <div className="space-y-16">
          {listDays.map((k) => (
            <section key={k} className="space-y-6">
              <p className={`text-[11px] font-bold uppercase tracking-widest ${k === todayKey ? "text-brand" : "text-text-tertiary"}`}>
                {formatTerminiDate(new Date(`${k}T12:00:00Z`))}{k === todayKey ? " · avui" : ""}
              </p>
              {(byDay.get(k) ?? []).map((t) => <TerminiRow key={t.id} t={t} onOpen={() => setDetail(t)} />)}
            </section>
          ))}
        </div>
      )}

      {detail && !form && (
        <TerminiDetailSheet
          termini={detail}
          onClose={closeDetail}
          onChanged={upsert}
          onEdit={() => setForm({ termini: detail, day: null })}
          onDeleted={(id) => { setItems((prev) => (prev ?? []).filter((x) => x.id !== id)); closeDetail(); }}
        />
      )}
      {form && (
        <TerminiFormSheet
          termini={form.termini}
          defaultDate={form.day}
          onClose={() => setForm(null)}
          onSaved={(t) => {
            setForm(null);
            const p = madridParts(new Date(t.data));
            if (p.year === year && p.month === month) upsert(t); else load();
            setDetail(t);
          }}
        />
      )}
    </div>
  );
}

function TerminiRow({ t, onOpen }: { t: Termini; onOpen: () => void }) {
  const past = new Date(t.data).getTime() < Date.now();
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full text-left flex items-stretch gap-10 bg-surface border border-border rounded-card shadow-card hover:border-text-tertiary transition-colors overflow-hidden ${past ? "opacity-70" : ""}`}
    >
      <span className="w-[4px] shrink-0" style={{ backgroundColor: TERMINI_TIPUS_INFO[t.tipus].color }} />
      <span className="flex-1 min-w-0 py-10 pr-12">
        <span className="flex flex-wrap items-center gap-6 mb-4">
          <span className="text-[12px] font-bold text-text-primary tabular-nums">{formatTerminiTime(new Date(t.data))}</span>
          <TipusBadge tipus={t.tipus} />
          {t.comissio && <span className="text-[11px] truncate" style={{ color: t.comissio.color }}>{t.comissio.nom}</span>}
        </span>
        <span className="block text-[13px] font-medium text-text-primary truncate">{t.titol}</span>
        {(t.documents.length > 0 || t.numTram) && (
          <span className="flex items-center gap-8 mt-2 text-[11px] text-text-tertiary">
            {t.numTram && <span>Tram. {t.numTram}</span>}
            {t.documents.length > 0 && <span className="inline-flex items-center gap-2"><FileText size={11} /> {t.documents.length}</span>}
          </span>
        )}
      </span>
    </button>
  );
}
