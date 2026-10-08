"use client";

/**
 * Modal reutilitzable per executar una operació de l'assistent IA del
 * Programa electoral (punt o programa) en streaming NDJSON.
 *
 * Contracte de `onResultat`:
 *  - resultat amb `text` (esborranys): es crida quan l'usuari prem "Fer servir".
 *  - resultat amb `suggeriments`: es crida després de crear els seleccionats,
 *    amb `{ ...resultat, creats }`.
 *  - `missatgeClau` (operació missatges): "Fer servir com a missatge clau" crida
 *    `onResultat({ missatgeClau })`.
 *  - altres (anàlisis): es crida tan bon punt arriba el resultat (i es mostra
 *    de manera genèrica al modal).
 *
 * La IA proposa i l'equip decideix: res es crea ni es desa sense confirmació.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle, Check, CheckCircle2, Circle, Copy, Loader2, Pencil, RefreshCw, Sparkles, Square, Lightbulb, HelpCircle, ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { executaIA, useApiPrograma, useElementMutacions, useInvalidaPrograma, type CrearElementBody, type IAEvent } from "@/lib/hooks-programa";
import { TIPUS_CATALEG, ANYS_MANDAT, HORITZONS, TIPUS_MISSATGE, importMesura, formatEuros, getPath, type TipusElementT } from "@/lib/programa/tipus";
import { VINCLE_TIPUS_LABEL, type VincleTipusT } from "@/lib/programa/constants";
import type { SuggerimentElement } from "@/lib/programa/ia-contracte";
import type { ElementDTO } from "@/lib/programa/types";
import { CHIP, IconaTipus, MarkdownView, Modal } from "./ui";
import { INPUT } from "./ElementForm";

export interface IAOperacioModalProps {
  open: boolean;
  onClose: () => void;
  ambit: { punt: string } | { programa: string };
  operacio: string;
  params?: Record<string, unknown>;
  titol: string;
  descripcio?: string;
  programaId: string;
  puntId?: string | null;
  onResultat?: (r: Record<string, unknown>) => void;
}

type Fase = "executant" | "fet" | "error";

interface SuggItem {
  s: SuggerimentElement;
  sel: boolean;
  titol: string;
  editant: boolean;
}

export function IAOperacioModal({ open, onClose, ambit, operacio, params, titol, descripcio, programaId, puntId, onResultat }: IAOperacioModalProps) {
  const api = useApiPrograma();
  const { success, error: toastError } = useToast();
  const mut = useElementMutacions(programaId, puntId ?? null);
  const invalida = useInvalidaPrograma();
  const [fase, setFase] = useState<Fase>("executant");
  const [passos, setPassos] = useState<string[]>([]);
  const [resultat, setResultat] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<SuggItem[]>([]);
  const [intent, setIntent] = useState(0);
  const ctrlRef = useRef<AbortController | null>(null);
  const onResultatRef = useRef(onResultat);
  onResultatRef.current = onResultat;

  const ambitKey = "punt" in ambit ? `p:${ambit.punt}` : `g:${ambit.programa}`;
  const paramsKey = JSON.stringify(params ?? {});

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setFase("executant");
    setPassos([]);
    setResultat(null);
    setError(null);
    setItems([]);
    let errorRebut: string | null = null;
    const onEvent = (e: IAEvent) => {
      if (ctrl.signal.aborted) return;
      if (e.type === "step") setPassos((p) => [...p, e.message]);
      if (e.type === "error") errorRebut = e.error;
    };
    const ambitObj = ambitKey.startsWith("p:") ? { punt: ambitKey.slice(2) } : { programa: ambitKey.slice(2) };
    executaIA(api, ambitObj, operacio, JSON.parse(paramsKey) as Record<string, unknown>, onEvent, ctrl.signal)
      .then((r) => {
        if (ctrl.signal.aborted) return;
        if (!r) {
          setError(errorRebut ?? "L'assistent no ha retornat cap resultat");
          setFase("error");
          return;
        }
        setResultat(r);
        setFase("fet");
        const sugg = Array.isArray(r.suggeriments) ? (r.suggeriments as SuggerimentElement[]) : null;
        if (sugg) setItems(sugg.map((s) => ({ s, sel: true, titol: s.titol, editant: false })));
        // Les anàlisis i el processament d'actes es desen al servidor: refresquem
        invalida(programaId, puntId ?? null);
        if (!sugg && typeof r.text !== "string") onResultatRef.current?.(r);
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
        setError(e instanceof Error ? e.message : "Error executant l'assistent");
        setFase("error");
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, open, ambitKey, operacio, paramsKey, intent]);

  const aturar = useCallback(() => {
    ctrlRef.current?.abort();
    onClose();
  }, [onClose]);

  const seleccionats = items.filter((i) => i.sel);

  const afegir = async () => {
    const payload: CrearElementBody[] = seleccionats.map(({ s, titol: t }) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { motiu, refs, ...rest } = s;
      const body: CrearElementBody = { ...rest, titol: t.trim() || s.titol };
      if (!body.puntId && !(body.puntIds && body.puntIds.length) && puntId) body.puntId = puntId;
      return body;
    });
    try {
      const res = await mut.crearLot.mutateAsync({ items: payload, origenIA: operacio });
      const n = res.creats.length;
      if (n) success(`${n} ${n === 1 ? "element afegit" : "elements afegits"} (pendents de revisió)`);
      if (res.errors.length) toastError(`${res.errors.length} no s'han pogut afegir: ${res.errors[0].error}`);
      onResultatRef.current?.({ ...(resultat ?? {}), creats: res.creats as ElementDTO[] });
      if (!res.errors.length) onClose();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'han pogut afegir els elements");
    }
  };

  const text = typeof resultat?.text === "string" ? (resultat.text as string) : null;
  const avisos = Array.isArray(resultat?.avisos) ? (resultat!.avisos as string[]) : [];
  const missatgeClau = typeof resultat?.missatgeClau === "string" ? (resultat.missatgeClau as string) : null;
  const totsSel = items.length > 0 && items.every((i) => i.sel);

  const copiar = async (t: string) => {
    try { await navigator.clipboard.writeText(t); success("Copiat al porta-retalls"); } catch { toastError("No s'ha pogut copiar"); }
  };

  let footer: React.ReactNode;
  if (fase === "executant") {
    footer = <Button variant="secondary" size="sm" onClick={aturar}><Square size={11} aria-hidden />Aturar</Button>;
  } else if (fase === "error") {
    footer = (
      <>
        <Button variant="ghost" size="sm" onClick={onClose}>Tancar</Button>
        <Button size="sm" onClick={() => setIntent((n) => n + 1)}><RefreshCw size={12} aria-hidden />Tornar-ho a provar</Button>
      </>
    );
  } else if (items.length) {
    footer = (
      <>
        <span className="text-[11px] text-text-tertiary mr-auto hidden sm:inline">Quedaran com a pendents de revisió, amb origen IA.</span>
        <Button variant="ghost" size="sm" onClick={onClose}>Descartar</Button>
        <Button size="sm" onClick={afegir} loading={mut.crearLot.isPending} disabled={!seleccionats.length}>
          <Check size={12} aria-hidden />Afegir {seleccionats.length} {seleccionats.length === 1 ? "seleccionat" : "seleccionats"}
        </Button>
      </>
    );
  } else if (text != null) {
    footer = (
      <>
        <Button variant="ghost" size="sm" onClick={onClose}>Descartar</Button>
        <Button variant="secondary" size="sm" onClick={() => copiar(text)}><Copy size={12} aria-hidden />Copiar</Button>
        {onResultat && <Button size="sm" onClick={() => { onResultatRef.current?.(resultat!); onClose(); }}><Check size={12} aria-hidden />Fer servir</Button>}
      </>
    );
  } else {
    footer = <Button size="sm" onClick={onClose}>Tancar</Button>;
  }

  return (
    <Modal open={open} onClose={fase === "executant" ? aturar : onClose} title={titol} subtitle={descripcio} width={720} footer={footer}>
      {fase === "executant" && (
        <div className="space-y-12" aria-live="polite">
          <div className="flex items-center gap-10 bg-violet-50 border border-violet-200 rounded-card px-14 py-12">
            <Loader2 size={15} className="animate-spin text-violet-600 flex-shrink-0" aria-hidden />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-violet-900">L&apos;assistent està treballant…</p>
              <p className="text-[11px] text-violet-700 truncate">{passos[passos.length - 1] ?? "Preparant el context del punt"}</p>
            </div>
          </div>
          {passos.length > 0 && (
            <ol className="space-y-6">
              {passos.map((p, i) => (
                <li key={i} className="flex items-start gap-8 text-[12px] text-text-secondary">
                  {i === passos.length - 1
                    ? <Loader2 size={12} className="animate-spin text-violet-500 mt-[2px] flex-shrink-0" aria-hidden />
                    : <CheckCircle2 size={12} className="text-green-600 mt-[2px] flex-shrink-0" aria-hidden />}
                  <span>{p}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {fase === "error" && (
        <div className="flex items-start gap-10 bg-red-50 border border-red-200 rounded-card px-14 py-12" role="alert">
          <AlertCircle size={15} className="text-red-600 mt-[1px] flex-shrink-0" aria-hidden />
          <div>
            <p className="text-[13px] font-semibold text-red-800">No s&apos;ha pogut completar l&apos;operació</p>
            <p className="text-[12px] text-red-700 mt-2">{error}</p>
          </div>
        </div>
      )}

      {fase === "fet" && resultat && (
        <div className="space-y-14">
          {/* Processar acta: resum i acords desats */}
          {typeof resultat.resum === "string" && Array.isArray(resultat.acords) && (
            <div className="bg-background border border-border rounded-card p-14 space-y-8">
              <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">Resum de l&apos;acta (desat)</p>
              <MarkdownView text={resultat.resum as string} />
              {(resultat.acords as string[]).length > 0 && (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary pt-4">Acords</p>
                  <ul className="list-disc pl-18 text-[12px] text-text-primary space-y-2">
                    {(resultat.acords as string[]).map((a, i) => <li key={i}>{a}</li>)}
                  </ul>
                </>
              )}
            </div>
          )}

          {missatgeClau && (
            <div className="bg-brand-light border border-brand/20 rounded-card p-14 space-y-8">
              <p className="text-[10px] font-bold uppercase tracking-wider text-brand">Missatge clau proposat</p>
              <p className="text-[15px] font-semibold text-text-primary leading-snug">&ldquo;{missatgeClau}&rdquo;</p>
              <div className="flex gap-6">
                <Button size="sm" variant="secondary" onClick={() => copiar(missatgeClau)}><Copy size={11} aria-hidden />Copiar</Button>
                {onResultat && <Button size="sm" onClick={() => { onResultatRef.current?.({ missatgeClau }); success("Missatge clau actualitzat"); }}>Fer servir com a missatge clau</Button>}
              </div>
            </div>
          )}

          {items.length > 0 && (
            <div className="space-y-8">
              <div className="flex items-center gap-8">
                <label className="flex items-center gap-6 text-[12px] font-medium text-text-secondary cursor-pointer">
                  <input type="checkbox" className="accent-[#0f4c81]" checked={totsSel} onChange={(e) => setItems((it) => it.map((x) => ({ ...x, sel: e.target.checked })))} />
                  {items.length} {items.length === 1 ? "suggeriment" : "suggeriments"}
                </label>
                <span className="text-[11px] text-text-tertiary">· {seleccionats.length} seleccionats</span>
              </div>
              <ul className="space-y-8">
                {items.map((it, i) => (
                  <SuggerimentRow key={i} item={it} onChange={(n) => setItems((arr) => arr.map((x, j) => (j === i ? n : x)))} />
                ))}
              </ul>
            </div>
          )}

          {Array.isArray(resultat.suggeriments) && items.length === 0 && (
            <p className="text-[13px] text-text-secondary">L&apos;assistent no ha trobat res nou a proposar amb el context actual.</p>
          )}

          {text != null && (
            <div className="space-y-10">
              {avisos.length > 0 && <Avisos avisos={avisos} />}
              <div className="border border-border rounded-card p-16 bg-surface max-h-[55vh] overflow-y-auto">
                <MarkdownView text={text} />
              </div>
            </div>
          )}

          {!Array.isArray(resultat.suggeriments) && text == null && !missatgeClau && <ResultatGeneric r={resultat} />}
        </div>
      )}
    </Modal>
  );
}

function Avisos({ avisos }: { avisos: string[] }) {
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-card px-14 py-10">
      <p className="text-[11px] font-bold text-amber-800 mb-4">Avisos de l&apos;assistent</p>
      <ul className="list-disc pl-16 text-[12px] text-amber-800 space-y-2">{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
    </div>
  );
}

function dadesClau(s: SuggerimentElement): string[] {
  const d = s.dades ?? {};
  const out: string[] = [];
  const g = (k: string) => {
    const v = getPath(d, k);
    return v == null || v === "" ? null : String(v);
  };
  switch (s.tipus as TipusElementT) {
    case "MESURA": {
      const c = importMesura(d);
      if (c.tipus === "SENSE_COST") out.push("Sense cost");
      else if (c.max) out.push(c.min !== c.max ? `${formatEuros(c.min)}–${formatEuros(c.max)}${c.anual ? "/any" : ""}` : `${formatEuros(c.max)}${c.anual ? "/any" : ""}`);
      const a = g("calendari.anyInici"), b = g("calendari.anyFi");
      if (a) out.push(b && b !== a ? `Any ${a}–${b}` : ANYS_MANDAT.find((x) => x.value === a)?.label ?? `Any ${a}`);
      break;
    }
    case "ARGUMENT": { const r = g("respostaCurta"); if (r) out.push(`Resposta curta: ${r}`); break; }
    case "OBJECTIU": { const h = g("horitzo"); if (h) out.push(HORITZONS.find((x) => x.value === h)?.label ?? h); break; }
    case "INDICADOR": { const lb = g("liniaBase"), m = g("meta"); if (m) out.push(`${lb ?? "?"} → ${m}${g("unitat") ? ` ${g("unitat")}` : ""}`); break; }
    case "DEMANDA": { const b = g("barri"); if (b) out.push(b); break; }
    case "NOTICIA": { const m = g("mitja"); if (m) out.push(m); break; }
    case "POSICIO_RIVAL": { const p = g("partit"); if (p) out.push(p); break; }
    case "RISC": { const p = g("probabilitat"), im = g("impacte"); if (p || im) out.push(`Probabilitat ${p ?? "—"} · Impacte ${im ?? "—"}`); break; }
    case "MISSATGE": { const t = g("tipusMissatge"); if (t) out.push(TIPUS_MISSATGE.find((x) => x.value === t)?.label ?? t); break; }
    case "DADA": { const v = g("valor"); if (v) out.push(`${v}${g("unitat") ? ` ${g("unitat")}` : ""}${g("font") ? ` · ${g("font")}` : ""}`); break; }
    case "VINCLE": { if (s.vincle?.tipus) out.push(VINCLE_TIPUS_LABEL[s.vincle.tipus as VincleTipusT] ?? s.vincle.tipus); break; }
    default: break;
  }
  return out;
}

function SuggerimentRow({ item, onChange }: { item: SuggItem; onChange: (i: SuggItem) => void }) {
  const tipus = item.s.tipus as TipusElementT;
  const spec = TIPUS_CATALEG[tipus];
  const claus = dadesClau(item.s);
  return (
    <li className={`flex items-start gap-10 border rounded-card p-12 transition-colors ${item.sel ? "border-brand/30 bg-brand-light/40" : "border-border bg-surface opacity-70"}`}>
      <input
        type="checkbox"
        className="accent-[#0f4c81] mt-[3px] w-[15px] h-[15px] flex-shrink-0"
        checked={item.sel}
        onChange={(e) => onChange({ ...item, sel: e.target.checked })}
        aria-label={`Seleccionar: ${item.titol}`}
      />
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex items-center gap-6 flex-wrap">
          <span className={`${CHIP} text-slate-700 bg-slate-50 border-slate-200`}>
            {spec ? <IconaTipus tipus={tipus} size={10} /> : <Sparkles size={10} aria-hidden />}
            {spec?.label ?? item.s.tipus}
          </span>
          {claus.map((c, i) => <span key={i} className="text-[11px] text-text-secondary">{c}</span>)}
        </div>
        {item.editant ? (
          <input
            className={INPUT}
            value={item.titol}
            autoFocus
            maxLength={300}
            onChange={(e) => onChange({ ...item, titol: e.target.value })}
            onBlur={() => onChange({ ...item, editant: false })}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); onChange({ ...item, editant: false }); } }}
            aria-label="Títol"
          />
        ) : (
          <div className="flex items-start gap-6 group">
            <p className="text-[13px] font-semibold text-text-primary leading-snug">{item.titol}</p>
            <button type="button" onClick={() => onChange({ ...item, editant: true })} aria-label="Editar el títol" title="Editar el títol"
              className="opacity-60 group-hover:opacity-100 text-text-tertiary hover:text-text-primary p-2"><Pencil size={11} /></button>
          </div>
        )}
        {item.s.contingut && <p className="text-[12px] text-text-secondary line-clamp-3 whitespace-pre-line">{item.s.contingut}</p>}
        {item.s.motiu && <p className="text-[11px] italic text-violet-700">{item.s.motiu}</p>}
      </div>
    </li>
  );
}

/** Representació genèrica d'anàlisis (agrupar idees, buits, coherència…). */
function ResultatGeneric({ r }: { r: Record<string, unknown> }) {
  const blocs: React.ReactNode[] = [];
  const llista = (k: string) => (Array.isArray(r[k]) ? (r[k] as unknown[]) : null);
  if (typeof r.resum === "string" && !Array.isArray(r.acords)) {
    blocs.push(<div key="resum" className="bg-background border border-border rounded-card p-14"><MarkdownView text={r.resum as string} /></div>);
  }
  const grups = llista("grups") as { nom: string; ideaIds?: string[]; sintesi?: string }[] | null;
  if (grups?.length) {
    blocs.push(
      <Bloc key="grups" icon={Lightbulb} titol="Grups d'idees">
        {grups.map((g, i) => (
          <li key={i} className="border border-border rounded-small p-10">
            <p className="text-[13px] font-semibold text-text-primary">{g.nom} <span className="text-[11px] font-normal text-text-tertiary">· {g.ideaIds?.length ?? 0} idees</span></p>
            {g.sintesi && <p className="text-[12px] text-text-secondary mt-2">{g.sintesi}</p>}
          </li>
        ))}
      </Bloc>
    );
  }
  const buits = llista("buits") as { area: string; descripcio: string; suggeriment: string; gravetat: string }[] | null;
  if (buits?.length) {
    blocs.push(
      <Bloc key="buits" icon={AlertCircle} titol="Buits detectats">
        {buits.map((b, i) => (
          <li key={i} className="border border-border rounded-small p-10">
            <div className="flex items-center gap-6">
              <span className={`${CHIP} ${b.gravetat === "ALTA" ? "text-red-700 bg-red-50 border-red-200" : b.gravetat === "MITJANA" ? "text-amber-700 bg-amber-50 border-amber-200" : "text-text-secondary bg-background border-border"}`}>{b.gravetat}</span>
              <p className="text-[13px] font-semibold text-text-primary">{b.area}</p>
            </div>
            <p className="text-[12px] text-text-secondary mt-4">{b.descripcio}</p>
            {b.suggeriment && <p className="text-[12px] text-brand mt-4">→ {b.suggeriment}</p>}
          </li>
        ))}
      </Bloc>
    );
  }
  const textos: [string, string, React.ElementType][] = [
    ["fortaleses", "Fortaleses", ShieldCheck],
    ["preguntesObertes", "Preguntes obertes", HelpCircle],
    ["recomanacions", "Recomanacions", Lightbulb],
    ["riscosPressupostaris", "Riscos pressupostaris", AlertCircle],
  ];
  for (const [k, t, I] of textos) {
    const l = llista(k);
    if (l?.length && typeof l[0] === "string") {
      blocs.push(<Bloc key={k} icon={I} titol={t}>{(l as string[]).map((x, i) => <li key={i} className="text-[12px] text-text-primary flex gap-6"><Circle size={6} className="mt-[6px] flex-shrink-0 fill-current text-text-tertiary" aria-hidden />{x}</li>)}</Bloc>);
    }
  }
  const contradiccions = llista("contradiccions") as { descripcio: string }[] | null;
  if (contradiccions?.length) {
    blocs.push(<Bloc key="contr" icon={AlertCircle} titol="Contradiccions">{contradiccions.map((c, i) => <li key={i} className="text-[12px] text-text-primary">{c.descripcio}</li>)}</Bloc>);
  }
  const punts = llista("punts") as { titol: string; resum: string; motiu?: string }[] | null;
  if (punts?.length && typeof punts[0] === "object") {
    blocs.push(<Bloc key="punts" icon={Sparkles} titol="Punts proposats">{punts.map((p, i) => <li key={i} className="border border-border rounded-small p-10"><p className="text-[13px] font-semibold">{p.titol}</p><p className="text-[12px] text-text-secondary">{p.resum}</p>{p.motiu && <p className="text-[11px] italic text-violet-700 mt-2">{p.motiu}</p>}</li>)}</Bloc>);
  }
  const assign = llista("assignacions") as { titol: string; puntTitol: string | null; score: number }[] | null;
  if (assign?.length) {
    blocs.push(<Bloc key="assig" icon={Sparkles} titol="Classificació proposada">{assign.map((a, i) => <li key={i} className="text-[12px] flex justify-between gap-8"><span>{a.titol}</span><span className="text-text-secondary">{a.puntTitol ?? "Sense punt"}</span></li>)}</Bloc>);
  }
  if (!blocs.length) {
    return <p className="text-[13px] text-text-secondary flex items-center gap-6"><CheckCircle2 size={14} className="text-green-600" aria-hidden />Operació completada.</p>;
  }
  return <div className="space-y-14">{blocs}</div>;
}

function Bloc({ icon: I, titol, children }: { icon: React.ElementType; titol: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-8 flex items-center gap-6"><I size={11} aria-hidden />{titol}</p>
      <ul className="space-y-6">{children}</ul>
    </div>
  );
}

export default IAOperacioModal;
