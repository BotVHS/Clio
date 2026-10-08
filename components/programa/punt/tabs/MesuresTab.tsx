"use client";

/**
 * Pestanya "Mesures i propostes": resum econòmic i de calendari, taula
 * agrupada per estat amb edició en línia, accions massives i panell lateral.
 */

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle, Check, ChevronDown, ChevronRight, Lightbulb, ListChecks, MessageSquare, MessageSquareQuote, Plus, Star, XCircle, Lock,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { TIPUS_CATALEG, TIPUS_COST, formatEuros, importMesura } from "@/lib/programa/tipus";
import { ELEMENT_ESTATS, PRIORITATS, PRIORITAT_LABEL, type ElementEstatT, type PrioritatT } from "@/lib/programa/constants";
import type { ElementDTO } from "@/lib/programa/types";
import { ELEMENT_ESTAT_CFG, EmptyState, OrigenBadge, PRIORITAT_CFG } from "../../ui";
import { ErrorBox, IABoto, ListSkeleton, LockHint, ds, labelOpcio, useElementEditor } from "../shared";
import { MesuraDrawer } from "../MesuraDrawer";
import { missatgeError, usePuntCtx } from "../PuntContext";
import { ordenaPerOrdre } from "./FitxaTab";

const GRUPS: { estat: ElementEstatT; label: string }[] = [
  { estat: "ACCEPTAT", label: "Acceptades" },
  { estat: "EN_CURS", label: "En estudi" },
  { estat: "PENDENT", label: "Proposades" },
  { estat: "DESCARTAT", label: "Descartades" },
];

const VIAB = [
  ["juridica", "Jurídica"],
  ["tecnica", "Tècnica"],
  ["economica", "Econòmica"],
  ["politica", "Política"],
] as const;

const VIAB_COLOR: Record<string, string> = { ALTA: "bg-green-500", MITJANA: "bg-amber-400", BAIXA: "bg-red-500" };
const VIAB_LABEL: Record<string, string> = { ALTA: "alta", MITJANA: "mitjana", BAIXA: "baixa" };

function Viabilitat({ m }: { m: ElementDTO }) {
  const desc = VIAB.map(([k, l]) => `${l}: ${VIAB_LABEL[ds(m, `viabilitat.${k}`) ?? ""] ?? "sense valorar"}`).join(" · ");
  return (
    <span className="inline-flex items-center gap-3" title={desc} aria-label={`Viabilitat — ${desc}`} role="img">
      {VIAB.map(([k]) => {
        const v = ds(m, `viabilitat.${k}`);
        return <span key={k} className={`w-[8px] h-[8px] rounded-full ${v ? VIAB_COLOR[v] : "bg-border"}`} aria-hidden />;
      })}
    </span>
  );
}

function cost(m: ElementDTO): { text: string; tipus: string | null } {
  const c = importMesura(m.dades);
  const tipus = labelOpcio(TIPUS_COST, c.tipus);
  if (c.tipus === "SENSE_COST") return { text: "Sense cost", tipus: null };
  if (!c.max && !c.min) return { text: "—", tipus };
  const t = c.min !== c.max ? `${formatEuros(c.min)}–${formatEuros(c.max)}` : formatEuros(c.max);
  return { text: `${t}${c.anual ? "/any" : ""}`, tipus };
}

function termini(m: ElementDTO): string {
  const a = ds(m, "calendari.anyInici"), b = ds(m, "calendari.anyFi");
  if (!a) return "—";
  return b && b !== a ? `Any ${a}–${b}` : `Any ${a}`;
}

function teCostICalendari(m: ElementDTO): boolean {
  const c = importMesura(m.dades);
  return (c.tipus === "SENSE_COST" || c.max > 0 || c.min > 0) && !!ds(m, "calendari.anyInici");
}

function Resum({ mesures }: { mesures: ElementDTO[] }) {
  const vives = mesures.filter((m) => m.estat !== "DESCARTAT");
  const acc = mesures.filter((m) => m.estat === "ACCEPTAT");
  let invMin = 0, invMax = 0, despMin = 0, despMax = 0;
  for (const m of acc) {
    const c = importMesura(m.dades);
    if (c.tipus === "INGRES" || c.tipus === "ESTALVI" || c.tipus === "SENSE_COST") continue;
    if (c.anual || c.tipus === "DESPESA_CORRENT") { despMin += c.min; despMax += c.max; }
    else { invMin += c.min; invMax += c.max; }
  }
  const perAny = [1, 2, 3, 4].map((a) => acc.filter((m) => Number(ds(m, "calendari.anyInici")) === a).length);
  const maxAny = Math.max(1, ...perAny);
  const sense = acc.filter((m) => !teCostICalendari(m)).length;
  const rang = (a: number, b: number) => (a === b ? formatEuros(b) : `${formatEuros(a)}–${formatEuros(b)}`);
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-5 gap-10">
      <Stat label="Mesures" valor={String(vives.length)} sub={`${acc.length} acceptades`} />
      <Stat label="Inversió" valor={invMax ? rang(invMin, invMax) : "—"} sub="acceptades, cost únic" />
      <Stat label="Despesa anual" valor={despMax ? rang(despMin, despMax) : "—"} sub="acceptades, recurrent" />
      <div className="bg-surface border border-border rounded-card p-12 shadow-card">
        <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">Calendari (inici)</p>
        <div className="flex items-end gap-6 h-[38px] mt-6" role="img" aria-label={`Mesures acceptades per any d'inici: ${perAny.map((n, i) => `any ${i + 1}: ${n}`).join(", ")}`}>
          {perAny.map((n, i) => (
            <div key={i} className="flex-1 flex flex-col items-center gap-2">
              <div className="w-full bg-slate-100 rounded-[3px] flex items-end h-[26px]">
                <div className="w-full bg-slate-600 rounded-[3px]" style={{ height: `${(n / maxAny) * 100}%`, minHeight: n ? 3 : 0 }} />
              </div>
              <span className="text-[9px] text-text-tertiary tabular-nums">A{i + 1}·{n}</span>
            </div>
          ))}
        </div>
      </div>
      <div className={`border rounded-card p-12 shadow-card ${sense ? "bg-amber-50 border-amber-200" : "bg-surface border-border"}`}>
        <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">Sense cost/calendari</p>
        <p className={`text-[20px] font-bold tabular-nums mt-2 ${sense ? "text-amber-700" : "text-text-primary"}`}>{sense}</p>
        <p className="text-[11px] text-text-secondary flex items-center gap-4">{sense ? <><AlertTriangle size={10} aria-hidden />Cal completar-les</> : "Totes completes"}</p>
      </div>
    </div>
  );
}

function Stat({ label, valor, sub }: { label: string; valor: string; sub: string }) {
  return (
    <div className="bg-surface border border-border rounded-card p-12 shadow-card min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">{label}</p>
      <p className="text-[16px] font-bold text-text-primary tabular-nums mt-2 leading-tight break-words" title={valor}>{valor}</p>
      <p className="text-[11px] text-text-secondary">{sub}</p>
    </div>
  );
}

const SELECT_MINI = "text-[11px] font-semibold rounded-pill border px-6 py-[2px] cursor-pointer disabled:cursor-default appearance-none focus:outline-none focus:ring-2 focus:ring-brand/20";

function OrigenLink({ m, elementsPerId }: { m: ElementDTO; elementsPerId: Map<string, ElementDTO> }) {
  const { anarA } = usePuntCtx();
  if (!m.parentId) return null;
  const p = elementsPerId.get(m.parentId);
  if (!p) return null;
  const I = p.tipus === "IDEA" ? Lightbulb : MessageSquareQuote;
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); anarA(p.tipus === "IDEA" ? "idees" : "escolta"); }} className="inline-flex items-center gap-3 text-[10px] text-text-tertiary hover:text-brand" title={p.titol}>
      <I size={10} aria-hidden />origen: {p.tipus === "IDEA" ? "idea" : "demanda"}
    </button>
  );
}

export function MesuresTab() {
  const { punt, elementsDe, elements, elementsLoading, elementsError, refetchElements, potCrear, potModificar, potEditar, mut, patchElements, anarA, esBloquejat } = usePuntCtx();
  const { success, error } = useToast();
  const editor = useElementEditor();
  const sp = useSearchParams();
  const obertaId = sp.get("mesura");
  const [plegats, setPlegats] = useState<Record<string, boolean>>({ DESCARTAT: true });
  const [sel, setSel] = useState<string[]>([]);
  const [bulkLoading, setBulkLoading] = useState(false);

  const mesures = useMemo(() => ordenaPerOrdre(elementsDe("MESURA")), [elementsDe]);
  const elementsPerId = useMemo(() => new Map(elements.map((e) => [e.id, e])), [elements]);
  const numeracio = useMemo(() => {
    const m = new Map<string, string>();
    mesures.filter((x) => x.estat !== "DESCARTAT").forEach((x, i) => m.set(x.id, `${punt.codi ? `${punt.codi}.` : ""}${i + 1}`));
    return m;
  }, [mesures, punt.codi]);
  const oberta = obertaId ? mesures.find((m) => m.id === obertaId) ?? null : null;
  const bloquejat = esBloquejat("MESURA");

  useEffect(() => { setSel((s) => s.filter((id) => mesures.some((m) => m.id === id))); }, [mesures]);

  const obre = (m: ElementDTO) => anarA("mesures", { mesura: m.id });
  const tanca = () => anarA("mesures", { mesura: null });

  const canvia = (m: ElementDTO, camp: "estat" | "prioritat", valor: string | null) => {
    const rollback = patchElements((els) => els.map((e) => (e.id === m.id ? { ...e, [camp]: valor } as ElementDTO : e)));
    mut.actualitzar.mutate({ id: m.id, [camp]: valor }, {
      onError: (e) => { rollback(); error(missatgeError(e, "No s'ha pogut desar")); },
    });
  };

  const massiu = async (estat: ElementEstatT) => {
    setBulkLoading(true);
    const ids = sel.slice();
    const rollback = patchElements((els) => els.map((e) => (ids.includes(e.id) ? { ...e, estat } : e)));
    const res = await Promise.allSettled(ids.map((id) => mut.actualitzar.mutateAsync({ id, estat })));
    const ko = res.filter((r) => r.status === "rejected").length;
    setBulkLoading(false);
    if (ko === ids.length) { rollback(); error("No s'ha pogut actualitzar cap mesura"); return; }
    if (ko) error(`${ko} mesures no s'han pogut actualitzar`);
    success(`${ids.length - ko} mesures ${estat === "ACCEPTAT" ? "acceptades" : "descartades"}`);
    setSel([]);
  };

  const toggleSel = (id: string, v: boolean) => setSel((s) => (v ? [...s, id] : s.filter((x) => x !== id)));

  if (elementsLoading) return <div className="space-y-14"><ListSkeleton rows={1} /><ListSkeleton rows={4} /></div>;
  if (elementsError) return <ErrorBox onRetry={refetchElements} />;

  return (
    <div className="space-y-14">
      <Resum mesures={mesures} />

      <div className="flex items-center gap-8 flex-wrap">
        {potCrear("MESURA") && <Button size="sm" onClick={() => editor.obrir("MESURA")}><Plus size={12} aria-hidden />Nova mesura</Button>}
        {!bloquejat && <IABoto operacio="suggerir_mesures" label="Suggerir mesures" />}
        {bloquejat && <LockHint />}
        <div className="flex-1" />
        {sel.length > 0 && (
          <div className="flex items-center gap-6 bg-brand-light border border-brand/20 rounded-small px-10 py-4" role="toolbar" aria-label="Accions sobre la selecció">
            <span className="text-[12px] font-semibold text-brand">{sel.length} seleccionades</span>
            <Button size="sm" variant="secondary" onClick={() => massiu("ACCEPTAT")} loading={bulkLoading}><Check size={12} aria-hidden />Acceptar</Button>
            <Button size="sm" variant="danger" onClick={() => massiu("DESCARTAT")} disabled={bulkLoading}><XCircle size={12} aria-hidden />Descartar</Button>
            <Button size="sm" variant="ghost" onClick={() => setSel([])}>Cancel·lar</Button>
          </div>
        )}
      </div>

      {mesures.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="Encara no hi ha mesures"
          action={
            <div className="flex gap-8 flex-wrap justify-center">
              {potCrear("MESURA") && <Button size="sm" variant="dashed" onClick={() => editor.obrir("MESURA")}><Plus size={12} aria-hidden />Proposar una mesura</Button>}
              <IABoto operacio="suggerir_mesures" label="Que la IA en suggereixi" />
            </div>
          }
        >
          Les mesures són els compromisos concrets del programa. També pots convertir idees de la pluja d&apos;idees o demandes veïnals en mesures.
        </EmptyState>
      ) : (
        GRUPS.map((g) => {
          const items = mesures.filter((m) => m.estat === g.estat);
          if (!items.length) return null;
          const plegat = !!plegats[g.estat];
          const totsSel = items.every((m) => sel.includes(m.id));
          return (
            <Card key={g.estat} className="p-0 overflow-hidden">
              <div className="flex items-center gap-8 px-14 py-10 border-b border-border bg-background/60">
                <button type="button" onClick={() => setPlegats((p) => ({ ...p, [g.estat]: !plegat }))} className="flex items-center gap-6 text-[13px] font-bold text-text-primary" aria-expanded={!plegat}>
                  {plegat ? <ChevronRight size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
                  {g.label}
                  <span className="text-[10px] font-semibold tabular-nums text-text-tertiary bg-surface border border-border px-7 py-[1px] rounded-pill">{items.length}</span>
                </button>
              </div>
              {!plegat && (
                <>
                  {/* Taula (md+) */}
                  <div className="hidden 2xl:block overflow-x-auto">
                    <table className="w-full text-[12px]">
                      <thead className="text-[10px] uppercase tracking-wider text-text-tertiary">
                        <tr className="border-b border-border">
                          <th className="w-[32px] px-10 py-7">
                            {potEditar && !bloquejat && <input type="checkbox" className="accent-[#0f4c81]" checked={totsSel} aria-label={`Seleccionar totes (${g.label})`}
                              onChange={(e) => setSel((s) => (e.target.checked ? Array.from(new Set([...s, ...items.map((m) => m.id)])) : s.filter((id) => !items.some((m) => m.id === id))))} />}
                          </th>
                          <th className="text-left font-semibold px-6 py-7 w-[44px]">#</th>
                          <th className="text-left font-semibold px-6 py-7">Mesura</th>
                          <th className="text-left font-semibold px-6 py-7">Prioritat</th>
                          <th className="text-left font-semibold px-6 py-7">Cost</th>
                          <th className="text-left font-semibold px-6 py-7">Termini</th>
                          <th className="text-left font-semibold px-6 py-7" title="Jurídica · Tècnica · Econòmica · Política">Viab.</th>
                          <th className="text-left font-semibold px-6 py-7">Estat</th>
                          <th className="px-10 py-7 w-[40px]"><span className="sr-only">Comentaris</span><MessageSquare size={11} aria-hidden /></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {items.map((m) => {
                          const c = cost(m);
                          const editable = potModificar(m);
                          return (
                            <tr key={m.id} onClick={() => obre(m)} className={`cursor-pointer hover:bg-background/70 ${sel.includes(m.id) ? "bg-brand-light/40" : ""}`}>
                              <td className="px-10 py-9 align-top" onClick={(e) => e.stopPropagation()}>
                                {potEditar && !bloquejat && <input type="checkbox" className="accent-[#0f4c81]" checked={sel.includes(m.id)} onChange={(e) => toggleSel(m.id, e.target.checked)} aria-label={`Seleccionar ${m.titol}`} />}
                              </td>
                              <td className="px-6 py-9 align-top font-mono text-[11px] text-text-tertiary whitespace-nowrap">{numeracio.get(m.id) ?? "—"}</td>
                              <td className="px-6 py-9 align-top max-w-[420px]">
                                <div className="flex items-start gap-4">
                                  {ds(m, "destacada") === "true" && <Star size={12} className="text-amber-500 fill-amber-400 mt-[2px] flex-shrink-0" aria-label="Compromís estrella" />}
                                  <p className="font-semibold text-text-primary leading-snug">{m.titol}</p>
                                </div>
                                {m.contingut && <p className="text-[11px] text-text-secondary truncate mt-2">{m.contingut}</p>}
                                <div className="flex items-center gap-6 mt-3">
                                  <OrigenBadge origen={m.origen} detall={m.origenDetall} />
                                  <OrigenLink m={m} elementsPerId={elementsPerId} />
                                </div>
                              </td>
                              <td className="px-6 py-9 align-top" onClick={(e) => e.stopPropagation()}>
                                <select
                                  aria-label="Prioritat"
                                  disabled={!editable}
                                  value={m.prioritat ?? ""}
                                  onChange={(e) => canvia(m, "prioritat", e.target.value || null)}
                                  className={`${SELECT_MINI} ${m.prioritat ? PRIORITAT_CFG[m.prioritat as PrioritatT].color : "text-text-tertiary bg-background border-border"}`}
                                >
                                  <option value="">—</option>
                                  {PRIORITATS.map((p) => <option key={p} value={p}>{PRIORITAT_LABEL[p]}</option>)}
                                </select>
                              </td>
                              <td className="px-6 py-9 align-top whitespace-nowrap">
                                <p className="tabular-nums text-text-primary">{c.text}</p>
                                {c.tipus && <p className="text-[10px] text-text-tertiary">{c.tipus}</p>}
                              </td>
                              <td className="px-6 py-9 align-top whitespace-nowrap text-text-secondary">{termini(m)}</td>
                              <td className="px-6 py-9 align-top"><Viabilitat m={m} /></td>
                              <td className="px-6 py-9 align-top" onClick={(e) => e.stopPropagation()}>
                                <span className="inline-flex items-center gap-3">
                                  <select
                                    aria-label="Estat"
                                    disabled={!editable}
                                    value={m.estat}
                                    onChange={(e) => canvia(m, "estat", e.target.value)}
                                    className={`${SELECT_MINI} ${ELEMENT_ESTAT_CFG[m.estat]}`}
                                  >
                                    {ELEMENT_ESTATS.map((s) => <option key={s} value={s}>{TIPUS_CATALEG.MESURA.estats[s]}</option>)}
                                  </select>
                                  {bloquejat && <Lock size={10} className="text-text-tertiary" aria-label="Bloquejat" />}
                                </span>
                              </td>
                              <td className="px-10 py-9 align-top text-[11px] text-text-tertiary tabular-nums">{m.comentaris || ""}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {/* Targetes (mòbil) */}
                  <ul className="2xl:hidden divide-y divide-border">
                    {items.map((m) => {
                      const c = cost(m);
                      return (
                        <li key={m.id} className="px-14 py-12 flex gap-10 cursor-pointer hover:bg-background transition-colors" onClick={() => obre(m)}>
                          {potEditar && !bloquejat && (
                            <input type="checkbox" className="accent-[#0f4c81] mt-[3px]" checked={sel.includes(m.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => toggleSel(m.id, e.target.checked)} aria-label={`Seleccionar ${m.titol}`} />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold text-text-primary leading-snug">
                              <span className="font-mono text-[11px] text-text-tertiary mr-4">{numeracio.get(m.id)}</span>
                              {ds(m, "destacada") === "true" && <Star size={11} className="inline text-amber-500 fill-amber-400 mr-2" aria-label="Compromís estrella" />}
                              {m.titol}
                            </p>
                            <div className="flex items-center gap-8 mt-4 flex-wrap text-[11px] text-text-secondary">
                              {m.prioritat && <span className={`text-[10px] font-semibold rounded-pill border px-6 ${PRIORITAT_CFG[m.prioritat].color}`}>{PRIORITAT_LABEL[m.prioritat]}</span>}
                              <span className="tabular-nums">{c.text}</span>
                              <span>{termini(m)}</span>
                              <Viabilitat m={m} />
                              <OrigenBadge origen={m.origen} />
                              {m.comentaris > 0 && <span className="inline-flex items-center gap-2"><MessageSquare size={10} aria-hidden />{m.comentaris}</span>}
                            </div>
                          </div>
                          <ChevronRight size={14} className="text-text-tertiary mt-[3px]" aria-hidden />
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </Card>
          );
        })
      )}

      <MesuraDrawer mesura={oberta} onClose={tanca} />
      {editor.modal}
    </div>
  );
}
