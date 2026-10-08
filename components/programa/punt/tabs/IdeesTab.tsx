"use client";

/**
 * Pestanya "Pluja d'idees": composer, tauler d'idees votables, conversió a
 * mesura, fusió de duplicats, agrupació IA i mode sessió amb temporitzador.
 */

import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, ChevronDown, ChevronUp, Combine, Lightbulb, Maximize2, Minimize2, Pause, Pencil, Play, RotateCcw, Send, Sparkles, Star, Timer, XCircle, ListChecks,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { CANALS_IDEA } from "@/lib/programa/tipus";
import type { ElementDTO } from "@/lib/programa/types";
import { Avatar, CHIP, EmptyState, Modal, OrigenBadge, Segmented, fa } from "../../ui";
import { INPUT, LABEL } from "../../ElementForm";
import { DeleteInline, ErrorBox, IABoto, IconBtn, ListSkeleton, ds, labelOpcio, useElementEditor } from "../shared";
import { missatgeError, usePuntCtx } from "../PuntContext";

type Filtre = "obertes" | "incorporades" | "descartades";

/** Darrer senyal de focus atès (persisteix entre muntatges de la pestanya). */
let darrerFocus = 0;

interface AnalisiPluja {
  grups?: { nom: string; ideaIds: string[]; sintesi: string }[];
  duplicats?: string[][];
  recomanades?: string[];
  resum?: string;
  generatAt?: string;
}

// ─── Composer ────────────────────────────────────────────────────────────────

const Composer = forwardRef<HTMLTextAreaElement, { gran?: boolean }>(function Composer({ gran = false }, ref) {
  const { mut, puntId } = usePuntCtx();
  const { success, error } = useToast();
  const [text, setText] = useState("");
  const [canal, setCanal] = useState("");
  const publica = async () => {
    const t = text.trim();
    if (!t) return;
    const [titol, ...resta] = t.split("\n");
    try {
      await mut.crear.mutateAsync({
        tipus: "IDEA", puntId, titol: titol.slice(0, 300), contingut: resta.join("\n").trim() || null,
        dades: canal ? { canal } : {},
      });
      setText("");
      success("Idea publicada");
    } catch (e) {
      error(missatgeError(e, "No s'ha pogut publicar la idea"));
    }
  };
  return (
    <Card className={`space-y-10 ${gran ? "p-20" : ""}`}>
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); publica(); } }}
        placeholder="Quina idea tens per a aquest punt? (la primera línia és el títol)"
        aria-label="Nova idea"
        className={`${INPUT} resize-y ${gran ? "text-[16px] min-h-[110px]" : "min-h-[64px]"}`}
      />
      <div className="flex items-center gap-8 flex-wrap">
        <label htmlFor="idea-canal" className="sr-only">Canal</label>
        <select id="idea-canal" className={`${INPUT} w-auto py-5 text-[12px]`} value={canal} onChange={(e) => setCanal(e.target.value)}>
          <option value="">Canal (opcional)</option>
          {CANALS_IDEA.filter((c) => c.value !== "MCP").map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <span className="text-[11px] text-text-tertiary hidden sm:inline">Ctrl+Enter per publicar</span>
        <div className="flex-1" />
        <Button size={gran ? "md" : "sm"} onClick={publica} disabled={!text.trim()} loading={mut.crear.isPending}><Send size={12} aria-hidden />Publicar idea</Button>
      </div>
    </Card>
  );
});

// ─── Temporitzador de sessió ─────────────────────────────────────────────────

function Temporitzador() {
  const TOTAL = 10 * 60;
  const [restant, setRestant] = useState(TOTAL);
  const [actiu, setActiu] = useState(false);
  useEffect(() => {
    if (!actiu) return;
    const id = setInterval(() => setRestant((r) => {
      if (r <= 1) { setActiu(false); return 0; }
      return r - 1;
    }), 1000);
    return () => clearInterval(id);
  }, [actiu]);
  const mm = String(Math.floor(restant / 60)).padStart(2, "0");
  const ss = String(restant % 60).padStart(2, "0");
  const pct = (restant / TOTAL) * 100;
  return (
    <div className={`flex items-center gap-10 border rounded-card px-12 py-8 ${restant === 0 ? "bg-red-50 border-red-200" : "bg-surface border-border"}`}>
      <Timer size={16} className={restant === 0 ? "text-red-600" : "text-slate-600"} aria-hidden />
      <div className="min-w-[110px]">
        <p className={`text-[22px] font-bold tabular-nums leading-none ${restant === 0 ? "text-red-600" : restant < 60 ? "text-amber-600" : "text-text-primary"}`} role="timer" aria-live="off">{mm}:{ss}</p>
        <div className="h-[3px] bg-border rounded-full mt-4 overflow-hidden"><div className="h-full bg-brand transition-all" style={{ width: `${pct}%` }} /></div>
      </div>
      <IconBtn label={actiu ? "Pausa" : "Inicia"} onClick={() => { if (restant === 0) setRestant(TOTAL); setActiu((a) => !a); }}>{actiu ? <Pause size={15} /> : <Play size={15} />}</IconBtn>
      <IconBtn label="Reinicia" onClick={() => { setActiu(false); setRestant(TOTAL); }}><RotateCcw size={14} /></IconBtn>
      {restant === 0 && <span className="text-[12px] font-semibold text-red-700">Temps!</span>}
    </div>
  );
}

// ─── Targeta d'idea ──────────────────────────────────────────────────────────

function IdeaCard({
  idea, seleccionada, onSeleccio, recomanada, onDescartar, onEditar, gran,
}: {
  idea: ElementDTO;
  seleccionada: boolean;
  onSeleccio?: (v: boolean) => void;
  recomanada: boolean;
  onDescartar: () => void;
  onEditar: () => void;
  gran: boolean;
}) {
  const { potContribuir, potEditar, potModificar, mut, patchElements, anarA } = usePuntCtx();
  const { success, error } = useToast();
  const incorporada = idea.estat === "ACCEPTAT";
  const descartada = idea.estat === "DESCARTAT";
  const mesura = idea.derivats.find((d) => d.tipus === "MESURA");

  const votar = () => {
    const rollback = patchElements((els) => els.map((e) => (e.id === idea.id ? { ...e, votatPerMi: !e.votatPerMi, vots: e.vots + (e.votatPerMi ? -1 : 1) } : e)));
    mut.votar.mutate(idea.id, { onError: (e) => { rollback(); error(missatgeError(e, "No s'ha pogut votar")); } });
  };
  const convertir = async () => {
    try {
      const m = await mut.convertir.mutateAsync({ id: idea.id });
      success("Idea convertida en mesura");
      patchElements((els) => els.map((e) => (e.id === idea.id ? { ...e, estat: "ACCEPTAT", derivats: [...e.derivats, { id: m.id, tipus: "MESURA", titol: m.titol }] } : e)));
    } catch (e) {
      error(missatgeError(e, "No s'ha pogut convertir"));
    }
  };

  return (
    <article
      className={`group relative flex gap-10 bg-surface border rounded-card p-12 shadow-card transition-all hover:shadow-card-hover border-l-[3px] ${
        incorporada ? "border-l-green-500 border-border" : descartada ? "border-l-border border-border opacity-60" : recomanada ? "border-l-violet-400 border-violet-200" : "border-l-transparent border-border"
      } ${seleccionada ? "ring-2 ring-brand/40" : ""}`}
    >
      <div className="flex flex-col items-center gap-4 flex-shrink-0">
        <button
          type="button"
          onClick={votar}
          disabled={!potContribuir || descartada}
          aria-pressed={idea.votatPerMi}
          aria-label={`${idea.votatPerMi ? "Treure el vot" : "Votar"} (${idea.vots} vots)`}
          className={`flex flex-col items-center justify-center w-[40px] ${gran ? "h-[52px]" : "h-[46px]"} rounded-small border transition-colors disabled:opacity-60 ${
            idea.votatPerMi ? "bg-brand text-white border-brand" : "bg-background text-text-secondary border-border hover:border-brand hover:text-brand"
          }`}
        >
          <ChevronUp size={16} aria-hidden />
          <span className="text-[12px] font-bold tabular-nums leading-none">{idea.vots}</span>
        </button>
        {onSeleccio && !descartada && (
          <input type="checkbox" className="accent-[#0f4c81]" checked={seleccionada} onChange={(e) => onSeleccio(e.target.checked)} aria-label={`Seleccionar "${idea.titol}"`} />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-6">
          <p className={`${gran ? "text-[15px]" : "text-[13px]"} font-semibold text-text-primary leading-snug flex-1 ${descartada ? "line-through decoration-text-tertiary" : ""}`}>{idea.titol}</p>
          {recomanada && !descartada && <span className={`${CHIP} text-violet-700 bg-violet-50 border-violet-200`} title="Recomanada per l'assistent IA"><Star size={9} aria-hidden />Recomanada</span>}
        </div>
        {idea.contingut && <p className="text-[12px] text-text-secondary mt-4 whitespace-pre-line line-clamp-4">{idea.contingut}</p>}
        {descartada && ds(idea, "motiuDescart") && <p className="text-[11px] italic text-text-tertiary mt-4">Descartada: {ds(idea, "motiuDescart")}</p>}
        {incorporada && mesura && (
          <button type="button" onClick={() => anarA("mesures", { mesura: mesura.id })} className="inline-flex items-center gap-4 text-[11px] font-semibold text-green-700 mt-6 hover:underline">
            <ListChecks size={11} aria-hidden /> Mesura: {mesura.titol}
          </button>
        )}
        <div className="flex items-center gap-6 mt-8 text-[11px] text-text-tertiary flex-wrap">
          <Avatar nom={idea.autor?.name ?? ds(idea, "proposatPer")} size={18} />
          <span className="text-text-secondary">{idea.autor?.name ?? "—"}</span>
          <span>· {fa(idea.createdAt)}</span>
          {ds(idea, "canal") && <span>· {labelOpcio(CANALS_IDEA, ds(idea, "canal"))}</span>}
          <OrigenBadge origen={idea.origen} detall={idea.origenDetall} />
          {idea.comentaris > 0 && <span>· {idea.comentaris} coment.</span>}
        </div>
        {/* Accions (hover) */}
        <div className="flex items-center gap-2 mt-6 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity flex-wrap">
          {potEditar && !incorporada && !descartada && (
            <button type="button" onClick={convertir} disabled={mut.convertir.isPending} className="inline-flex items-center gap-4 text-[11px] font-semibold text-brand hover:bg-brand-light px-6 py-3 rounded-small disabled:opacity-50">
              <ArrowRight size={11} aria-hidden /> Convertir en mesura
            </button>
          )}
          {potEditar && !descartada && !incorporada && (
            <button type="button" onClick={onDescartar} className="inline-flex items-center gap-4 text-[11px] font-medium text-text-secondary hover:text-red-600 hover:bg-red-50 px-6 py-3 rounded-small">
              <XCircle size={11} aria-hidden /> Descartar
            </button>
          )}
          {potEditar && descartada && (
            <button type="button" onClick={() => mut.actualitzar.mutate({ id: idea.id, estat: "PENDENT" }, { onSuccess: () => success("Idea recuperada"), onError: (e) => error(missatgeError(e)) })} className="inline-flex items-center gap-4 text-[11px] font-medium text-text-secondary hover:text-text-primary hover:bg-background px-6 py-3 rounded-small">
              <RotateCcw size={11} aria-hidden /> Recuperar
            </button>
          )}
          {potModificar(idea) && (
            <>
              <IconBtn label="Editar" onClick={onEditar}><Pencil size={12} /></IconBtn>
              <DeleteInline loading={mut.eliminar.isPending} onConfirm={() => mut.eliminar.mutate(idea.id, { onSuccess: () => success("Idea eliminada"), onError: (e) => error(missatgeError(e)) })} />
            </>
          )}
        </div>
      </div>
    </article>
  );
}

// ─── Anàlisi IA de la pluja ──────────────────────────────────────────────────

function AnalisiPlujaCard({ analisi, ideesPerId, onFusionar }: { analisi: AnalisiPluja; ideesPerId: Map<string, ElementDTO>; onFusionar: (ids: string[]) => void }) {
  const { potEditar } = usePuntCtx();
  const [obert, setObert] = useState(true);
  const dupsVius = (analisi.duplicats ?? [])
    .map((g) => g.filter((id) => { const i = ideesPerId.get(id); return i && i.estat !== "DESCARTAT"; }))
    .filter((g) => g.length >= 2);
  return (
    <Card className="border-violet-200 bg-violet-50/30 space-y-10">
      <button type="button" onClick={() => setObert((v) => !v)} className="w-full flex items-center gap-8 text-left" aria-expanded={obert}>
        <Sparkles size={13} className="text-violet-600" aria-hidden />
        <span className="text-[13px] font-bold text-text-primary">Anàlisi de la pluja d&apos;idees</span>
        {analisi.generatAt && <span className="text-[11px] text-text-tertiary">· {fa(analisi.generatAt)}</span>}
        <span className="flex-1" />
        {obert ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
      </button>
      {obert && (
        <div className="space-y-12">
          {analisi.resum && <p className="text-[12px] text-text-secondary leading-relaxed">{analisi.resum}</p>}
          {(analisi.grups ?? []).length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {analisi.grups!.map((g, i) => (
                <div key={i} className="bg-surface border border-border rounded-small p-10">
                  <p className="text-[12px] font-bold text-text-primary">{g.nom} <span className="font-normal text-text-tertiary">· {g.ideaIds.length}</span></p>
                  <p className="text-[11px] text-text-secondary mt-2">{g.sintesi}</p>
                  <ul className="mt-6 space-y-2">
                    {g.ideaIds.map((id) => ideesPerId.get(id)).filter(Boolean).slice(0, 6).map((idea) => (
                      <li key={idea!.id} className={`text-[11px] truncate ${analisi.recomanades?.includes(idea!.id) ? "text-violet-700 font-semibold" : "text-text-secondary"}`}>
                        {analisi.recomanades?.includes(idea!.id) ? "★ " : "· "}{idea!.titol}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          {dupsVius.length > 0 && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-6">Possibles duplicats</p>
              <ul className="space-y-6">
                {dupsVius.map((g, i) => (
                  <li key={i} className="flex items-center gap-8 bg-surface border border-border rounded-small px-10 py-6">
                    <Combine size={12} className="text-text-tertiary flex-shrink-0" aria-hidden />
                    <span className="text-[12px] text-text-secondary flex-1 min-w-0 truncate">{g.map((id) => ideesPerId.get(id)?.titol).join(" ≈ ")}</span>
                    {potEditar && <Button size="sm" variant="secondary" onClick={() => onFusionar(g)}>Fusionar</Button>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

// ─── Pestanya ────────────────────────────────────────────────────────────────

export function IdeesTab({ focusSignal, modeSessio, setModeSessio }: { focusSignal: number; modeSessio: boolean; setModeSessio: (v: boolean) => void }) {
  const { punt, elementsDe, elementsLoading, elementsError, refetchElements, potCrear, potEditar, mut } = usePuntCtx();
  const { success, error } = useToast();
  const editor = useElementEditor();
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const [filtre, setFiltre] = useState<Filtre>("obertes");
  const [ordre, setOrdre] = useState<"vots" | "recents">("vots");
  const [sel, setSel] = useState<string[]>([]);
  const [descartant, setDescartant] = useState<ElementDTO | null>(null);
  const [motiu, setMotiu] = useState("");

  useEffect(() => {
    if (focusSignal <= darrerFocus) return;
    darrerFocus = focusSignal;
    setFiltre("obertes");
    setTimeout(() => composerRef.current?.focus(), 30);
  }, [focusSignal]);

  const idees = elementsDe("IDEA");
  const ideesPerId = useMemo(() => new Map(idees.map((i) => [i.id, i])), [idees]);
  const analisi = (punt.analisiIA?.pluja ?? null) as AnalisiPluja | null;
  const recomanades = useMemo(() => new Set(analisi?.recomanades ?? []), [analisi]);
  const comptes = {
    obertes: idees.filter((i) => i.estat === "PENDENT" || i.estat === "EN_CURS").length,
    incorporades: idees.filter((i) => i.estat === "ACCEPTAT").length,
    descartades: idees.filter((i) => i.estat === "DESCARTAT").length,
  };
  const visibles = idees
    .filter((i) => (filtre === "obertes" ? i.estat === "PENDENT" || i.estat === "EN_CURS" : filtre === "incorporades" ? i.estat === "ACCEPTAT" : i.estat === "DESCARTAT"))
    .slice()
    .sort((a, b) => (ordre === "vots" ? b.vots - a.vots || b.createdAt.localeCompare(a.createdAt) : b.createdAt.localeCompare(a.createdAt)));

  const fusionar = async (ids: string[]) => {
    const arr = ids.map((id) => ideesPerId.get(id)).filter(Boolean) as ElementDTO[];
    if (arr.length < 2) return;
    const principal = arr.slice().sort((a, b) => b.vots - a.vots)[0];
    try {
      await mut.fusionar.mutateAsync({ id: principal.id, ambIds: arr.filter((a) => a.id !== principal.id).map((a) => a.id) });
      setSel([]);
      success(`${arr.length} idees fusionades a «${principal.titol}»`);
    } catch (e) {
      error(missatgeError(e, "No s'han pogut fusionar"));
    }
  };

  const confirmaDescart = async () => {
    if (!descartant) return;
    try {
      await mut.actualitzar.mutateAsync({ id: descartant.id, estat: "DESCARTAT", dades: motiu.trim() ? { motiuDescart: motiu.trim() } : {}, mergeDades: true });
      success("Idea descartada");
      setDescartant(null);
      setMotiu("");
    } catch (e) {
      error(missatgeError(e, "No s'ha pogut descartar"));
    }
  };

  const FILTRES: { k: Filtre; l: string }[] = [
    { k: "obertes", l: "Obertes" },
    { k: "incorporades", l: "Incorporades" },
    { k: "descartades", l: "Descartades" },
  ];

  return (
    <div className="space-y-14">
      {modeSessio && (
        <div className="flex items-center gap-12 flex-wrap bg-slate-800 text-white rounded-card px-16 py-12">
          <Lightbulb size={16} aria-hidden />
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-bold">Mode sessió de pluja d&apos;idees</p>
            <p className="text-[11px] text-white/70">Publiqueu idees ràpidament; ja les valorareu i convertireu després.</p>
          </div>
          <Temporitzador />
        </div>
      )}

      {potCrear("IDEA") && <Composer ref={composerRef} gran={modeSessio} />}

      <div className="flex items-center gap-8 flex-wrap">
        <div className="flex items-center gap-4 flex-wrap" role="group" aria-label="Filtre d'idees">
          {FILTRES.map((f) => (
            <button key={f.k} type="button" onClick={() => { setFiltre(f.k); setSel([]); }} aria-pressed={filtre === f.k}
              className={`inline-flex items-center gap-5 text-[12px] font-medium px-10 py-5 rounded-pill border transition-colors ${filtre === f.k ? "bg-brand text-white border-brand" : "bg-surface text-text-secondary border-border hover:text-text-primary"}`}>
              {f.l}<span className={`tabular-nums text-[10px] ${filtre === f.k ? "text-white/80" : "text-text-tertiary"}`}>{comptes[f.k]}</span>
            </button>
          ))}
        </div>
        <Segmented size="xs" value={ordre} onChange={setOrdre} options={[{ key: "vots", label: "Més votades" }, { key: "recents", label: "Recents" }]} />
        <div className="flex-1" />
        {sel.length >= 2 && potEditar && (
          <Button size="sm" onClick={() => fusionar(sel)} loading={mut.fusionar.isPending}><Combine size={12} aria-hidden />Fusionar seleccionades ({sel.length})</Button>
        )}
        {sel.length > 0 && <Button size="sm" variant="ghost" onClick={() => setSel([])}>Netejar selecció</Button>}
        {idees.length >= 3 && <IABoto operacio="agrupar_idees" label="Agrupar amb IA" variant="secondary" />}
        <Button size="sm" variant={modeSessio ? "primary" : "secondary"} onClick={() => setModeSessio(!modeSessio)} aria-pressed={modeSessio}>
          {modeSessio ? <Minimize2 size={12} aria-hidden /> : <Maximize2 size={12} aria-hidden />}
          {modeSessio ? "Sortir del mode sessió" : "Mode sessió"}
        </Button>
      </div>

      {analisi && (analisi.grups?.length || analisi.duplicats?.length || analisi.resum) ? (
        <AnalisiPlujaCard analisi={analisi} ideesPerId={ideesPerId} onFusionar={fusionar} />
      ) : null}

      {elementsLoading ? <ListSkeleton rows={4} /> : elementsError ? <ErrorBox onRetry={refetchElements} /> : visibles.length === 0 ? (
        <EmptyState
          icon={Lightbulb}
          title={filtre === "obertes" ? "Encara no hi ha idees obertes" : filtre === "incorporades" ? "Cap idea incorporada" : "Cap idea descartada"}
          action={filtre === "obertes" && potCrear("IDEA") ? <Button size="sm" variant="dashed" onClick={() => composerRef.current?.focus()}><Lightbulb size={12} aria-hidden />Proposa la primera idea</Button> : undefined}
        >
          {filtre === "obertes" ? "Llanceu idees sense filtre: després les votareu, les fusionareu i convertireu les millors en mesures. Prem I per escriure'n una." : "Les idees apareixeran aquí quan canviïn d'estat."}
        </EmptyState>
      ) : (
        <div className={`grid gap-10 ${modeSessio ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-3" : "grid-cols-1 md:grid-cols-2"}`}>
          {visibles.map((i) => (
            <IdeaCard
              key={i.id}
              idea={i}
              gran={modeSessio}
              recomanada={recomanades.has(i.id)}
              seleccionada={sel.includes(i.id)}
              onSeleccio={potEditar && filtre === "obertes" ? (v) => setSel((s) => (v ? [...s, i.id] : s.filter((x) => x !== i.id))) : undefined}
              onDescartar={() => { setDescartant(i); setMotiu(""); }}
              onEditar={() => editor.obrir("IDEA", i)}
            />
          ))}
        </div>
      )}

      <Modal
        open={!!descartant}
        onClose={() => setDescartant(null)}
        title="Descartar la idea"
        subtitle={descartant?.titol}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDescartant(null)}>Cancel·lar</Button>
            <Button variant="danger" size="sm" onClick={confirmaDescart} loading={mut.actualitzar.isPending}><XCircle size={12} aria-hidden />Descartar</Button>
          </>
        }
      >
        <div>
          <label htmlFor="motiu-descart-idea" className={LABEL}>Motiu (opcional)</label>
          <textarea id="motiu-descart-idea" data-autofocus className={`${INPUT} min-h-[80px]`} value={motiu} maxLength={500} onChange={(e) => setMotiu(e.target.value)} placeholder="p.ex. No és competència municipal" />
        </div>
      </Modal>
      {editor.modal}
    </div>
  );
}
