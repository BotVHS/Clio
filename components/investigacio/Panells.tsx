"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw, X } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, ICON_BTN, Segmented } from "@/components/organigrama/editor/controls";
import { useToast } from "@/components/ui/Toast";
import { centralitat, consellersComuns, senyalsDeRisc, type Graf, type NodeGraf } from "@/lib/investigacio/graf";
import { api } from "./api";
import { setEstat } from "./estat-graf";

function Capcalera({ titol, onTanca, children }: { titol: string; onTanca: () => void; children?: React.ReactNode }) {
  return (
    <div className="sticky top-0 z-10 bg-surface border-b border-border px-16 h-[48px] flex items-center gap-8">
      <h2 className="text-[14px] font-semibold text-text-primary flex-1">{titol}</h2>
      {children}
      <button type="button" className={ICON_BTN} onClick={onTanca} aria-label="Tanca"><X size={16} /></button>
    </div>
  );
}

const destaca = (ids: string[]) => setEstat({ destacats: new Set(ids) });
const netejaDestacat = () => setEstat({ destacats: new Set() });

// ─── Duplicats ────────────────────────────────────────────────────────────────

interface Sugg {
  id: string;
  puntuacio: number;
  motius: string[];
  a: { id: string; nom: string; slug: string; tipus: string };
  b: { id: string; nom: string; slug: string; tipus: string };
}

export function PanellDuplicats({ investigacioId, canEdit, graf, onTanca, onCanvi, onEnfoca }: {
  investigacioId: string; canEdit: boolean; graf: Graf; onTanca: () => void; onCanvi: () => Promise<unknown>; onEnfoca: (entitatId: string) => void;
}) {
  const toast = useToast();
  const [llista, setLlista] = useState<Sugg[] | null>(null);
  const [recalculant, setRecalculant] = useState(false);
  const carrega = useCallback(async () => setLlista(await api<Sugg[]>(`/${investigacioId}/duplicats`)), [investigacioId]);
  useEffect(() => { carrega().catch(() => setLlista([])); }, [carrega]);
  const fusionats = graf.nodes.filter((n) => n.variants.length > 1);
  const nodeDe = (entitatId: string) => graf.nodes.find((n) => n.entitatIds.includes(entitatId));

  const decideix = async (s: Sugg, fusionar: boolean) => {
    await api(`/${investigacioId}/duplicats`, { body: fusionar ? { accio: "fusiona", entitatIds: [s.a.id, s.b.id] } : { accio: "rebutja", suggerimentId: s.id } });
    setLlista((l) => l?.filter((x) => x.id !== s.id) ?? null);
    if (fusionar) await onCanvi();
  };

  return (
    <div onMouseLeave={netejaDestacat}>
      <Capcalera titol="Duplicats" onTanca={onTanca}>
        {canEdit && (
          <button type="button" className={ICON_BTN} title="Torna a buscar duplicats" aria-label="Torna a buscar duplicats" disabled={recalculant} onClick={async () => {
            setRecalculant(true);
            try {
              const r = await api<{ fusions: number; suggeriments: number }>(`/${investigacioId}/duplicats`, { body: { accio: "recalcula" } });
              toast.success(`${r.fusions} fusions automàtiques · ${r.suggeriments} suggeriments nous`);
              await Promise.all([carrega(), onCanvi()]);
            } finally {
              setRecalculant(false);
            }
          }}>{recalculant ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}</button>
        )}
      </Capcalera>
      <div className="p-16 space-y-16">
        <p className="text-[12px] text-text-secondary">
          Clio fusiona automàticament les persones amb les mateixes paraules en un altre ordre («Codina Satorras Elisabet» / «Elisabet Codina Satorras») i les variants del nom
          (Elisabet / Elisabeth, Josep / José…) quan comparteixen empreses. La resta queden aquí per revisar.
        </p>
        <div className="space-y-8">
          <h3 className="text-[11px] font-semibold uppercase text-text-tertiary">Pendents de revisar</h3>
          {llista === null && <Loader2 size={16} className="animate-spin text-text-tertiary" />}
          {llista?.length === 0 && <p className="text-[12px] text-text-tertiary">No hi ha duplicats pendents.</p>}
          {llista?.map((s) => (
            <div key={s.id} className="rounded-small border border-border p-10 space-y-6"
              onMouseEnter={() => destaca([nodeDe(s.a.id)?.id, nodeDe(s.b.id)?.id].filter((x): x is string => !!x))}>
              <div className="flex items-center gap-6 text-[12px]">
                <button type="button" className="font-medium text-text-primary hover:underline truncate" onClick={() => onEnfoca(s.a.id)}>{s.a.nom}</button>
                <span className="text-text-tertiary">↔</span>
                <button type="button" className="font-medium text-text-primary hover:underline truncate" onClick={() => onEnfoca(s.b.id)}>{s.b.nom}</button>
              </div>
              <div className="flex items-center gap-6">
                <span className={`h-[18px] px-6 rounded-pill text-[10px] font-semibold flex items-center ${s.puntuacio >= 0.92 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{s.puntuacio >= 0.92 ? "Alta" : "Mitjana"} · {Math.round(s.puntuacio * 100)} %</span>
                <span className="text-[11px] text-text-tertiary truncate">{s.motius.join(" · ")}</span>
              </div>
              {canEdit && (
                <div className="flex gap-6">
                  <button type="button" className={`${BTN_PRIMARY} h-[26px] text-[12px]`} onClick={() => decideix(s, true)}>Fusiona</button>
                  <button type="button" className={`${BTN_SECONDARY} h-[26px] text-[12px]`} onClick={() => decideix(s, false)}>No és la mateixa</button>
                </div>
              )}
            </div>
          ))}
        </div>
        {fusionats.length > 0 && (
          <div className="space-y-6">
            <h3 className="text-[11px] font-semibold uppercase text-text-tertiary">Identitats fusionades ({fusionats.length})</h3>
            {fusionats.map((n) => (
              <button key={n.id} type="button" className="w-full text-left rounded-small px-8 py-6 hover:bg-background" onMouseEnter={() => destaca([n.id])} onClick={() => onEnfoca(n.entitatIds[0])}>
                <p className="text-[12px] font-medium text-text-primary truncate">{n.nom}</p>
                <p className="text-[11px] text-text-tertiary truncate">{n.variants.join(" · ")}</p>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Anàlisi ──────────────────────────────────────────────────────────────────

type Pestanya = "senyals" | "centrals" | "comuns" | "cami";

export function PanellAnalisi({ graf, onTanca, onEnfoca, onCami }: { graf: Graf; onTanca: () => void; onEnfoca: (nodeId: string) => void; onCami: (a: NodeGraf, b: NodeGraf) => void }) {
  const [p, setP] = useState<Pestanya>("senyals");
  const perId = useMemo(() => new Map(graf.nodes.map((n) => [n.id, n])), [graf]);
  const senyals = useMemo(() => (p === "senyals" ? senyalsDeRisc(graf) : []), [graf, p]);
  const centrals = useMemo(() => (p === "centrals" ? centralitat(graf).slice(0, 30) : []), [graf, p]);
  const comuns = useMemo(() => (p === "comuns" ? consellersComuns(graf, { minComuns: 2, limit: 50 }) : []), [graf, p]);
  const maxInt = centrals[0]?.intermediacio || 1;
  const [a, setA] = useState<string>("");
  const [b, setB] = useState<string>("");
  const opcions = useMemo(() => [...graf.nodes].sort((x, y) => x.nom.localeCompare(y.nom)), [graf]);

  return (
    <div onMouseLeave={netejaDestacat}>
      <Capcalera titol="Anàlisi" onTanca={onTanca} />
      <div className="p-16 space-y-14">
        <Segmented value={p} onChange={setP} size="sm" options={[{ value: "senyals", label: "Senyals" }, { value: "centrals", label: "Centrals" }, { value: "comuns", label: "Comuns" }, { value: "cami", label: "Camí" }]} />

        {p === "senyals" && (
          <div className="space-y-8">
            <p className="text-[11px] text-text-tertiary">Indicis que mereixen una mirada; no són proves de res.</p>
            {!senyals.length && <p className="text-[12px] text-text-tertiary">Cap senyal amb les dades actuals. Descarregar les fitxes d&apos;empresa (domicili, capital) n&apos;afegeix més.</p>}
            {senyals.map((s, i) => (
              <button key={i} type="button" className="w-full text-left rounded-small border border-border p-10 hover:bg-background space-y-4" onMouseEnter={() => destaca(s.nodes)} onClick={() => onEnfoca(s.nodes[0])}>
                <div className="flex items-start gap-6">
                  <AlertTriangle size={14} className={`shrink-0 mt-1 ${s.gravetat === 3 ? "text-red-600" : s.gravetat === 2 ? "text-amber-600" : "text-text-tertiary"}`} />
                  <p className="text-[12px] font-medium text-text-primary">{s.titol}</p>
                </div>
                <p className="text-[11px] text-text-secondary line-clamp-3 pl-20">{s.detall}</p>
              </button>
            ))}
          </div>
        )}

        {p === "centrals" && (
          <div className="space-y-4">
            <p className="text-[11px] text-text-tertiary">Ordenats per intermediació: quant fan de pont entre parts del graf.</p>
            {centrals.map((c) => {
              const n = perId.get(c.id)!;
              return (
                <button key={c.id} type="button" className="w-full text-left px-6 py-4 rounded-small hover:bg-background group" onMouseEnter={() => destaca([c.id])} onClick={() => onEnfoca(c.id)}>
                  <div className="flex items-center gap-6 text-[12px]">
                    <span className="w-[8px] h-[8px] rounded-full shrink-0" style={{ background: n.tipus === "EMPRESA" ? "#f59e0b" : "#0f4c81" }} />
                    <span className="flex-1 truncate text-text-primary">{n.nom}</span>
                    <span className="text-[11px] text-text-tertiary tabular-nums">{c.grau}</span>
                  </div>
                  <div className="h-[4px] mt-3 ml-14 rounded-pill bg-brand/15 overflow-hidden">
                    <div className="h-full bg-brand/50 group-hover:bg-brand" style={{ width: `${Math.max(2, (c.intermediacio / maxInt) * 100)}%` }} />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {p === "comuns" && (
          <div className="space-y-8">
            <p className="text-[11px] text-text-tertiary">Parells d&apos;empreses que comparteixen administradors o càrrecs.</p>
            {!comuns.length && <p className="text-[12px] text-text-tertiary">Cap parell d&apos;empreses amb dos o més càrrecs en comú.</p>}
            {comuns.map((c) => (
              <button key={`${c.a}|${c.b}`} type="button" className="w-full text-left rounded-small border border-border p-10 hover:bg-background space-y-4"
                onMouseEnter={() => destaca([c.a, c.b, ...c.comuns.map((x) => x.id)])} onClick={() => onEnfoca(c.a)}>
                <p className="text-[12px] font-medium text-text-primary">{perId.get(c.a)?.nom} ↔ {perId.get(c.b)?.nom}</p>
                <p className="text-[11px] text-text-secondary">{c.comuns.length} en comú: {c.comuns.slice(0, 6).map((x) => x.nom).join(", ")}{c.comuns.length > 6 ? "…" : ""}</p>
              </button>
            ))}
          </div>
        )}

        {p === "cami" && (
          <div className="space-y-10">
            <p className="text-[11px] text-text-tertiary">Com es connecten dues entitats? També podeu fer clic dret sobre un node → «Camí més curt fins a…».</p>
            {[["Des de", a, setA], ["Fins a", b, setB]].map(([label, v, set]) => (
              <label key={label as string} className="block space-y-4">
                <span className="text-[12px] text-text-secondary">{label as string}</span>
                <select className="h-[32px] w-full rounded-small border border-border bg-surface px-8 text-[12px]" value={v as string} onChange={(e) => (set as (x: string) => void)(e.target.value)}>
                  <option value="">Tria una entitat…</option>
                  {opcions.map((n) => <option key={n.id} value={n.id}>{n.nom}</option>)}
                </select>
              </label>
            ))}
            <button type="button" className={BTN_PRIMARY} disabled={!a || !b || a === b} onClick={() => onCami(perId.get(a)!, perId.get(b)!)}>Troba el camí</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Llistes de referència ────────────────────────────────────────────────────

interface Coincidencia {
  entitat: { id: string; nom: string; tipus: string };
  llista: { id: string; nom: string; tipus: string };
  element: { nom: string; cif: string | null; detall: string | null; organisme: string | null; importEur: number | null; desde: string | null; fins: string | null };
  metode: string;
  puntuacio: number;
}

export function PanellLlistes({ investigacioId, canEdit, onTanca, onCanvi, onEnfoca }: { investigacioId: string; canEdit: boolean; onTanca: () => void; onCanvi: () => Promise<unknown>; onEnfoca: (entitatId: string) => void }) {
  const toast = useToast();
  const [res, setRes] = useState<Coincidencia[] | null>(null);
  const carrega = useCallback(async () => setRes(await api<Coincidencia[]>(`/${investigacioId}/llistes`)), [investigacioId]);
  useEffect(() => { carrega().catch(() => setRes([])); }, [carrega]);
  const METODES: Record<string, string> = { CIF: "Mateix CIF", NOM: "Mateix nom", NOM_EXACTE: "Mateix nom", VARIANT: "Variant del nom", SEMBLANT: "Nom semblant" };
  return (
    <div>
      <Capcalera titol="Encreuament amb llistes" onTanca={onTanca} />
      <div className="p-16 space-y-12">
        <p className="text-[12px] text-text-secondary">Persones del graf que coincideixen amb càrrecs públics i empreses que coincideixen amb adjudicataris (llistes de la pàgina d&apos;investigacions).</p>
        {res === null && <Loader2 size={16} className="animate-spin text-text-tertiary" />}
        {res?.length === 0 && <p className="text-[12px] text-text-tertiary">Cap coincidència. Importa llistes des de «Llistes de referència» a la pàgina d&apos;investigacions.</p>}
        {canEdit && !!res?.length && (
          <button type="button" className={BTN_SECONDARY} onClick={async () => {
            const r = await api<{ marcades: number }>(`/${investigacioId}/llistes`, { body: {} });
            toast.success(`${r.marcades} entitats marcades`);
            await onCanvi();
          }}>Marca les coincidències segures</button>
        )}
        {res?.map((c, i) => (
          <button key={i} type="button" className="w-full text-left rounded-small border border-border p-10 hover:bg-background space-y-2" onClick={() => onEnfoca(c.entitat.id)}>
            <p className="text-[12px] font-medium text-text-primary">{c.entitat.nom}</p>
            <p className="text-[11px] text-text-secondary">
              ↔ {c.element.nom}{c.element.detall ? ` · ${c.element.detall}` : ""}{c.element.organisme ? ` · ${c.element.organisme}` : ""}
              {c.element.importEur ? ` · ${c.element.importEur.toLocaleString("ca-ES")} €` : ""}
            </p>
            <p className="text-[10px] text-text-tertiary">{c.llista.nom} · {METODES[c.metode] ?? c.metode} · {Math.round(c.puntuacio * 100)} %</p>
          </button>
        ))}
      </div>
    </div>
  );
}
