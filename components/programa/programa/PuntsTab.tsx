"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown, ArrowUp, Columns3, FolderInput, LayoutGrid, Layers, List, Plus, Search, SearchX, X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useOrdenarPunts } from "@/lib/hooks-programa";
import {
  PRIORITATS, PRIORITAT_LABEL, PUNT_ESTATS, PUNT_ESTAT_LABEL, type PuntEstatT, type PrioritatT,
} from "@/lib/programa/constants";
import type { EixDTO, PuntResum } from "@/lib/programa/types";
import {
  Avatar, EixDot, EmptyState, EstatPuntChip, PrioritatChip, ProgressBar, SectionHeader, Segmented, esCampEditable, fa, PUNT_ESTAT_CFG,
} from "../ui";
import { INPUT_SM, SkeletonGrid, missatgeError, useRutesPrograma } from "./shared";
import { CodiChip, DataLimitChip, PuntCard } from "./PuntCard";
import type { ProgramaCtx } from "./ProgramaWorkspace";

type Vista = "graella" | "llista" | "kanban";
const KANBAN: PuntEstatT[] = ["ESBORRANY", "EN_DESENVOLUPAMENT", "EN_REVISIO", "APROVAT"];

interface Grup { eix: EixDTO | null; punts: PuntResum[] }

const ordena = (a: PuntResum, b: PuntResum) => a.ordre - b.ordre || a.codi.localeCompare(b.codi, "ca", { numeric: true });

export function PuntsTab({ ctx }: { ctx: ProgramaCtx }) {
  const { programa, punts, puntsLoading, eixos, params, setParams, obrirNouPunt } = ctx;
  const cap = programa.capacitats;
  const toast = useToast();
  const ordenar = useOrdenarPunts(programa.id);
  const searchRef = useRef<HTMLInputElement>(null);

  const fEix = params.get("eix") ?? "";
  const fEstat = (params.get("estat") ?? "") as PuntEstatT | "";
  const fPrio = (params.get("prioritat") ?? "") as PrioritatT | "";
  const fResp = params.get("resp") ?? "";
  const vista = ((params.get("vista") as Vista | null) ?? "graella") as Vista;
  const mostrarDescartats = params.get("descartats") === "1" || fEstat === "DESCARTAT";
  const qUrl = params.get("q") ?? "";
  const [q, setQ] = useState(qUrl);

  // Sincronitza la cerca amb la URL (amb retard)
  useEffect(() => {
    if (q.trim() === qUrl) return;
    const t = setTimeout(() => setParams({ q: q.trim() || null }), 300);
    return () => clearTimeout(t);
  }, [q, qUrl, setParams]);

  // Drecera "/" = cercar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || esCampEditable(e.target) || document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const responsables = useMemo(() => {
    const m = new Map<string, string>();
    punts.forEach((p) => { if (p.responsable) m.set(p.responsable.id, p.responsable.name); });
    return Array.from(m.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "ca"));
  }, [punts]);

  const filtrats = useMemo(() => {
    const qq = qUrl.trim().toLowerCase();
    return punts.filter((p) => {
      if (!mostrarDescartats && p.estat === "DESCARTAT") return false;
      if (fEstat && p.estat !== fEstat) return false;
      if (fPrio && p.prioritat !== fPrio) return false;
      if (fEix && (fEix === "sense" ? p.eixId !== null : p.eixId !== fEix)) return false;
      if (fResp && (fResp === "cap" ? p.responsable !== null : p.responsable?.id !== fResp)) return false;
      if (qq && !`${p.codi} ${p.titol} ${p.resum ?? ""}`.toLowerCase().includes(qq)) return false;
      return true;
    });
  }, [punts, mostrarDescartats, fEstat, fPrio, fEix, fResp, qUrl]);

  const filtresActius = !!(qUrl || fEstat || fPrio || fEix || fResp);

  const grups: Grup[] = useMemo(() => {
    const out: Grup[] = eixos.map((e) => ({ eix: e, punts: filtrats.filter((p) => p.eixId === e.id).sort(ordena) }));
    const sense = filtrats.filter((p) => !p.eixId || !eixos.some((e) => e.id === p.eixId)).sort(ordena);
    out.push({ eix: null, punts: sense });
    // Sense filtres es mostren també els eixos buits (per poder-hi afegir punts)
    return out.filter((g) => g.punts.length > 0 || (!filtresActius && g.eix !== null));
  }, [eixos, filtrats, filtresActius]);

  const potReordenar = cap.editar && !filtresActius && vista === "graella";

  const netejar = () => { setQ(""); setParams({ q: null, estat: null, prioritat: null, eix: null, resp: null }); };

  // ─── Reordenació ───────────────────────────────────────────────────
  const tots = (eixId: string | null) => punts.filter((p) => (eixId ? p.eixId === eixId : !p.eixId || !eixos.some((e) => e.id === p.eixId))).sort(ordena);

  const desa = async (items: { id: string; eixId: string | null; ordre: number }[], ok: string) => {
    try {
      await ordenar.mutateAsync(items);
      toast.success(ok);
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut reordenar"));
    }
  };

  const moure = (p: PuntResum, dir: -1 | 1) => {
    const llista = tots(p.eixId);
    const i = llista.findIndex((x) => x.id === p.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= llista.length) return;
    const nova = llista.slice();
    nova[i] = llista[j];
    nova[j] = llista[i];
    desa(nova.map((x, idx) => ({ id: x.id, eixId: x.eixId, ordre: idx })), "Ordre actualitzat");
  };

  const moureAEix = (p: PuntResum, eixId: string | null) => {
    if ((p.eixId ?? null) === eixId) return;
    const origen = tots(p.eixId).filter((x) => x.id !== p.id);
    const desti = tots(eixId).concat(p);
    const items = origen.map((x, idx) => ({ id: x.id, eixId: x.eixId, ordre: idx })).concat(desti.map((x, idx) => ({ id: x.id, eixId, ordre: idx })));
    const nom = eixId ? eixos.find((e) => e.id === eixId)?.nom : "Sense eix";
    desa(items, `Punt ${p.codi} mogut a «${nom}»`);
  };

  if (puntsLoading) return <SkeletonGrid n={6} />;

  const descartats = punts.filter((p) => p.estat === "DESCARTAT").length;

  return (
    <div className="space-y-16">
      {/* ─── Barra d'eines ────────────────────────────────────────────── */}
      <div className="flex flex-col gap-10 bg-surface border border-border rounded-card p-12 shadow-card">
        <div className="flex flex-wrap items-center gap-8">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={13} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" aria-hidden />
            <input
              ref={searchRef}
              type="search"
              aria-label="Cercar punts"
              className={`${INPUT_SM} w-full pl-[30px] pr-[30px] py-7`}
              placeholder="Cerca per codi, títol o resum…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") { setQ(""); (e.target as HTMLInputElement).blur(); } }}
            />
            <kbd className="hidden sm:block absolute right-8 top-1/2 -translate-y-1/2 text-[10px] font-mono text-text-tertiary border border-border rounded px-4 pointer-events-none">/</kbd>
          </div>
          <Segmented<Vista>
            size="xs"
            value={vista}
            onChange={(v) => setParams({ vista: v === "graella" ? null : v })}
            options={[
              { key: "graella", label: "Graella", icon: LayoutGrid },
              { key: "llista", label: "Llista", icon: List },
              { key: "kanban", label: "Kanban", icon: Columns3 },
            ]}
          />
          {cap.editar && (
            <Button size="sm" onClick={() => obrirNouPunt(fEix && fEix !== "sense" ? fEix : null)} title="Nou punt (N)">
              <Plus size={13} aria-hidden /> Nou punt
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-8">
          <select aria-label="Filtrar per eix" className={INPUT_SM} value={fEix} onChange={(e) => setParams({ eix: e.target.value || null })}>
            <option value="">Tots els eixos</option>
            {eixos.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}
            <option value="sense">Sense eix</option>
          </select>
          <select aria-label="Filtrar per estat" className={INPUT_SM} value={fEstat} onChange={(e) => setParams({ estat: e.target.value || null })}>
            <option value="">Tots els estats</option>
            {PUNT_ESTATS.map((e) => <option key={e} value={e}>{PUNT_ESTAT_LABEL[e]}</option>)}
          </select>
          <select aria-label="Filtrar per prioritat" className={INPUT_SM} value={fPrio} onChange={(e) => setParams({ prioritat: e.target.value || null })}>
            <option value="">Totes les prioritats</option>
            {PRIORITATS.map((p) => <option key={p} value={p}>Prioritat {PRIORITAT_LABEL[p].toLowerCase()}</option>)}
          </select>
          <select aria-label="Filtrar per responsable" className={INPUT_SM} value={fResp} onChange={(e) => setParams({ resp: e.target.value || null })}>
            <option value="">Tots els responsables</option>
            {responsables.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            <option value="cap">Sense responsable</option>
          </select>
          {descartats > 0 && fEstat !== "DESCARTAT" && (
            <label className="flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer select-none">
              <input type="checkbox" className="accent-[#0f4c81]" checked={mostrarDescartats} onChange={(e) => setParams({ descartats: e.target.checked ? "1" : null })} />
              Mostrar descartats ({descartats})
            </label>
          )}
          {filtresActius && (
            <button type="button" onClick={netejar} className="flex items-center gap-4 text-[12px] font-medium text-text-secondary hover:text-text-primary px-6 py-4 rounded-small hover:bg-background">
              <X size={12} aria-hidden /> Netejar filtres
            </button>
          )}
          <span className="ml-auto text-[12px] text-text-tertiary tabular-nums">
            {filtrats.length} {filtrats.length === 1 ? "punt" : "punts"}
          </span>
        </div>
      </div>

      {/* ─── Contingut ────────────────────────────────────────────────── */}
      {punts.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="Encara no hi ha cap punt"
          action={cap.editar ? <Button size="sm" onClick={() => obrirNouPunt()}><Plus size={13} /> Crear el primer punt</Button> : undefined}
        >
          Els punts són les propostes temàtiques del programa. Cada punt té la seva fitxa, idees, mesures, escolta i argumentari.
        </EmptyState>
      ) : filtrats.length === 0 ? (
        <EmptyState icon={SearchX} title="Cap punt coincideix amb els filtres" action={<Button variant="secondary" size="sm" onClick={netejar}>Netejar filtres</Button>} />
      ) : vista === "llista" ? (
        <TaulaPunts punts={grups.flatMap((g) => g.punts)} eixos={eixos} programaId={programa.id} />
      ) : vista === "kanban" ? (
        <Kanban punts={filtrats} programaId={programa.id} eixos={eixos} />
      ) : (
        <div className="space-y-24">
          {!potReordenar && cap.editar && filtresActius && (
            <p className="text-[11px] text-text-tertiary">Per reordenar els punts, treu els filtres.</p>
          )}
          {grups.map((g) => (
            <section key={g.eix?.id ?? "sense"} className="space-y-12" aria-label={g.eix?.nom ?? "Sense eix"}>
              <div className="flex items-center gap-8">
              <EixDot color={g.eix?.color} size={10} />
              <div className="flex-1 min-w-0">
              <SectionHeader title={g.eix?.nom ?? "Sense eix"} count={g.punts.length}>
                {cap.editar && g.eix && (
                  <button type="button" onClick={() => obrirNouPunt(g.eix!.id)} className="text-[11px] font-medium text-text-tertiary hover:text-brand flex items-center gap-4" aria-label={`Nou punt a ${g.eix.nom}`}>
                    <Plus size={11} aria-hidden /> Punt
                  </button>
                )}
              </SectionHeader>
              </div>
              </div>
              {g.eix?.descripcio && <p className="text-[12px] text-text-tertiary -mt-6 pl-[18px]">{g.eix.descripcio}</p>}
              {g.punts.length === 0 ? (
                <p className="text-[12px] text-text-tertiary border border-dashed border-border rounded-card px-14 py-12">Encara no hi ha punts en aquest eix.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-12">
                  {g.punts.map((p, i) => (
                    <div key={p.id} className="relative group/card">
                      <PuntCard punt={p} programaId={programa.id} />
                      {potReordenar && (
                        <div className="absolute top-10 right-10 flex items-center gap-2 bg-surface/95 border border-border rounded-small shadow-card p-[2px] opacity-0 group-hover/card:opacity-100 focus-within:opacity-100 transition-opacity">
                          <button type="button" disabled={i === 0 || ordenar.isPending} onClick={() => moure(p, -1)} className="p-4 rounded text-text-tertiary hover:text-text-primary hover:bg-background disabled:opacity-30" aria-label={`Pujar ${p.codi}`} title="Pujar">
                            <ArrowUp size={12} />
                          </button>
                          <button type="button" disabled={i === g.punts.length - 1 || ordenar.isPending} onClick={() => moure(p, 1)} className="p-4 rounded text-text-tertiary hover:text-text-primary hover:bg-background disabled:opacity-30" aria-label={`Baixar ${p.codi}`} title="Baixar">
                            <ArrowDown size={12} />
                          </button>
                          <label className="relative p-4 rounded text-text-tertiary hover:text-text-primary hover:bg-background cursor-pointer" title="Moure a l'eix…">
                            <FolderInput size={12} aria-hidden />
                            <span className="sr-only">Moure {p.codi} a l&apos;eix</span>
                            <select
                              className="absolute inset-0 opacity-0 cursor-pointer"
                              value=""
                              disabled={ordenar.isPending}
                              onChange={(e) => moureAEix(p, e.target.value === "__sense" ? null : e.target.value)}
                            >
                              <option value="" disabled>Moure a l&apos;eix…</option>
                              {eixos.filter((e) => e.id !== p.eixId).map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}
                              {p.eixId && <option value="__sense">Sense eix</option>}
                            </select>
                          </label>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Vista llista ────────────────────────────────────────────────────────────

function TaulaPunts({ punts, eixos, programaId }: { punts: PuntResum[]; eixos: EixDTO[]; programaId: string }) {
  const rutes = useRutesPrograma();
  const eixMap = new Map(eixos.map((e) => [e.id, e]));
  return (
    <div className="bg-surface border border-border rounded-card shadow-card overflow-x-auto">
      <table className="w-full text-[12px] min-w-[860px]">
        <thead>
          <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-text-tertiary border-b border-border bg-background/60">
            <th scope="col" className="px-12 py-9 w-[64px]">Codi</th>
            <th scope="col" className="px-12 py-9">Punt</th>
            <th scope="col" className="px-12 py-9">Eix</th>
            <th scope="col" className="px-12 py-9">Estat</th>
            <th scope="col" className="px-12 py-9">Prioritat</th>
            <th scope="col" className="px-12 py-9">Responsable</th>
            <th scope="col" className="px-12 py-9 w-[120px]">Completesa</th>
            <th scope="col" className="px-12 py-9">Límit</th>
            <th scope="col" className="px-12 py-9 text-right">Actualitzat</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {punts.map((p) => {
            const eix = p.eixId ? eixMap.get(p.eixId) : null;
            return (
              <tr key={p.id} className="hover:bg-background transition-colors">
                <td className="px-12 py-9"><CodiChip codi={p.codi} /></td>
                <td className="px-12 py-9 max-w-[320px]">
                  <Link href={rutes.punt(programaId, p.id)} className="font-semibold text-text-primary hover:text-brand line-clamp-1">{p.titol}</Link>
                  {p.comptadors.pendentsRevisio > 0 && <span className="text-[10px] text-violet-700 font-semibold">{p.comptadors.pendentsRevisio} per revisar</span>}
                </td>
                <td className="px-12 py-9">
                  <span className="flex items-center gap-6 text-text-secondary whitespace-nowrap"><EixDot color={eix?.color} />{eix?.nom ?? "Sense eix"}</span>
                </td>
                <td className="px-12 py-9"><EstatPuntChip estat={p.estat} /></td>
                <td className="px-12 py-9"><PrioritatChip prioritat={p.prioritat} curt /></td>
                <td className="px-12 py-9">
                  {p.responsable ? (
                    <span className="flex items-center gap-6 whitespace-nowrap"><Avatar nom={p.responsable.name} size={18} />{p.responsable.name}</span>
                  ) : <span className="text-text-tertiary">—</span>}
                </td>
                <td className="px-12 py-9">
                  <div className="flex items-center gap-6">
                    <ProgressBar value={p.completesa} className="w-[60px]" />
                    <span className="tabular-nums text-text-secondary">{p.completesa}%</span>
                  </div>
                </td>
                <td className="px-12 py-9"><DataLimitChip punt={p} />{!p.dataLimit && <span className="text-text-tertiary">—</span>}</td>
                <td className="px-12 py-9 text-right text-text-tertiary whitespace-nowrap">{fa(p.updatedAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Vista kanban (només lectura) ────────────────────────────────────────────

function Kanban({ punts, programaId, eixos }: { punts: PuntResum[]; programaId: string; eixos: EixDTO[] }) {
  const ordreEix = new Map(eixos.map((e, i) => [e.id, i]));
  const descartats = punts.filter((p) => p.estat === "DESCARTAT").length;
  return (
    <div className="space-y-8">
      <div className="flex gap-12 overflow-x-auto pb-8 -mx-4 px-4 snap-x">
        {KANBAN.map((estat) => {
          const col = punts
            .filter((p) => p.estat === estat)
            .sort((a, b) => (ordreEix.get(a.eixId ?? "") ?? 999) - (ordreEix.get(b.eixId ?? "") ?? 999) || ordena(a, b));
          const I = PUNT_ESTAT_CFG[estat].icon;
          return (
            <section key={estat} className="flex-shrink-0 w-[280px] lg:flex-1 lg:min-w-[240px] snap-start bg-background border border-border rounded-card flex flex-col max-h-[70vh]" aria-label={`${PUNT_ESTAT_LABEL[estat]}: ${col.length}`}>
              <header className="flex items-center gap-8 px-12 py-10 border-b border-border">
                <span className={`w-[20px] h-[20px] rounded-small flex items-center justify-center text-white ${PUNT_ESTAT_CFG[estat].tile}`}><I size={11} aria-hidden /></span>
                <h3 className="text-[12px] font-semibold text-text-primary">{PUNT_ESTAT_LABEL[estat]}</h3>
                <span className="ml-auto text-[10px] font-semibold tabular-nums text-text-tertiary bg-surface border border-border px-7 py-[1px] rounded-pill">{col.length}</span>
              </header>
              <div className="p-8 space-y-8 overflow-y-auto">
                {col.length === 0 ? (
                  <p className="text-[11px] text-text-tertiary text-center border border-dashed border-border rounded-small py-16">Cap punt</p>
                ) : (
                  col.map((p) => <PuntCard key={p.id} punt={p} programaId={programaId} compacte />)
                )}
              </div>
            </section>
          );
        })}
      </div>
      <p className="text-[11px] text-text-tertiary">
        Els canvis d&apos;estat es fan des de la pàgina de cada punt, on es comproven els requisits i els permisos.
        {descartats > 0 && ` Els ${descartats} punts descartats no es mostren en aquesta vista.`}
      </p>
    </div>
  );
}
