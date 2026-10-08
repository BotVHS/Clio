"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, ChevronUp, Inbox, Lightbulb, Send, Trophy, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { useElementMutacions, useElements, useInvalidaPrograma } from "@/lib/hooks-programa";
import { CANALS_IDEA } from "@/lib/programa/tipus";
import type { ResultatsPrograma } from "@/lib/programa/ia-contracte";
import type { ElementDTO, PuntResum } from "@/lib/programa/types";
import { CardLabel, EmptyState, EstatElementChip, OrigenBadge, SectionHeader, Segmented, fa } from "../ui";
import { BotoIA, ErrorState, IAProgress, INPUT, INPUT_SM, SkeletonGrid, missatgeError, pct, useRutesPrograma, useIA } from "./shared";
import type { ProgramaCtx } from "./ProgramaWorkspace";

const CANAL_LABEL: Record<string, string> = Object.fromEntries(CANALS_IDEA.map((c) => [c.value, c.label]));
type Ordre = "vots" | "recents";
type Classificacio = ResultatsPrograma["classificar_idees"];

function VotButton({ idea, onVote, disabled }: { idea: ElementDTO; onVote: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onVote}
      disabled={disabled}
      aria-pressed={idea.votatPerMi}
      aria-label={idea.votatPerMi ? `Treure el vot (${idea.vots} vots)` : `Votar (${idea.vots} vots)`}
      className={`flex flex-col items-center justify-center w-[44px] h-[48px] rounded-small border flex-shrink-0 transition-all active:scale-95 disabled:opacity-60 disabled:cursor-default ${
        idea.votatPerMi ? "bg-brand text-white border-brand shadow-sm" : "bg-surface text-text-secondary border-border hover:border-brand hover:text-brand"
      }`}
    >
      <ChevronUp size={15} aria-hidden />
      <span className="text-[12px] font-bold tabular-nums leading-none">{idea.vots}</span>
    </button>
  );
}

function SelectPunt({ value, onChange, punts, label, disabled, placeholder = "Assignar a un punt…" }: { value: string; onChange: (v: string) => void; punts: PuntResum[]; label: string; disabled?: boolean; placeholder?: string }) {
  return (
    <select aria-label={label} className={`${INPUT_SM} max-w-full`} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
      <option value="">{placeholder}</option>
      {punts.filter((p) => p.estat !== "DESCARTAT").map((p) => <option key={p.id} value={p.id}>{p.codi} · {p.titol}</option>)}
    </select>
  );
}

export function IdeesSafataTab({ ctx }: { ctx: ProgramaCtx }) {
  const rutes = useRutesPrograma();
  const { programa, punts } = ctx;
  const cap = programa.capacitats;
  const toast = useToast();
  const inv = useInvalidaPrograma();
  const { data, isLoading, error, refetch } = useElements(programa.id, { tipus: ["IDEA"] });
  const mut = useElementMutacions(programa.id);
  const ia = useIA<Classificacio>();

  const [text, setText] = useState("");
  const [canal, setCanal] = useState("EQUIP");
  const [ordre, setOrdre] = useState<Ordre>("vots");
  const [sel, setSel] = useState<string[]>([]);
  const [puntLot, setPuntLot] = useState("");
  const [vots, setVots] = useState<Record<string, { vots: number; votatPerMi: boolean }>>({});
  const [acceptades, setAcceptades] = useState<string[]>([]);
  const [aplicant, setAplicant] = useState(false);

  const totes = useMemo(() => (data?.items ?? []).map((i) => (vots[i.id] ? { ...i, ...vots[i.id] } : i)), [data, vots]);
  const puntMap = useMemo(() => new Map(punts.map((p) => [p.id, p])), [punts]);

  const safata = useMemo(() => {
    const l = totes.filter((i) => !i.puntId && i.estat !== "DESCARTAT" && i.estat !== "ACCEPTAT");
    return l.sort((a, b) => (ordre === "vots" ? b.vots - a.vots || b.createdAt.localeCompare(a.createdAt) : b.createdAt.localeCompare(a.createdAt)));
  }, [totes, ordre]);

  const top = useMemo(() => totes.filter((i) => i.puntId && i.estat !== "DESCARTAT").sort((a, b) => b.vots - a.vots).slice(0, 20), [totes]);

  // ─── Accions ─────────────────────────────────────────────────────────
  const capturar = async () => {
    const net = text.trim();
    if (!net || mut.crear.isPending) return;
    const linies = net.split("\n");
    const titol = linies[0].trim().slice(0, 300);
    const resta = [net.length > 300 && linies.length === 1 ? net.slice(300) : "", linies.slice(1).join("\n")].join("").trim();
    try {
      await mut.crear.mutateAsync({ tipus: "IDEA", puntId: null, titol, contingut: resta || null, dades: { canal } });
      setText("");
      toast.success("Idea afegida a la safata");
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut desar la idea"));
    }
  };

  const votar = (idea: ElementDTO) => {
    const prev = { vots: idea.vots, votatPerMi: idea.votatPerMi };
    setVots((v) => ({ ...v, [idea.id]: { votatPerMi: !prev.votatPerMi, vots: prev.vots + (prev.votatPerMi ? -1 : 1) } }));
    mut.votar.mutate(idea.id, {
      onSuccess: (r) => setVots((v) => ({ ...v, [idea.id]: { vots: r.vots, votatPerMi: r.votatPerMi } })),
      onError: (e) => {
        setVots((v) => ({ ...v, [idea.id]: prev }));
        toast.error(missatgeError(e, "No s'ha pogut registrar el vot"));
      },
    });
  };

  const assignar = async (ids: string[], puntId: string) => {
    if (!puntId || !ids.length) return 0;
    const res = await Promise.allSettled(ids.map((id) => mut.actualitzar.mutateAsync({ id, puntId })));
    const ok = res.filter((r) => r.status === "fulfilled").length;
    const ko = res.length - ok;
    if (ok) toast.success(ok === 1 ? "Idea assignada al punt" : `${ok} idees assignades`);
    if (ko) toast.error(`${ko} ${ko === 1 ? "idea no s'ha pogut assignar" : "idees no s'han pogut assignar"}`);
    return ok;
  };

  const assignarLot = async () => {
    if (!puntLot) return;
    await assignar(sel, puntLot);
    setSel([]);
    setPuntLot("");
  };

  const classificar = async () => {
    setAcceptades([]);
    const r = await ia.run({ programa: programa.id }, "classificar_idees");
    if (r) setAcceptades(r.assignacions.filter((a) => a.puntId && a.score >= 0.6).map((a) => a.elementId));
  };

  const aplicarIA = async () => {
    const r = ia.resultat;
    if (!r) return;
    setAplicant(true);
    try {
      const items = r.assignacions.filter((a) => a.puntId && acceptades.includes(a.elementId));
      const res = await Promise.allSettled(items.map((a) => mut.actualitzar.mutateAsync({ id: a.elementId, puntId: a.puntId })));
      const ok = res.filter((x) => x.status === "fulfilled").length;
      if (ok) toast.success(`${ok} ${ok === 1 ? "idea classificada" : "idees classificades"}`);
      if (ok < items.length) toast.error(`${items.length - ok} assignacions no s'han pogut aplicar`);
      ia.reset();
      setAcceptades([]);
      inv(programa.id);
    } finally {
      setAplicant(false);
    }
  };

  if (isLoading) return <SkeletonGrid n={4} h={90} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  const totesSel = safata.length > 0 && sel.length === safata.length;
  const total = totes.length;
  const incorporades = totes.filter((i) => i.estat === "ACCEPTAT").length;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-16">
      <div className="xl:col-span-2 space-y-16">
        {/* ─── Captura ràpida ─────────────────────────────────────────── */}
        {cap.contribuir && (
          <Card>
            <CardLabel icon={Lightbulb}>Captura ràpida</CardLabel>
            <form onSubmit={(e) => { e.preventDefault(); capturar(); }} className="space-y-8">
              <label htmlFor="idea-nova" className="sr-only">Nova idea</label>
              <textarea
                id="idea-nova"
                className={`${INPUT} min-h-[64px] resize-y`}
                placeholder="Escriu una idea… (la primera línia serà el títol)"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); capturar(); } }}
              />
              <div className="flex items-center gap-8 flex-wrap">
                <label htmlFor="idea-canal" className="text-[11px] text-text-tertiary">Canal</label>
                <select id="idea-canal" className={INPUT_SM} value={canal} onChange={(e) => setCanal(e.target.value)}>
                  {CANALS_IDEA.filter((c) => c.value !== "MCP").map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
                <span className="text-[11px] text-text-tertiary hidden sm:inline ml-auto">Ctrl + Enter</span>
                <Button type="submit" size="sm" loading={mut.crear.isPending} disabled={!text.trim()} className="sm:ml-0 ml-auto">
                  <Send size={12} aria-hidden /> Afegir a la safata
                </Button>
              </div>
            </form>
          </Card>
        )}

        {/* ─── Safata ────────────────────────────────────────────────── */}
        <section className="space-y-12">
          <SectionHeader icon={Inbox} title="Idees sense punt" count={safata.length}>
            <Segmented<Ordre> size="xs" value={ordre} onChange={setOrdre} options={[{ key: "vots", label: "Més votades" }, { key: "recents", label: "Més recents" }]} />
          </SectionHeader>

          {cap.ia && cap.editar && safata.length > 0 && (
            <div className="flex items-center gap-10 flex-wrap">
              <BotoIA onClick={classificar} loading={ia.running}>Classificar amb IA</BotoIA>
              <p className="text-[11px] text-text-tertiary">L&apos;assistent proposa a quin punt va cada idea; tu decideixes què s&apos;aplica.</p>
            </div>
          )}
          <IAProgress running={ia.running} steps={ia.steps} error={ia.error} onCancel={ia.cancel} />

          {ia.resultat && !ia.running && (
            <div className="border border-violet-200 bg-violet-50/40 rounded-card p-14 space-y-10">
              <div className="flex items-center gap-8 flex-wrap">
                <p className="text-[13px] font-semibold text-violet-900">Proposta de classificació</p>
                <span className="text-[11px] text-violet-700">{ia.resultat.assignacions.filter((a) => a.puntId).length} idees amb punt suggerit</span>
                <button type="button" className="ml-auto text-[11px] text-text-tertiary hover:text-text-primary flex items-center gap-4" onClick={() => { ia.reset(); setAcceptades([]); }}>
                  <X size={11} aria-hidden /> Descartar la proposta
                </button>
              </div>
              <ul className="divide-y divide-violet-100 bg-surface border border-violet-100 rounded-small max-h-[360px] overflow-y-auto">
                {ia.resultat.assignacions.map((a) => {
                  const marc = acceptades.includes(a.elementId);
                  const s = Math.round(a.score * 100);
                  return (
                    <li key={a.elementId} className={`flex items-center gap-10 px-10 py-8 ${!a.puntId ? "opacity-60" : ""}`}>
                      <input
                        type="checkbox"
                        className="accent-[#0f4c81]"
                        checked={marc}
                        disabled={!a.puntId}
                        onChange={() => setAcceptades((x) => (marc ? x.filter((i) => i !== a.elementId) : x.concat(a.elementId)))}
                        aria-label={`Acceptar l'assignació de «${a.titol}»`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12px] text-text-primary truncate">{a.titol}</span>
                        <span className="flex items-center gap-4 text-[11px] text-text-secondary mt-1">
                          <ArrowRight size={10} aria-hidden />
                          {a.puntId ? <span className="truncate">{puntMap.get(a.puntId)?.codi ?? ""} {a.puntTitol ?? puntMap.get(a.puntId)?.titol}</span> : <span className="italic">Sense punt adequat</span>}
                        </span>
                      </span>
                      {a.puntId && (
                        <span className={`text-[10px] font-semibold tabular-nums px-6 py-[2px] rounded-pill border ${s >= 75 ? "text-green-700 bg-green-50 border-green-200" : s >= 50 ? "text-amber-700 bg-amber-50 border-amber-200" : "text-text-secondary bg-background border-border"}`} title="Confiança de l'assistent">
                          {s}%
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="flex items-center gap-8 justify-end">
                <Button size="sm" onClick={aplicarIA} loading={aplicant} disabled={!acceptades.length}>
                  <Check size={12} aria-hidden /> Aplicar {acceptades.length} {acceptades.length === 1 ? "assignació" : "assignacions"}
                </Button>
              </div>
            </div>
          )}

          {cap.editar && safata.length > 0 && (
            <div className={`flex items-center gap-8 flex-wrap rounded-card px-12 py-8 border ${sel.length ? "bg-brand-light/60 border-brand/20" : "bg-background border-border"}`}>
              <label className="flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer">
                <input type="checkbox" className="accent-[#0f4c81]" checked={totesSel} onChange={() => setSel(totesSel ? [] : safata.map((i) => i.id))} />
                {sel.length ? `${sel.length} seleccionades` : "Seleccionar-les totes"}
              </label>
              {sel.length > 0 && (
                <>
                  <div className="flex-1 min-w-[180px]"><SelectPunt value={puntLot} onChange={setPuntLot} punts={punts} label="Punt per a les idees seleccionades" /></div>
                  <Button size="sm" onClick={assignarLot} disabled={!puntLot} loading={mut.actualitzar.isPending}>Assignar</Button>
                  <button type="button" onClick={() => setSel([])} className="text-[11px] text-text-tertiary hover:text-text-primary flex items-center gap-4"><Undo2 size={11} aria-hidden />Desseleccionar</button>
                </>
              )}
            </div>
          )}

          {safata.length === 0 ? (
            <EmptyState icon={Inbox} title="La safata és buida">
              Totes les idees estan classificades. Les idees noves sense punt (de l&apos;equip, de reunions o de clients MCP) apareixeran aquí.
            </EmptyState>
          ) : (
            <ul className="space-y-8">
              {safata.map((idea) => {
                const marc = sel.includes(idea.id);
                const canalIdea = typeof idea.dades?.canal === "string" ? CANAL_LABEL[idea.dades.canal as string] : null;
                return (
                  <li key={idea.id} className={`flex items-start gap-12 bg-surface border rounded-card p-12 shadow-card transition-colors ${marc ? "border-brand/40 bg-brand-light/30" : "border-border"}`}>
                    {cap.editar && (
                      <input type="checkbox" className="accent-[#0f4c81] mt-[4px]" checked={marc} onChange={() => setSel((s) => (marc ? s.filter((x) => x !== idea.id) : s.concat(idea.id)))} aria-label={`Seleccionar «${idea.titol}»`} />
                    )}
                    <VotButton idea={idea} onVote={() => votar(idea)} disabled={!cap.contribuir} />
                    <div className="min-w-0 flex-1 space-y-6">
                      <p className="text-[13px] font-medium text-text-primary leading-snug">{idea.titol}</p>
                      {idea.contingut && <p className="text-[12px] text-text-secondary line-clamp-2 whitespace-pre-line">{idea.contingut}</p>}
                      <div className="flex items-center gap-6 flex-wrap text-[11px] text-text-tertiary">
                        <EstatElementChip tipus="IDEA" estat={idea.estat} />
                        <OrigenBadge origen={idea.origen} detall={idea.origenDetall} />
                        {canalIdea && <span>{canalIdea}</span>}
                        {idea.autor && <span>· {idea.autor.name}</span>}
                        <span>· {fa(idea.createdAt)}</span>
                      </div>
                      {cap.editar && (
                        <div className="sm:hidden">
                          <SelectPunt value="" onChange={(v) => assignar([idea.id], v)} punts={punts} label={`Assignar «${idea.titol}» a un punt`} disabled={mut.actualitzar.isPending} />
                        </div>
                      )}
                    </div>
                    {cap.editar && (
                      <div className="hidden sm:block w-[220px] flex-shrink-0">
                        <SelectPunt value="" onChange={(v) => assignar([idea.id], v)} punts={punts} label={`Assignar «${idea.titol}» a un punt`} disabled={mut.actualitzar.isPending} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* ─── Lateral: rànquing ─────────────────────────────────────────── */}
      <aside className="space-y-16">
        <Card>
          <CardLabel icon={Lightbulb}>Resum</CardLabel>
          <div className="grid grid-cols-3 gap-8 text-center">
            <div><p className="text-[20px] font-bold tabular-nums text-text-primary">{total}</p><p className="text-[10px] uppercase tracking-wider text-text-tertiary">Idees</p></div>
            <div><p className={`text-[20px] font-bold tabular-nums ${safata.length ? "text-amber-700" : "text-text-primary"}`}>{safata.length}</p><p className="text-[10px] uppercase tracking-wider text-text-tertiary">A la safata</p></div>
            <div><p className="text-[20px] font-bold tabular-nums text-green-700">{pct(incorporades, total)}%</p><p className="text-[10px] uppercase tracking-wider text-text-tertiary">Incorporades</p></div>
          </div>
        </Card>
        <Card>
          <CardLabel icon={Trophy}>Idees més votades del programa</CardLabel>
          {top.length === 0 ? (
            <p className="text-[12px] text-text-tertiary">Encara no hi ha idees assignades a punts.</p>
          ) : (
            <ol className="space-y-6">
              {top.map((idea, i) => {
                const p = idea.puntId ? puntMap.get(idea.puntId) : null;
                return (
                  <li key={idea.id}>
                    <Link href={idea.puntId ? rutes.punt(programa.id, idea.puntId, "idees") : "#"} className="flex items-start gap-8 rounded-small hover:bg-background -mx-4 px-4 py-4 transition-colors">
                      <span className={`w-[20px] text-[11px] font-bold tabular-nums text-right flex-shrink-0 mt-[1px] ${i < 3 ? "text-brand" : "text-text-tertiary"}`}>{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12px] text-text-primary leading-snug line-clamp-2">{idea.titol}</span>
                        {p && <span className="block text-[10px] text-text-tertiary mt-1 truncate"><span className="font-mono">{p.codi}</span> · {p.titol}</span>}
                      </span>
                      <span className="flex items-center gap-2 text-[11px] font-semibold text-text-secondary tabular-nums flex-shrink-0"><ChevronUp size={11} aria-hidden />{idea.vots}</span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </Card>
      </aside>
    </div>
  );
}
