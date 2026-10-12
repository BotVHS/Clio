"use client";

/**
 * Agenda personal: calendari amb totes les targetes que tens assignades als
 * taulers de Clio (espais municipals, espais parlamentaris i Jovent), per data
 * límit. L'agenda no té contingut propi: les targetes es creen i s'editen al
 * seu tauler (cada una hi enllaça). Opcionalment s'hi poden superposar els
 * terminis parlamentaris (amb el seu detall, recordatoris i dossier).
 * Les dates es mostren a Europe/Madrid (lib/terminis-core).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle, CalendarClock, CalendarDays, CalendarOff, CheckCircle2, ChevronLeft, ChevronRight, FileText, List, Loader2, Plus,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { EmptyState, btn } from "@/components/drive/preview/ui";
import { useMyPermissions } from "@/lib/hooks";
import {
  TERMINI_TIPUS_INFO,
  formatTerminiDate,
  formatTerminiTime,
  madridDayKey,
  madridMonthRange,
  madridParts,
  monthGrid,
} from "@/lib/terminis-core";
import { PRIORITAT_META } from "@/lib/parlament-espai-tauler";
import type { OrigenTasca, TascaAgendaDTO } from "@/lib/agenda-personal";
import { apiJson, type Termini } from "./terminis-client";
import { TerminiDetailSheet, TerminiFormSheet, TipusBadge } from "./TerminiDialogs";

const MONTHS_CA = ["Gener", "Febrer", "Març", "Abril", "Maig", "Juny", "Juliol", "Agost", "Setembre", "Octubre", "Novembre", "Desembre"];
const DAYS_CA = ["Dl", "Dt", "Dc", "Dj", "Dv", "Ds", "Dg"];

const ORIGENS: OrigenTasca[] = ["MUNICIPI", "PARLAMENT", "JOVENT"];
const ORIGEN_INFO: Record<OrigenTasca, { label: string; color: string }> = {
  MUNICIPI: { label: "Municipis", color: "#0891B2" },
  PARLAMENT: { label: "Parlament", color: "#7C3AED" },
  JOVENT: { label: "Jovent", color: "#2563EB" },
};
const COLOR_TERMINI = "#64748B";

type Vista = "mes" | "llista";

type Element =
  | { kind: "tasca"; key: string; dia: string; t: TascaAgendaDTO }
  | { kind: "termini"; key: string; dia: string; t: Termini };

/** Dia (YYYY-MM-DD) d'una data límit: és una data sense hora, es pren tal qual. */
const diaTasca = (iso: string) => iso.slice(0, 10);

export function AgendaView() {
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: perms } = useMyPermissions();
  const canCreateTermini = perms?.role === "ADMIN" || perms?.effective?.agenda === "EDIT";

  const today = madridParts(new Date());
  const todayKey = madridDayKey(new Date());
  const [year, setYear] = useState(today.year);
  const [month, setMonth] = useState(today.month);
  const [vista, setVista] = useState<Vista>("mes");
  const [origens, setOrigens] = useState<Set<OrigenTasca>>(new Set(ORIGENS));
  const [ambCompletades, setAmbCompletades] = useState(false);
  const deepLink = searchParams.get("termini");
  // Els terminis parlamentaris són una capa opcional (oberta si s'arriba amb un enllaç a un termini)
  const [ambTerminis, setAmbTerminis] = useState(!!deepLink);

  const [tasques, setTasques] = useState<TascaAgendaDTO[] | null>(null);
  const [terminis, setTerminis] = useState<Termini[] | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(todayKey);
  const [detail, setDetail] = useState<Termini | null>(null);
  const [form, setForm] = useState<{ termini: Termini | null; day: string | null } | null>(null);

  // Targetes assignades (totes alhora: no depenen del mes)
  useEffect(() => {
    apiJson<{ tasques: TascaAgendaDTO[]; errors: OrigenTasca[] }>("/api/agenda/tasques")
      .then((d) => {
        setTasques(d.tasques);
        if (d.errors.length) toast(`No s'han pogut carregar les targetes de: ${d.errors.map((o) => ORIGEN_INFO[o].label).join(", ")}`, "error");
      })
      .catch((e) => { toast((e as Error).message, "error"); setTasques([]); });
  }, [toast]);

  const loadTerminis = useCallback(async () => {
    const { from, to } = madridMonthRange(year, month);
    const sp = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
    try {
      const data = await apiJson<{ items: Termini[] }>(`/api/terminis?${sp}`);
      setTerminis(data.items);
    } catch (e) {
      toast((e as Error).message, "error");
      setTerminis([]);
    }
  }, [year, month, toast]);

  useEffect(() => {
    if (!ambTerminis) { setTerminis(null); return; }
    setTerminis(null);
    loadTerminis();
  }, [ambTerminis, loadTerminis]);

  // Enllaç directe (?termini=<id>) des de les notificacions i del panell del Drive
  useEffect(() => {
    if (!deepLink) return;
    setAmbTerminis(true);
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

  const visibles = useMemo(
    () => (tasques ?? []).filter((t) => origens.has(t.origen) && (ambCompletades || !t.completada)),
    [tasques, origens, ambCompletades]
  );
  const senseData = useMemo(() => visibles.filter((t) => !t.dataLimit), [visibles]);
  const vencudes = useMemo(() => visibles.filter((t) => !t.completada && t.dataLimit && diaTasca(t.dataLimit) < todayKey), [visibles, todayKey]);
  const comptes = useMemo(() => {
    const c: Record<OrigenTasca, number> = { MUNICIPI: 0, PARLAMENT: 0, JOVENT: 0 };
    for (const t of tasques ?? []) if (ambCompletades || !t.completada) c[t.origen]++;
    return c;
  }, [tasques, ambCompletades]);

  const byDay = useMemo(() => {
    const map = new Map<string, Element[]>();
    const push = (e: Element) => map.set(e.dia, [...(map.get(e.dia) ?? []), e]);
    for (const t of visibles) if (t.dataLimit) push({ kind: "tasca", key: `t-${t.id}`, dia: diaTasca(t.dataLimit), t });
    if (ambTerminis) for (const t of terminis ?? []) push({ kind: "termini", key: `m-${t.id}`, dia: madridDayKey(new Date(t.data)), t });
    // Dins del dia: terminis per hora, després targetes per prioritat
    for (const [k, list] of Array.from(map.entries())) {
      map.set(k, list.sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === "termini" ? -1 : 1;
        if (a.kind === "termini" && b.kind === "termini") return a.t.data.localeCompare(b.t.data);
        const ta = (a as Extract<Element, { kind: "tasca" }>).t;
        const tb = (b as Extract<Element, { kind: "tasca" }>).t;
        return Number(ta.completada) - Number(tb.completada) || PRIORITAT_META[tb.prioritat].pes - PRIORITAT_META[ta.prioritat].pes;
      }));
    }
    return map;
  }, [visibles, terminis, ambTerminis]);

  function shiftMonth(delta: number) {
    const m = month + delta;
    const y = year + Math.floor((m - 1) / 12);
    setYear(y);
    setMonth(((m - 1) % 12 + 12) % 12 + 1);
    setSelectedDay(null);
  }

  function upsertTermini(t: Termini) {
    setTerminis((prev) => {
      const list = (prev ?? []).filter((x) => x.id !== t.id);
      list.push(t);
      return list.sort((a, b) => a.data.localeCompare(b.data));
    });
    setDetail((d) => (d && d.id === t.id ? t : d));
  }

  function toggleOrigen(o: OrigenTasca) {
    setOrigens((prev) => {
      const next = new Set(prev);
      if (next.has(o)) next.delete(o); else next.add(o);
      return next;
    });
  }

  const grid = monthGrid(year, month);
  const mesPrefix = `${year}-${String(month).padStart(2, "0")}`;
  const listDays = Array.from(byDay.keys()).filter((k) => k.startsWith(mesPrefix)).sort();
  const dayItems = selectedDay ? byDay.get(selectedDay) ?? [] : [];
  const carregant = tasques === null || (ambTerminis && terminis === null);

  const obre = (e: Element) => (e.kind === "termini" ? setDetail(e.t) : router.push(e.t.href));

  return (
    <div className="space-y-16 max-w-[1100px]">
      <div className="flex flex-wrap items-end gap-12">
        <div className="space-y-4 flex-1 min-w-[220px]">
          <h1 className="text-[24px] font-bold text-text-primary tracking-tight leading-none">La meva agenda</h1>
          <p className="text-[12px] text-text-secondary">
            Les targetes que tens assignades als taulers dels municipis, del Parlament i del Jovent, per data límit. Es creen i s&apos;editen al seu tauler.{" "}
            <Link href="/intervencions?view=calendari" className="text-brand hover:underline">Calendari d&apos;intervencions</Link>
          </p>
        </div>
        {ambTerminis && canCreateTermini && (
          <button type="button" className={btn.secondary} onClick={() => setForm({ termini: null, day: selectedDay })}>
            <Plus size={14} /> Nou termini
          </button>
        )}
      </div>

      {/* Barra: mes + vista */}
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

      {/* Filtres: origen de les targetes, completades i capa de terminis */}
      <div className="flex flex-wrap items-center gap-6">
        {ORIGENS.map((o) => {
          const active = origens.has(o);
          const info = ORIGEN_INFO[o];
          return (
            <button
              key={o} type="button" onClick={() => toggleOrigen(o)} aria-pressed={active}
              className={`inline-flex items-center gap-6 px-10 py-4 rounded-pill border text-[12px] transition-colors ${
                active ? "border-transparent text-white" : "border-border text-text-secondary bg-surface hover:border-text-tertiary"
              }`}
              style={active ? { backgroundColor: info.color } : undefined}
            >
              <span className="w-[8px] h-[8px] rounded-full" style={{ backgroundColor: active ? "#fff" : info.color }} />
              {info.label}
              <span className="tabular-nums opacity-80">{comptes[o]}</span>
            </button>
          );
        })}
        <span className="flex-1" />
        <label className="inline-flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer select-none">
          <input type="checkbox" checked={ambCompletades} onChange={(e) => setAmbCompletades(e.target.checked)} className="accent-[var(--brand)]" />
          Completades
        </label>
        <label className="inline-flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer select-none">
          <input type="checkbox" checked={ambTerminis} onChange={(e) => setAmbTerminis(e.target.checked)} className="accent-[var(--brand)]" />
          Terminis parlamentaris
        </label>
      </div>

      {vencudes.length > 0 && (
        <div className="flex flex-wrap items-center gap-8 px-12 py-8 rounded-card border border-rose-200 bg-rose-50 text-rose-800 text-[12px]" role="status">
          <AlertTriangle size={14} className="shrink-0" aria-hidden />
          <span className="font-semibold">{vencudes.length === 1 ? "1 targeta vençuda" : `${vencudes.length} targetes vençudes`}:</span>
          {vencudes.slice(0, 4).map((t) => (
            <Link key={t.id} href={t.href} className="underline underline-offset-2 hover:text-rose-950 truncate max-w-[220px]" title={t.titol}>
              {t.clau} {t.titol}
            </Link>
          ))}
          {vencudes.length > 4 && <span>i {vencudes.length - 4} més</span>}
        </div>
      )}

      {carregant ? (
        <p className="text-[12px] text-text-tertiary inline-flex items-center gap-6"><Loader2 size={12} className="animate-spin" /> Carregant…</p>
      ) : vista === "mes" ? (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-16">
          <div className="bg-surface border border-border rounded-card p-8 sm:p-12 shadow-card min-w-0">
            <div className="grid grid-cols-7 mb-6">
              {DAYS_CA.map((d) => <div key={d} className="text-center text-[11px] font-bold text-text-tertiary tracking-widest uppercase py-4">{d}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-2">
              {grid.map((key, i) => {
                if (!key) return <div key={`e-${i}`} className="min-h-[56px] sm:min-h-[92px]" />;
                const dayEls = byDay.get(key) ?? [];
                const selected = selectedDay === key;
                const isToday = key === todayKey;
                return (
                  <div
                    key={key}
                    role="button"
                    tabIndex={0}
                    aria-label={`${Number(key.slice(8))} ${MONTHS_CA[month - 1]}: ${dayEls.length} elements`}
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
                      {dayEls.slice(0, 4).map((e) => (
                        <span key={e.key} className="w-[6px] h-[6px] rounded-full" style={{ backgroundColor: colorDe(e) }} />
                      ))}
                    </div>
                    <div className="hidden sm:block space-y-2 mt-2">
                      {dayEls.slice(0, 3).map((e) => (
                        <button
                          key={e.key}
                          type="button"
                          onClick={(ev) => { ev.stopPropagation(); obre(e); }}
                          className={`block w-full truncate text-left text-[11px] leading-tight px-4 py-2 rounded-[4px] text-white hover:opacity-90 ${
                            e.kind === "tasca" && e.t.completada ? "opacity-50 line-through" : ""
                          }`}
                          style={{ backgroundColor: colorDe(e) }}
                          title={titolDe(e)}
                        >
                          {e.kind === "termini" ? `${formatTerminiTime(new Date(e.t.data))} ${e.t.titol}` : `${e.t.clau} ${e.t.titol}`}
                        </button>
                      ))}
                      {dayEls.length > 3 && <p className="text-[10px] text-text-tertiary px-4">+{dayEls.length - 3} més</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-8 min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-widest text-text-tertiary">
              {selectedDay ? formatTerminiDate(new Date(`${selectedDay}T12:00:00Z`)) : "Selecciona un dia"}
            </p>
            {selectedDay && (dayItems.length ? (
              dayItems.map((e) => <ElementRow key={e.key} e={e} onOpenTermini={setDetail} />)
            ) : (
              <p className="text-[13px] text-text-tertiary">Res per a aquest dia.</p>
            ))}
            {selectedDay && ambTerminis && canCreateTermini && (
              <button type="button" className={`${btn.ghost} !text-[12px]`} onClick={() => setForm({ termini: null, day: selectedDay })}>
                <Plus size={13} /> Afegir un termini aquest dia
              </button>
            )}
            <SenseData tasques={senseData} />
          </div>
        </div>
      ) : listDays.length === 0 && senseData.length === 0 ? (
        <EmptyState
          icon={<CalendarClock size={22} />}
          title="Res aquest mes"
          description={(tasques ?? []).length ? "Canvia de mes o revisa els filtres." : "Quan algú t'assigni una targeta en un tauler, apareixerà aquí."}
        />
      ) : (
        <div className="space-y-16">
          {listDays.map((k) => (
            <section key={k} className="space-y-6">
              <p className={`text-[11px] font-bold uppercase tracking-widest ${k === todayKey ? "text-brand" : "text-text-tertiary"}`}>
                {formatTerminiDate(new Date(`${k}T12:00:00Z`))}{k === todayKey ? " · avui" : ""}
              </p>
              {(byDay.get(k) ?? []).map((e) => <ElementRow key={e.key} e={e} onOpenTermini={setDetail} />)}
            </section>
          ))}
          <SenseData tasques={senseData} />
        </div>
      )}

      {detail && !form && (
        <TerminiDetailSheet
          termini={detail}
          onClose={closeDetail}
          onChanged={upsertTermini}
          onEdit={() => setForm({ termini: detail, day: null })}
          onDeleted={(id) => { setTerminis((prev) => (prev ?? []).filter((x) => x.id !== id)); closeDetail(); }}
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
            if (p.year === year && p.month === month) upsertTermini(t); else loadTerminis();
            setDetail(t);
          }}
        />
      )}
    </div>
  );
}

function colorDe(e: Element): string {
  return e.kind === "termini" ? TERMINI_TIPUS_INFO[e.t.tipus]?.color ?? COLOR_TERMINI : ORIGEN_INFO[e.t.origen].color;
}

function titolDe(e: Element): string {
  return e.kind === "termini"
    ? `${formatTerminiTime(new Date(e.t.data))} · ${e.t.titol}`
    : `${e.t.clau} · ${e.t.titol} (${e.t.tauler} · ${e.t.columna})`;
}

function ElementRow({ e, onOpenTermini }: { e: Element; onOpenTermini: (t: Termini) => void }) {
  return e.kind === "tasca" ? <TascaRow t={e.t} /> : <TerminiRow t={e.t} onOpen={() => onOpenTermini(e.t)} />;
}

function TascaRow({ t }: { t: TascaAgendaDTO }) {
  const info = ORIGEN_INFO[t.origen];
  const prio = PRIORITAT_META[t.prioritat];
  return (
    <Link
      href={t.href}
      className={`w-full text-left flex items-stretch gap-10 bg-surface border border-border rounded-card shadow-card hover:border-text-tertiary transition-colors overflow-hidden ${t.completada ? "opacity-60" : ""}`}
    >
      <span className="w-[4px] shrink-0" style={{ backgroundColor: info.color }} />
      <span className="flex-1 min-w-0 py-10 pr-12">
        <span className="flex flex-wrap items-center gap-6 mb-4">
          <span className="text-[11px] font-bold text-text-secondary tabular-nums">{t.clau}</span>
          <span className="text-[11px] font-semibold truncate max-w-[160px]" style={{ color: info.color }}>{t.tauler}</span>
          <span className={`text-[10px] font-semibold px-6 py-[1px] rounded-pill ${prio.badge}`}>{prio.label}</span>
        </span>
        <span className={`block text-[13px] font-medium text-text-primary truncate ${t.completada ? "line-through" : ""}`}>{t.titol}</span>
        <span className="flex items-center gap-8 mt-2 text-[11px] text-text-tertiary">
          {t.completada && <CheckCircle2 size={11} className="text-emerald-600" aria-label="Completada" />}
          <span>{t.columna}</span>
          {t.sprint && <span className="truncate">· {t.sprint}</span>}
        </span>
      </span>
    </Link>
  );
}

function SenseData({ tasques }: { tasques: TascaAgendaDTO[] }) {
  if (!tasques.length) return null;
  return (
    <section className="space-y-6 pt-8">
      <p className="text-[10px] font-bold uppercase tracking-widest text-text-tertiary inline-flex items-center gap-6">
        <CalendarOff size={12} aria-hidden /> Sense data límit · {tasques.length}
      </p>
      {tasques.map((t) => <TascaRow key={t.id} t={t} />)}
    </section>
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
