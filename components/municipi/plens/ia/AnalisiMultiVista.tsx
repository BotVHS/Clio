"use client";

/**
 * Presentació de l'anàlisi transversal de diversos plens (fase 2): resum,
 * matriu de coincidències de vot (mapa de calor), aliances, temes prioritaris
 * per grup, cronologia i la resta de llistes obertes (títol, descripció i
 * referències a grups, regidors i plens resoltes a noms).
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle, ListChecks, ArrowLeftRight, CalendarDays, Flame, GitCompareArrows, Handshake, History, Layers, ListOrdered, MessageSquareQuote,
  RefreshCcw, Repeat, Target, TrendingUp, UserRound, Vote,
} from "lucide-react";
import type { AnalisiMulti } from "@/lib/municipi-plens-ia";
import { GrupRef, LlistaLimitada, PleRef, RegidorRef, Seccio, TipusBadge, dataCurta, etiquetaCls, nomGrup, titolPle, useRefs } from "./comu";
import { colorDeGrup, grupPerClau } from "../regidors-ui";

type ItemMulti = AnalisiMulti["aliances"][number];
type ClauItems =
  | "aliances"
  | "sintoniaGovernOposicio"
  | "evolucioPosicionament"
  | "canvisVot"
  | "propostesRecuperades"
  | "evolucioDiscurs"
  | "canvisDiscurs"
  | "evolucioConfrontacio"
  | "temesRecurrents"
  | "canvisPrioritats"
  | "seguimentCompromisos"
  | "regidorsActius";

const LLISTES: Array<{ k: ClauItems; titol: string; icon: React.ReactNode }> = [
  { k: "aliances", titol: "Aliances", icon: <Handshake size={14} /> },
  { k: "sintoniaGovernOposicio", titol: "Sintonia govern-oposició", icon: <ArrowLeftRight size={14} /> },
  { k: "evolucioPosicionament", titol: "Evolució del posicionament", icon: <TrendingUp size={14} /> },
  { k: "canvisVot", titol: "Canvis de vot", icon: <Repeat size={14} /> },
  { k: "propostesRecuperades", titol: "Propostes rebutjades i aprovades després", icon: <RefreshCcw size={14} /> },
  { k: "evolucioDiscurs", titol: "Evolució del discurs", icon: <MessageSquareQuote size={14} /> },
  { k: "canvisDiscurs", titol: "Canvis de discurs", icon: <GitCompareArrows size={14} /> },
  { k: "evolucioConfrontacio", titol: "Evolució de la confrontació", icon: <Flame size={14} /> },
  { k: "temesRecurrents", titol: "Temes recurrents", icon: <History size={14} /> },
  { k: "canvisPrioritats", titol: "Canvis de prioritats", icon: <Target size={14} /> },
  { k: "seguimentCompromisos", titol: "Seguiment dels compromisos", icon: <ListChecks size={14} /> },
  { k: "regidorsActius", titol: "Regidors més actius", icon: <UserRound size={14} /> },
];

const OBERTES_INICI = ["mx-coincidencies", "mx-aliances", "mx-temes", "mx-cronologia"];

export function AnalisiMultiVista({ analisi }: { analisi: AnalisiMulti }) {
  const { plens } = useRefs();
  const a = analisi;
  const [obertes, setObertes] = useState<Set<string>>(() => new Set(OBERTES_INICI));
  const commuta = (id: string) =>
    setObertes((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const periode = useMemo(() => {
    const dates = a.pleIds
      .map((id) => plens?.get(id)?.dataPle)
      .filter((d): d is string => !!d)
      .sort();
    return dates.length ? { de: dates[0], fins: dates[dates.length - 1] } : null;
  }, [a.pleIds, plens]);

  return (
    <div className="space-y-12">
      <section aria-labelledby="mx-resum-t" className="bg-surface border border-border rounded-card shadow-card px-14 py-12">
        <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
          <h3 id="mx-resum-t" className={etiquetaCls}>
            Resum
          </h3>
          <span className="inline-flex items-center gap-4 text-[11px] text-text-secondary">
            <Layers size={12} className="text-text-tertiary" aria-hidden /> {a.pleIds.length} plens analitzats
            {periode && (
              <>
                {" "}
                · {dataCurta(periode.de)} – {dataCurta(periode.fins)}
              </>
            )}
          </span>
        </div>
        <p className="mt-6 text-[13px] leading-relaxed text-text-primary whitespace-pre-line break-words max-w-[75ch]">{a.resum}</p>
        <PlensConsiderats ids={a.pleIds} />
      </section>

      {a.limitacions.length > 0 && (
        <div role="note" className="rounded-small border border-amber-200 bg-amber-50 px-12 py-10">
          <p className="flex items-center gap-6 text-[12px] font-semibold text-amber-800">
            <AlertTriangle size={13} aria-hidden /> Limitacions indicades per la IA
          </p>
          <ul className="mt-6 space-y-3 list-disc pl-18 text-[12px] text-amber-900 leading-relaxed">
            {a.limitacions.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      )}

      {a.coincidenciesVot.length > 0 && (
        <Seccio id="mx-coincidencies" titol="Coincidència de vot entre grups" icon={<Vote size={14} />} obert={obertes.has("mx-coincidencies")} onToggle={() => commuta("mx-coincidencies")}>
          <MatriuCoincidencies items={a.coincidenciesVot} />
        </Seccio>
      )}

      {LLISTES.slice(0, 2).map((l) =>
        a[l.k].length ? (
          <Seccio key={l.k} id={`mx-${l.k}`} titol={l.titol} n={a[l.k].length} icon={l.icon} obert={obertes.has(`mx-${l.k}`)} onToggle={() => commuta(`mx-${l.k}`)}>
            <Items items={a[l.k]} />
          </Seccio>
        ) : null,
      )}

      {a.temesPrioritaris.length > 0 && (
        <Seccio id="mx-temes" titol="Temes prioritaris per grup" n={a.temesPrioritaris.length} icon={<ListOrdered size={14} />} obert={obertes.has("mx-temes")} onToggle={() => commuta("mx-temes")}>
          <TemesPrioritaris items={a.temesPrioritaris} />
        </Seccio>
      )}

      {a.cronologia.length > 0 && (
        <Seccio id="mx-cronologia" titol="Cronologia" n={a.cronologia.length} icon={<CalendarDays size={14} />} obert={obertes.has("mx-cronologia")} onToggle={() => commuta("mx-cronologia")}>
          <Cronologia items={a.cronologia} />
        </Seccio>
      )}

      {LLISTES.slice(2).map((l) =>
        a[l.k].length ? (
          <Seccio key={l.k} id={`mx-${l.k}`} titol={l.titol} n={a[l.k].length} icon={l.icon} obert={obertes.has(`mx-${l.k}`)} onToggle={() => commuta(`mx-${l.k}`)}>
            <Items items={a[l.k]} />
          </Seccio>
        ) : null,
      )}
    </div>
  );
}

function PlensConsiderats({ ids }: { ids: string[] }) {
  const [obert, setObert] = useState(false);
  return (
    <div className="mt-8">
      <button
        type="button"
        onClick={() => setObert((o) => !o)}
        aria-expanded={obert}
        className="min-h-[32px] text-[12px] font-medium text-text-secondary underline underline-offset-2 hover:text-text-primary"
      >
        {obert ? "Amaga els plens" : "Mostra els plens analitzats"}
      </button>
      {obert && (
        <ul className="mt-6 flex flex-wrap gap-4">
          {ids.map((id) => (
            <li key={id}>
              <PleRef id={id} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── Matriu de coincidències ─────────────────────────────────────────────────

function MatriuCoincidencies({ items }: { items: AnalisiMulti["coincidenciesVot"] }) {
  const refs = useRefs();
  const { grups, cel, parelles } = useMemo(() => {
    const ids = new Set<string>();
    const cel = new Map<string, { percent: number; n: number }>();
    for (const c of items) {
      ids.add(c.grupA);
      ids.add(c.grupB);
      cel.set(`${c.grupA}|${c.grupB}`, { percent: c.percent, n: c.n });
      if (!cel.has(`${c.grupB}|${c.grupA}`)) cel.set(`${c.grupB}|${c.grupA}`, { percent: c.percent, n: c.n });
    }
    const grups = Array.from(ids).sort((a, b) => (grupPerClau(a, refs.index)?.ordre ?? 999) - (grupPerClau(b, refs.index)?.ordre ?? 999));
    const parelles = [...items].filter((c) => c.grupA !== c.grupB).sort((a, b) => b.percent - a.percent);
    return { grups, cel, parelles };
  }, [items, refs.index]);

  const fons = (p: number) => `rgba(15, 76, 129, ${(0.06 + (p / 100) * 0.84).toFixed(2)})`;

  return (
    <div className="space-y-12">
      <div className="overflow-x-auto -mx-14 px-14">
        <table className="border-separate border-spacing-[3px] text-[11px]">
          <caption className="sr-only">Percentatge de votacions en què cada parella de grups ha votat el mateix</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 bg-surface z-10" />
              {grups.map((g) => (
                <th key={g} scope="col" className="px-4 pb-4 font-semibold text-text-secondary align-bottom">
                  <span className="inline-flex flex-col items-center gap-3 min-w-[44px]">
                    <span className="w-[10px] h-[10px] rounded-[3px]" style={{ backgroundColor: colorDeGrup(grupPerClau(g, refs.index)) }} aria-hidden />
                    <span className="max-w-[72px] truncate">{nomGrup(refs, g)}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grups.map((fila) => (
              <tr key={fila}>
                <th scope="row" className="sticky left-0 bg-surface z-10 pr-8 text-left font-semibold text-text-secondary whitespace-nowrap">
                  <span className="inline-flex items-center gap-5">
                    <span className="w-[10px] h-[10px] rounded-[3px]" style={{ backgroundColor: colorDeGrup(grupPerClau(fila, refs.index)) }} aria-hidden />
                    <span className="max-w-[96px] truncate">{nomGrup(refs, fila)}</span>
                  </span>
                </th>
                {grups.map((col) => {
                  if (fila === col) {
                    return (
                      <td key={col} className="w-[48px] h-[40px] rounded-[6px] bg-slate-50 text-center text-text-tertiary">
                        <span aria-label="Mateix grup">—</span>
                      </td>
                    );
                  }
                  const c = cel.get(`${fila}|${col}`);
                  if (!c) {
                    return (
                      <td key={col} className="w-[48px] h-[40px] rounded-[6px] border border-dashed border-border text-center text-text-tertiary">
                        <span aria-label="Sense dades">·</span>
                      </td>
                    );
                  }
                  return (
                    <td
                      key={col}
                      className="w-[48px] h-[40px] rounded-[6px] text-center font-semibold tabular-nums"
                      style={{ backgroundColor: fons(c.percent), color: c.percent > 50 ? "#ffffff" : "#0d1b2a" }}
                      title={`${nomGrup(refs, fila)} i ${nomGrup(refs, col)}: ${Math.round(c.percent)} % de ${c.n} votacions`}
                    >
                      {Math.round(c.percent)}
                      <span className="sr-only"> % ({c.n} votacions)</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-8 text-[10px] text-text-tertiary" aria-hidden>
        <span>0 %</span>
        <span className="h-[8px] w-[140px] rounded-full" style={{ background: `linear-gradient(to right, ${fons(0)}, ${fons(100)})` }} />
        <span>100 % de coincidència</span>
      </div>
      {parelles.length > 0 && (
        <div>
          <p className={etiquetaCls}>Parelles que més coincideixen</p>
          <ol className="mt-6 space-y-4">
            {parelles.slice(0, 5).map((p, i) => (
              <li key={i} className="flex flex-wrap items-center gap-6 text-[12px]">
                <GrupRef id={p.grupA} />
                <span className="text-text-tertiary">i</span>
                <GrupRef id={p.grupB} />
                <span className="ml-auto font-semibold tabular-nums text-text-primary">{Math.round(p.percent)} %</span>
                <span className="text-[11px] tabular-nums text-text-tertiary">{p.n} vot.</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

// ─── Temes prioritaris i cronologia ──────────────────────────────────────────

function TemesPrioritaris({ items }: { items: AnalisiMulti["temesPrioritaris"] }) {
  const refs = useRefs();
  return (
    <ul className="grid grid-cols-1 md:grid-cols-2 gap-8">
      {items.map((t) => (
        <li key={t.grupId} className="rounded-small border border-border p-10" style={{ borderLeftWidth: 3, borderLeftColor: colorDeGrup(grupPerClau(t.grupId, refs.index)) }}>
          <GrupRef id={t.grupId} />
          <ol className="mt-6 space-y-3">
            {t.temes.map((tema, i) => (
              <li key={i} className="flex items-baseline gap-6 text-[12px] text-text-primary">
                <span className="text-[10px] font-bold tabular-nums text-text-tertiary w-[14px] text-right">{i + 1}</span>
                {tema}
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ul>
  );
}

function Cronologia({ items }: { items: AnalisiMulti["cronologia"] }) {
  const ordenats = useMemo(() => [...items].sort((a, b) => a.data.localeCompare(b.data)), [items]);
  return (
    <LlistaLimitada
      items={ordenats}
      max={15}
      as="ol"
      className="relative space-y-12 pl-18 before:absolute before:left-[5px] before:top-4 before:bottom-4 before:w-[2px] before:bg-border"
      render={(c, i) => (
        <li key={i} className="relative">
          <span className="absolute -left-18 top-[5px] w-[12px] h-[12px] rounded-full bg-surface border-2 border-violet-500" aria-hidden />
          <p className="text-[11px] font-semibold tabular-nums text-text-secondary">{dataCurta(c.data) || c.data}</p>
          <p className="mt-2 text-[13px] font-semibold text-text-primary break-words">{c.titol}</p>
          {c.descripcio && <p className="mt-2 text-[12px] text-text-secondary leading-relaxed break-words">{c.descripcio}</p>}
          {c.pleId && (
            <div className="mt-4">
              <PleRef id={c.pleId} />
            </div>
          )}
        </li>
      )}
    />
  );
}

// ─── Ítems genèrics ──────────────────────────────────────────────────────────

function Items({ items }: { items: ItemMulti[] }) {
  return <LlistaLimitada items={items} max={8} className="space-y-10" render={(it, i) => <ItemCard key={i} it={it} />} />;
}

function ItemCard({ it }: { it: ItemMulti }) {
  const [totsPlens, setTotsPlens] = useState(false);
  const pleIds = it.pleIds ?? [];
  const plensVisibles = totsPlens ? pleIds : pleIds.slice(0, 4);
  return (
    <li className="rounded-small border border-border p-10 space-y-6">
      {(it.titol || it.tema) && (
        <div className="flex flex-wrap items-center gap-6">
          {it.titol && <p className="text-[13px] font-semibold text-text-primary break-words">{it.titol}</p>}
          {it.tema && <TipusBadge text={it.tema} />}
        </div>
      )}
      <p className="text-[12px] text-text-primary leading-relaxed whitespace-pre-line break-words">{it.descripcio}</p>
      {((it.grupIds?.length ?? 0) > 0 || (it.regidorIds?.length ?? 0) > 0) && (
        <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
          {it.grupIds?.map((g) => <GrupRef key={g} id={g} />)}
          {it.regidorIds?.map((r) => <RegidorRef key={r} id={r} size={18} />)}
        </div>
      )}
      {it.serie && it.serie.length > 0 && <Serie serie={it.serie} />}
      {pleIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-4">
          {plensVisibles.map((p) => (
            <PleRef key={p} id={p} />
          ))}
          {pleIds.length > 4 && (
            <button type="button" onClick={() => setTotsPlens((v) => !v)} aria-expanded={totsPlens} className="h-[24px] px-8 rounded-pill text-[11px] font-semibold text-text-secondary hover:text-text-primary hover:bg-background">
              {totsPlens ? "Menys" : `+${pleIds.length - 4} plens`}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** Sèrie temporal: mini gràfic de línia (si té valors) i notes per ple. */
function Serie({ serie }: { serie: NonNullable<ItemMulti["serie"]> }) {
  const refs = useRefs();
  const [notes, setNotes] = useState(false);
  const punts = serie.filter((s) => typeof s.valor === "number") as Array<{ pleId: string; valor: number; nota?: string }>;
  const ambNotes = serie.filter((s) => s.nota);
  const W = 300;
  const H = 56;
  let grafic: React.ReactNode = null;
  if (punts.length >= 2) {
    const min = Math.min(...punts.map((p) => p.valor));
    const max = Math.max(...punts.map((p) => p.valor));
    const rang = max - min || 1;
    const xy = punts.map((p, i) => [(i / (punts.length - 1)) * (W - 8) + 4, H - 6 - ((p.valor - min) / rang) * (H - 12)] as const);
    const primer = refs.plens?.get(punts[0].pleId);
    const darrer = refs.plens?.get(punts[punts.length - 1].pleId);
    const fmt = (v: number) => String(Math.round(v * 100) / 100).replace(".", ",");
    grafic = (
      <figure className="rounded-small bg-background px-8 py-6">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="w-full h-[56px]"
          role="img"
          aria-label={`Evolució en ${punts.length} plens: de ${fmt(punts[0].valor)} a ${fmt(punts[punts.length - 1].valor)} (mínim ${fmt(min)}, màxim ${fmt(max)})`}
        >
          <polyline points={xy.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="#0f4c81" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {xy.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={2.5} fill="#0f4c81">
              <title>{`${titolPle(refs.plens?.get(punts[i].pleId))}: ${fmt(punts[i].valor)}${punts[i].nota ? ` — ${punts[i].nota}` : ""}`}</title>
            </circle>
          ))}
        </svg>
        <figcaption className="flex justify-between gap-8 mt-2 text-[10px] text-text-tertiary">
          <span className="truncate">{primer?.dataPle ? dataCurta(primer.dataPle) : ""}</span>
          <span className="truncate">{darrer?.dataPle ? dataCurta(darrer.dataPle) : ""}</span>
        </figcaption>
      </figure>
    );
  }
  return (
    <div className="space-y-6">
      {grafic}
      {ambNotes.length > 0 && (
        <div>
          <button type="button" onClick={() => setNotes((v) => !v)} aria-expanded={notes} className="min-h-[28px] text-[11px] font-semibold text-text-secondary hover:text-text-primary">
            {notes ? "Amaga el detall per ple" : `Detall per ple (${ambNotes.length})`}
          </button>
          {notes && (
            <ul className="mt-4 space-y-4">
              {ambNotes.map((s, i) => (
                <li key={i} className="text-[12px] text-text-secondary">
                  <span className="font-medium text-text-primary">{titolPle(refs.plens?.get(s.pleId))}</span>
                  {typeof s.valor === "number" && <span className="tabular-nums"> · {String(s.valor).replace(".", ",")}</span>}
                  {" — "}
                  {s.nota}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
