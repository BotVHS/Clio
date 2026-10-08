"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Building2, CalendarDays, Check, ClipboardPaste, Download, FileText, FileUp, Grid3x3, MapPin, MessageSquareQuote, Pencil,
  Plus, Repeat, Search, Trash2, Upload, Users,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import {
  pujarFitxerElement, urlFitxerElement, useApiPrograma, useElementMutacions, useElements, useInvalidaPrograma, type CrearElementBody,
} from "@/lib/hooks-programa";
import { CANALS_DEMANDA, POSICIONAMENTS, TIPUS_CATALEG, TIPUS_ENTITAT, TIPUS_REUNIO } from "@/lib/programa/tipus";
import type { ResultatsPunt, SuggerimentElement } from "@/lib/programa/ia-contracte";
import type { ElementDTO, PuntResum } from "@/lib/programa/types";
import {
  CardLabel, EmptyState, EstatElementChip, IconaTipus, MarkdownView, Modal, OrigenBadge, PrioritatChip, SectionHeader, Segmented, formatData, fa,
} from "../ui";
import {
  BotoIA, ElementProgramaModal, ErrorState, IAProgress, INPUT, INPUT_SM, InfluenciaDots, LABEL, PosicionamentChip, PuntsChips,
  PuntsMultiSelect, SkeletonGrid, missatgeError, pct, useRutesPrograma, useIA,
} from "./shared";
import type { ProgramaCtx } from "./ProgramaWorkspace";

type Vista = "entitats" | "actes" | "demandes";
const label = (opts: { value: string; label: string }[]) => Object.fromEntries(opts.map((o) => [o.value, o.label])) as Record<string, string>;
const TIPUS_ENTITAT_LABEL = label(TIPUS_ENTITAT);
const TIPUS_REUNIO_LABEL = label(TIPUS_REUNIO);
const CANAL_DEMANDA_LABEL = label(CANALS_DEMANDA);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

export function EscoltaTab({ ctx }: { ctx: ProgramaCtx }) {
  const { params, setParams } = ctx;
  const v = (params.get("vista") as Vista | null) ?? "entitats";
  const vista: Vista = ["entitats", "actes", "demandes"].includes(v) ? v : "entitats";
  return (
    <div className="space-y-16">
      <div className="flex items-center gap-12 flex-wrap">
        <Segmented<Vista>
          value={vista}
          onChange={(k) => setParams({ vista: k === "entitats" ? null : k })}
          options={[
            { key: "entitats", label: "Entitats", icon: Users },
            { key: "actes", label: "Actes", icon: FileText },
            { key: "demandes", label: "Demandes", icon: MessageSquareQuote },
          ]}
        />
        <p className="text-[12px] text-text-tertiary">
          {vista === "entitats" && "Mapa d'actors del municipi: qui són, què volen i com ens hi relacionem."}
          {vista === "actes" && "Reunions amb entitats, veïns i sectors. L'assistent n'extreu demandes i compromisos."}
          {vista === "demandes" && "Demandes recollides a tots els punts, per barri o per punt."}
        </p>
      </div>
      {vista === "entitats" && <Entitats ctx={ctx} />}
      {vista === "actes" && <Actes ctx={ctx} />}
      {vista === "demandes" && <Demandes ctx={ctx} />}
    </div>
  );
}

// ─── Entitats ────────────────────────────────────────────────────────────────

const COLUMNES_MAPA: { key: "favor" | "neutral" | "contra"; label: string; vals: string[]; cls: string }[] = [
  { key: "favor", label: "A favor", vals: ["ALIAT", "FAVORABLE"], cls: "bg-green-50/70" },
  { key: "neutral", label: "Neutral", vals: ["NEUTRAL", "DESCONEGUT", ""], cls: "bg-slate-50" },
  { key: "contra", label: "En contra", vals: ["CRITIC", "HOSTIL"], cls: "bg-red-50/70" },
];
const FILES_MAPA = [
  { key: "ALTA", label: "Alta" },
  { key: "MITJANA", label: "Mitjana" },
  { key: "BAIXA", label: "Baixa" },
];

function Entitats({ ctx }: { ctx: ProgramaCtx }) {
  const { programa, punts, eixos } = ctx;
  const cap = programa.capacitats;
  const toast = useToast();
  const { data, isLoading, error, refetch } = useElements(programa.id, { tipus: ["ENTITAT"] });
  const mut = useElementMutacions(programa.id);
  const [q, setQ] = useState("");
  const [fPos, setFPos] = useState("");
  const [edit, setEdit] = useState<{ open: boolean; el: ElementDTO | null }>({ open: false, el: null });
  const [esborrant, setEsborrant] = useState<string | null>(null);

  const entitats = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return (data?.items ?? [])
      .filter((e) => !fPos || (str(e.dades?.posicionament) ?? "DESCONEGUT") === fPos)
      .filter((e) => !qq || `${e.titol} ${str(e.dades?.barri) ?? ""} ${str(e.dades?.interessos) ?? ""}`.toLowerCase().includes(qq))
      .sort((a, b) => a.titol.localeCompare(b.titol, "ca"));
  }, [data, q, fPos]);

  const desa = async (body: Omit<CrearElementBody, "tipus">) => {
    try {
      if (edit.el) await mut.actualitzar.mutateAsync({ id: edit.el.id, ...body });
      else await mut.crear.mutateAsync({ tipus: "ENTITAT", ...body });
      toast.success(edit.el ? "Entitat actualitzada" : "Entitat afegida");
      setEdit({ open: false, el: null });
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut desar l'entitat"));
    }
  };

  const elimina = async (id: string) => {
    try {
      await mut.eliminar.mutateAsync(id);
      toast.success("Entitat eliminada");
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut eliminar"));
    } finally {
      setEsborrant(null);
    }
  };

  if (isLoading) return <SkeletonGrid n={4} h={100} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  const totes = data?.items ?? [];
  const senseMapa = totes.filter((e) => !str(e.dades?.influencia)).length;

  return (
    <div className="space-y-16">
      <div className="flex items-center gap-8 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-[360px]">
          <Search size={13} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" aria-hidden />
          <input type="search" aria-label="Cercar entitats" className={`${INPUT_SM} w-full pl-[30px] py-7`} placeholder="Cerca per nom, barri o interessos…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select aria-label="Filtrar per posicionament" className={INPUT_SM} value={fPos} onChange={(e) => setFPos(e.target.value)}>
          <option value="">Tots els posicionaments</option>
          {POSICIONAMENTS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
        <span className="text-[12px] text-text-tertiary tabular-nums">{entitats.length} de {totes.length}</span>
        {cap.editar && (
          <Button size="sm" className="ml-auto" onClick={() => setEdit({ open: true, el: null })}><Plus size={13} aria-hidden /> Nova entitat</Button>
        )}
      </div>

      {totes.length === 0 ? (
        <EmptyState icon={Users} title="Encara no hi ha entitats" action={cap.editar ? <Button size="sm" onClick={() => setEdit({ open: true, el: null })}><Plus size={13} /> Afegir la primera entitat</Button> : undefined}>
          Registra les AFA, associacions de veïns, comerç, clubs i altres agents per preparar reunions i el mapa d&apos;actors.
        </EmptyState>
      ) : (
        <>
          {/* Mapa d'actors */}
          <Card>
            <div className="flex items-center justify-between gap-8 flex-wrap">
              <CardLabel icon={Grid3x3}>Mapa d&apos;actors</CardLabel>
              {senseMapa > 0 && <p className="text-[11px] text-text-tertiary -mt-8">{senseMapa} sense influència indicada (no es mostren)</p>}
            </div>
            <div className="overflow-x-auto">
              <div className="grid grid-cols-[64px_repeat(3,minmax(150px,1fr))] gap-4 min-w-[520px]" role="table" aria-label="Mapa d'actors: influència per posicionament">
                <div role="row" className="contents">
                  <div role="columnheader" className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary self-end pb-2">Influència</div>
                  {COLUMNES_MAPA.map((c) => <div key={c.key} role="columnheader" className="text-[11px] font-semibold text-text-secondary text-center pb-2">{c.label}</div>)}
                </div>
                {FILES_MAPA.map((f) => (
                  <div role="row" key={f.key} className="contents">
                    <div role="rowheader" className="text-[11px] font-semibold text-text-secondary flex items-center">{f.label}</div>
                    {COLUMNES_MAPA.map((c) => {
                      const llista = totes.filter((e) => str(e.dades?.influencia) === f.key && c.vals.includes(str(e.dades?.posicionament) ?? ""));
                      return (
                        <div role="cell" key={c.key} className={`${c.cls} border border-border rounded-small p-6 min-h-[64px] flex flex-wrap content-start gap-4`}>
                          {llista.map((e) => (
                            <button
                              key={e.id}
                              type="button"
                              onClick={() => cap.editar && setEdit({ open: true, el: e })}
                              className={`text-[11px] px-7 py-[2px] rounded-pill bg-surface border border-border text-text-primary max-w-full truncate ${cap.editar ? "hover:border-brand hover:text-brand" : "cursor-default"} ${f.key === "ALTA" ? "font-semibold" : ""}`}
                              title={e.titol}
                            >
                              {e.titol}
                            </button>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </Card>

          {/* Directori */}
          {entitats.length === 0 ? (
            <p className="text-[12px] text-text-tertiary">Cap entitat coincideix amb els filtres.</p>
          ) : (
            <div className="bg-surface border border-border rounded-card shadow-card overflow-hidden">
              <ul className="divide-y divide-border">
                {entitats.map((e) => {
                  const barri = str(e.dades?.barri);
                  const tipus = str(e.dades?.tipusEntitat);
                  const interessos = str(e.dades?.interessos);
                  return (
                    <li key={e.id} className="px-14 py-12 grid grid-cols-1 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto] gap-10 md:items-center hover:bg-background/60 transition-colors">
                      <div className="min-w-0 flex items-start gap-10">
                        <span className="w-[30px] h-[30px] rounded-card bg-slate-100 text-slate-700 flex items-center justify-center flex-shrink-0"><Building2 size={14} aria-hidden /></span>
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-text-primary">{e.titol}</p>
                          <p className="text-[11px] text-text-tertiary flex items-center gap-6 flex-wrap mt-1">
                            {tipus && <span>{TIPUS_ENTITAT_LABEL[tipus] ?? tipus}</span>}
                            {barri && <span className="flex items-center gap-3"><MapPin size={10} aria-hidden />{barri}</span>}
                            <OrigenBadge origen={e.origen} detall={e.origenDetall} />
                          </p>
                          {interessos && <p className="text-[12px] text-text-secondary mt-4 line-clamp-1">{interessos}</p>}
                          {e.puntIds.length > 0 && <div className="mt-6"><PuntsChips ids={e.puntIds} punts={punts} programaId={programa.id} /></div>}
                        </div>
                      </div>
                      <div className="flex items-center gap-8 flex-wrap">
                        <PosicionamentChip valor={str(e.dades?.posicionament)} />
                        <InfluenciaDots valor={str(e.dades?.influencia)} />
                        <EstatElementChip tipus="ENTITAT" estat={e.estat} />
                      </div>
                      <div className="flex items-center gap-4 md:justify-end">
                        {cap.editar && (
                          esborrant === e.id ? (
                            <>
                              <Button size="sm" variant="danger" onClick={() => elimina(e.id)} loading={mut.eliminar.isPending}>Confirmar</Button>
                              <Button size="sm" variant="ghost" onClick={() => setEsborrant(null)}>No</Button>
                            </>
                          ) : (
                            <>
                              <button type="button" onClick={() => setEdit({ open: true, el: e })} className="p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background" aria-label={`Editar ${e.titol}`} title="Editar"><Pencil size={13} /></button>
                              <button type="button" onClick={() => setEsborrant(e.id)} className="p-6 rounded-small text-text-tertiary hover:text-red-600 hover:bg-red-50" aria-label={`Eliminar ${e.titol}`} title="Eliminar"><Trash2 size={13} /></button>
                            </>
                          )
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}

      <ElementProgramaModal
        open={edit.open}
        onClose={() => setEdit({ open: false, el: null })}
        tipus="ENTITAT"
        element={edit.el}
        punts={punts}
        eixos={eixos}
        onSubmit={desa}
        loading={mut.crear.isPending || mut.actualitzar.isPending}
        ajudaPunts="Punts del programa on aquesta entitat té interès o influència."
      />
    </div>
  );
}

// ─── Actes ───────────────────────────────────────────────────────────────────

type ModeActa = "text" | "fitxer";

function NovaActaModal({ open, onClose, ctx, entitats }: { open: boolean; onClose: () => void; ctx: ProgramaCtx; entitats: ElementDTO[] }) {
  const api = useApiPrograma();
  const { programa, punts, eixos } = ctx;
  const toast = useToast();
  const inv = useInvalidaPrograma();
  const mut = useElementMutacions(programa.id);
  const [mode, setMode] = useState<ModeActa>("text");
  const [titol, setTitol] = useState("");
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [tipusReunio, setTipusReunio] = useState("");
  const [lloc, setLloc] = useState("");
  const [entitatIds, setEntitatIds] = useState<string[]>([]);
  const [puntIds, setPuntIds] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [fitxer, setFitxer] = useState<File | null>(null);
  const [pujant, setPujant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [clau, setClau] = useState(false);
  if (open !== clau) {
    setClau(open);
    if (open) {
      setMode("text"); setTitol(""); setData(new Date().toISOString().slice(0, 10)); setTipusReunio(""); setLloc("");
      setEntitatIds([]); setPuntIds([]); setText(""); setFitxer(null); setError(null);
    }
  }

  const valid = titol.trim().length > 0 && (mode === "text" ? text.trim().length > 0 : !!fitxer);
  const dades: Record<string, unknown> = { ...(tipusReunio ? { tipusReunio } : {}), ...(lloc.trim() ? { lloc: lloc.trim() } : {}), ...(entitatIds.length ? { entitatIds } : {}) };

  const submit = async () => {
    if (!valid) return;
    setError(null);
    try {
      if (mode === "text") {
        await mut.crear.mutateAsync({ tipus: "ACTA", puntId: null, puntIds, titol: titol.trim(), contingut: text.trim(), data: data || null, dades });
      } else if (fitxer) {
        setPujant(true);
        await pujarFitxerElement(api, programa.id, fitxer, { tipus: "ACTA", titol: titol.trim(), puntId: null, puntIds, data: data || null, dades });
        inv(programa.id);
      }
      toast.success("Acta afegida");
      onClose();
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut desar l'acta"));
    } finally {
      setPujant(false);
    }
  };

  const toggleEntitat = (id: string) => setEntitatIds((x) => (x.includes(id) ? x.filter((i) => i !== id) : x.concat(id)));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova acta de reunió"
      subtitle="Enganxa el text de l'acta o puja el document; després la pots processar amb l'assistent"
      width={680}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel·lar</Button>
          <Button size="sm" onClick={submit} loading={mut.crear.isPending || pujant} disabled={!valid}>Desar l&apos;acta</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-16">
        <div>
          <label htmlFor="acta-titol" className={LABEL}>Títol de la reunió *</label>
          <input id="acta-titol" data-autofocus className={INPUT} value={titol} maxLength={300} onChange={(e) => setTitol(e.target.value)} placeholder="p. ex. Reunió amb l'AV del Centre" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-12">
          <div>
            <label htmlFor="acta-data" className={LABEL}>Data</label>
            <input id="acta-data" type="date" className={INPUT} value={data} onChange={(e) => setData(e.target.value)} />
          </div>
          <div>
            <label htmlFor="acta-tipus" className={LABEL}>Tipus de reunió</label>
            <select id="acta-tipus" className={INPUT} value={tipusReunio} onChange={(e) => setTipusReunio(e.target.value)}>
              <option value="">—</option>
              {TIPUS_REUNIO.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="acta-lloc" className={LABEL}>Lloc</label>
            <input id="acta-lloc" className={INPUT} value={lloc} onChange={(e) => setLloc(e.target.value)} />
          </div>
        </div>

        {entitats.length > 0 && (
          <fieldset>
            <legend className={LABEL}>Entitats assistents</legend>
            <div className="flex flex-wrap gap-5 max-h-[110px] overflow-y-auto">
              {entitats.map((e) => {
                const s = entitatIds.includes(e.id);
                return (
                  <button key={e.id} type="button" aria-pressed={s} onClick={() => toggleEntitat(e.id)} className={`inline-flex items-center gap-4 text-[11px] px-9 py-[4px] rounded-pill border transition-colors ${s ? "bg-brand text-white border-brand" : "border-border text-text-secondary hover:border-text-tertiary"}`}>
                    {s && <Check size={10} aria-hidden />}{e.titol}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <div>
          <label htmlFor="acta-punts" className={LABEL}>Punts relacionats</label>
          <PuntsMultiSelect id="acta-punts" punts={punts} eixos={eixos} value={puntIds} onChange={setPuntIds} />
        </div>

        <div className="space-y-10">
          <Segmented<ModeActa> size="xs" value={mode} onChange={setMode} options={[{ key: "text", label: "Enganxar el text", icon: ClipboardPaste }, { key: "fitxer", label: "Pujar un fitxer", icon: FileUp }]} />
          {mode === "text" ? (
            <div>
              <label htmlFor="acta-text" className="sr-only">Text de l&apos;acta</label>
              <textarea id="acta-text" className={`${INPUT} min-h-[180px] resize-y font-mono text-[12px]`} value={text} onChange={(e) => setText(e.target.value)} placeholder="Enganxa aquí l'acta o les notes de la reunió…" />
            </div>
          ) : (
            <div
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) setFitxer(f); }}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileRef.current?.click(); } }}
              role="button"
              tabIndex={0}
              className="border-2 border-dashed border-border rounded-card p-20 text-center cursor-pointer hover:border-text-tertiary hover:bg-background transition-colors"
            >
              <input ref={fileRef} type="file" accept=".pdf,.docx,.doc,.txt,.md" className="hidden" onChange={(e) => setFitxer(e.target.files?.[0] ?? null)} />
              <Upload size={20} className="mx-auto text-text-tertiary" aria-hidden />
              {fitxer ? (
                <p className="text-[13px] font-medium text-text-primary mt-8">{fitxer.name} <span className="text-text-tertiary font-normal">· {(fitxer.size / 1024).toFixed(0)} kB</span></p>
              ) : (
                <>
                  <p className="text-[13px] font-medium text-text-primary mt-8">Arrossega el fitxer o fes clic per triar-lo</p>
                  <p className="text-[11px] text-text-tertiary mt-2">PDF, DOCX, TXT o Markdown. El text s&apos;extraurà automàticament.</p>
                </>
              )}
            </div>
          )}
        </div>
        {error && <p className="text-[12px] text-red-600 bg-red-50 border border-red-200 rounded-small px-10 py-8" role="alert">{error}</p>}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}

type ResultatActa = ResultatsPunt["processar_acta"];

function ProcessarActaModal({ acta, onClose, ctx }: { acta: ElementDTO | null; onClose: () => void; ctx: ProgramaCtx }) {
  const { programa, punts } = ctx;
  const toast = useToast();
  const inv = useInvalidaPrograma();
  const mut = useElementMutacions(programa.id);
  const ia = useIA<ResultatActa>();
  const [puntId, setPuntId] = useState("");
  const [sel, setSel] = useState<number[]>([]);
  const actaId = acta?.id ?? null;
  const puntInicial = acta?.puntIds[0] ?? acta?.puntId ?? "";
  const { reset } = ia;
  useEffect(() => {
    setPuntId(puntInicial);
    setSel([]);
    reset();
  }, [actaId, puntInicial, reset]);

  const relacionats = acta ? punts.filter((p) => acta.puntIds.includes(p.id)) : [];
  const altres = punts.filter((p) => p.estat !== "DESCARTAT" && !relacionats.some((r) => r.id === p.id));

  const processa = async () => {
    if (!acta || !puntId) return;
    const r = await ia.run({ punt: puntId }, "processar_acta", { elementId: acta.id });
    if (r) {
      setSel(r.suggeriments.map((_, i) => i));
      inv(programa.id, puntId);
    }
  };

  const crea = async () => {
    const r = ia.resultat;
    if (!r) return;
    const items: CrearElementBody[] = r.suggeriments
      .filter((_, i) => sel.includes(i))
      .map((s: SuggerimentElement) => {
        const { motiu: _m, refs: _r, ...body } = s;
        void _m; void _r;
        return { ...body, puntId: body.puntId ?? puntId };
      });
    try {
      const res = await mut.crearLot.mutateAsync({ items, origenIA: "processar_acta" });
      inv(programa.id, puntId);
      toast.success(`${res.creats.length} ${res.creats.length === 1 ? "element creat" : "elements creats"} pendents de revisió`);
      if (res.errors.length) toast.error(`${res.errors.length} no s'han pogut crear`);
      onClose();
    } catch (e) {
      toast.error(missatgeError(e, "No s'han pogut crear els elements"));
    }
  };

  return (
    <Modal
      open={!!acta}
      onClose={onClose}
      title="Processar l'acta amb l'assistent"
      subtitle={acta?.titol}
      width={720}
      footer={
        ia.resultat ? (
          <>
            <Button variant="ghost" size="sm" onClick={onClose}>Tancar</Button>
            <Button size="sm" onClick={crea} loading={mut.crearLot.isPending} disabled={!sel.length}>
              <Check size={12} aria-hidden /> Crear {sel.length} {sel.length === 1 ? "element" : "elements"}
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" size="sm" onClick={onClose}>Cancel·lar</Button>
            <BotoIA onClick={processa} loading={ia.running} disabled={!puntId}>Processar</BotoIA>
          </>
        )
      }
    >
      {!ia.resultat && (
        <div className="space-y-10">
          <div>
            <label htmlFor="pa-punt" className={LABEL}>Punt principal *</label>
            <select id="pa-punt" className={INPUT} value={puntId} onChange={(e) => setPuntId(e.target.value)} disabled={ia.running}>
              <option value="">Tria el punt de context…</option>
              {relacionats.length > 0 && (
                <optgroup label="Relacionats amb l'acta">
                  {relacionats.map((p) => <option key={p.id} value={p.id}>{p.codi} · {p.titol}</option>)}
                </optgroup>
              )}
              <optgroup label={relacionats.length ? "Altres punts" : "Punts"}>
                {altres.map((p) => <option key={p.id} value={p.id}>{p.codi} · {p.titol}</option>)}
              </optgroup>
            </select>
            <p className="text-[11px] text-text-tertiary mt-4">L&apos;assistent llegeix l&apos;acta en el context d&apos;aquest punt i hi proposa demandes i tasques. També desa el resum i els acords a l&apos;acta.</p>
          </div>
        </div>
      )}
      <IAProgress running={ia.running} steps={ia.steps} error={ia.error} onCancel={ia.cancel} />
      {ia.resultat && (
        <div className="space-y-16">
          {ia.resultat.resum && (
            <div>
              <CardLabel>Resum</CardLabel>
              <MarkdownView text={ia.resultat.resum} />
            </div>
          )}
          {ia.resultat.acords.length > 0 && (
            <div>
              <CardLabel>Acords i compromisos</CardLabel>
              <ul className="list-disc pl-20 space-y-3 text-[13px] text-text-primary">
                {ia.resultat.acords.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </div>
          )}
          <div>
            <div className="flex items-center justify-between gap-8 mb-8">
              <CardLabel>Suggeriments ({ia.resultat.suggeriments.length})</CardLabel>
              {ia.resultat.suggeriments.length > 0 && (
                <button type="button" className="text-[11px] text-brand hover:underline -mt-8" onClick={() => setSel(sel.length === ia.resultat!.suggeriments.length ? [] : ia.resultat!.suggeriments.map((_, i) => i))}>
                  {sel.length === ia.resultat.suggeriments.length ? "Desmarcar-ho tot" : "Marcar-ho tot"}
                </button>
              )}
            </div>
            {ia.resultat.suggeriments.length === 0 ? (
              <p className="text-[12px] text-text-tertiary">L&apos;assistent no ha trobat demandes ni tasques noves.</p>
            ) : (
              <ul className="space-y-6">
                {ia.resultat.suggeriments.map((s, i) => {
                  const m = sel.includes(i);
                  return (
                    <li key={i}>
                      <label className={`flex items-start gap-10 p-10 rounded-small border cursor-pointer transition-colors ${m ? "border-brand/30 bg-brand-light/40" : "border-border hover:bg-background"}`}>
                        <input type="checkbox" className="accent-[#0f4c81] mt-[3px]" checked={m} onChange={() => setSel((x) => (m ? x.filter((j) => j !== i) : x.concat(i)))} />
                        <IconaTipus tipus={s.tipus} size={14} className="text-text-tertiary mt-[2px] flex-shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-6 flex-wrap">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">{TIPUS_CATALEG[s.tipus]?.label ?? s.tipus}</span>
                            {s.prioritat && <PrioritatChip prioritat={s.prioritat} curt />}
                          </span>
                          <span className="block text-[13px] font-medium text-text-primary mt-2">{s.titol}</span>
                          {s.contingut && <span className="block text-[12px] text-text-secondary mt-2 line-clamp-2">{s.contingut}</span>}
                          {s.motiu && <span className="block text-[11px] text-violet-700 mt-3 italic">{s.motiu}</span>}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="text-[11px] text-text-tertiary mt-8">Els elements es creen en estat pendent i amb origen IA, perquè l&apos;equip els revisi.</p>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Actes({ ctx }: { ctx: ProgramaCtx }) {
  const api = useApiPrograma();
  const { programa, punts } = ctx;
  const cap = programa.capacitats;
  const toast = useToast();
  const { data, isLoading, error, refetch } = useElements(programa.id, { tipus: ["ACTA"] });
  const { data: entitatsData } = useElements(programa.id, { tipus: ["ENTITAT"] });
  const mut = useElementMutacions(programa.id);
  const [nova, setNova] = useState(false);
  const [processar, setProcessar] = useState<ElementDTO | null>(null);
  const [esborrant, setEsborrant] = useState<string | null>(null);
  const entitats = entitatsData?.items ?? [];
  const entMap = new Map(entitats.map((e) => [e.id, e.titol]));

  const actes = useMemo(
    () => (data?.items ?? []).slice().sort((a, b) => (b.data ?? b.createdAt).localeCompare(a.data ?? a.createdAt)),
    [data]
  );

  const elimina = async (id: string) => {
    try {
      await mut.eliminar.mutateAsync(id);
      toast.success("Acta eliminada");
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut eliminar"));
    } finally {
      setEsborrant(null);
    }
  };

  if (isLoading) return <SkeletonGrid n={3} h={120} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  return (
    <div className="space-y-16">
      <SectionHeader icon={FileText} title="Actes de reunions" count={actes.length}>
        {cap.editar && <Button size="sm" onClick={() => setNova(true)}><Plus size={13} aria-hidden /> Nova acta</Button>}
      </SectionHeader>

      {actes.length === 0 ? (
        <EmptyState icon={FileText} title="Encara no hi ha actes" action={cap.editar ? <Button size="sm" onClick={() => setNova(true)}><Plus size={13} /> Afegir la primera acta</Button> : undefined}>
          Desa aquí les actes de les reunions amb entitats i veïns. L&apos;assistent en pot extreure les demandes i els compromisos.
        </EmptyState>
      ) : (
        <ol className="relative border-l-2 border-border ml-[52px] space-y-14">
          {actes.map((a) => {
            const d = a.data ?? a.createdAt;
            const tipusR = str(a.dades?.tipusReunio);
            const ents = Array.isArray(a.dades?.entitatIds) ? (a.dades.entitatIds as string[]).map((i) => entMap.get(i)).filter(Boolean) as string[] : [];
            const resum = str(a.dades?.resumIA) ?? a.contingut;
            const acords = Array.isArray(a.dades?.acords) ? (a.dades.acords as string[]).length : 0;
            const processada = !!str(a.dades?.processadaIA);
            return (
              <li key={a.id} className="relative pl-16">
                <div className="absolute -left-[54px] top-0 w-[44px] text-right">
                  <p className="text-[16px] font-bold text-text-primary leading-none tabular-nums">{new Date(d).getDate()}</p>
                  <p className="text-[10px] uppercase text-text-tertiary mt-2">{new Date(d).toLocaleDateString("ca-ES", { month: "short" }).replace(".", "")}</p>
                  <p className="text-[10px] text-text-tertiary tabular-nums">{new Date(d).getFullYear()}</p>
                </div>
                <span className={`absolute -left-[7px] top-[4px] w-[12px] h-[12px] rounded-full ring-4 ring-background ${processada ? "bg-violet-500" : "bg-slate-400"}`} aria-hidden />
                <Card className="p-14 space-y-8">
                  <div className="flex items-start gap-8 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold text-text-primary leading-snug">{a.titol}</p>
                      <p className="text-[11px] text-text-tertiary mt-2 flex items-center gap-6 flex-wrap">
                        <CalendarDays size={10} aria-hidden />{formatData(d, { day: "numeric", month: "long", year: "numeric" })}
                        {tipusR && <span>· {TIPUS_REUNIO_LABEL[tipusR] ?? tipusR}</span>}
                        {str(a.dades?.lloc) && <span>· {str(a.dades?.lloc)}</span>}
                      </p>
                    </div>
                    <EstatElementChip tipus="ACTA" estat={a.estat} />
                  </div>
                  {ents.length > 0 && (
                    <div className="flex flex-wrap gap-4">
                      {ents.map((n) => <span key={n} className="inline-flex items-center gap-4 text-[10px] font-medium px-7 py-[2px] rounded-pill border border-slate-200 bg-slate-50 text-slate-700"><Users size={9} aria-hidden />{n}</span>)}
                    </div>
                  )}
                  {resum && <p className="text-[12px] text-text-secondary leading-relaxed line-clamp-3 whitespace-pre-line">{resum}</p>}
                  <div className="flex items-center gap-10 flex-wrap text-[11px] text-text-tertiary">
                    {acords > 0 && <span className="flex items-center gap-4"><Check size={11} aria-hidden />{acords} {acords === 1 ? "acord" : "acords"}</span>}
                    {processada && <span className="text-violet-700 font-medium">Processada amb IA</span>}
                    {a.fitxer && (
                      <a href={urlFitxerElement(api, a.id)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-4 text-brand hover:underline">
                        <Download size={11} aria-hidden />{a.fitxer.nom}
                      </a>
                    )}
                    <PuntsChips ids={a.puntIds} punts={punts} programaId={programa.id} />
                  </div>
                  {cap.editar && (
                    <div className="flex items-center gap-6 pt-8 border-t border-border flex-wrap">
                      {cap.ia && (a.contingut || a.teTextExtret) && (
                        <BotoIA variant="ghost" onClick={() => setProcessar(a)}>{processada ? "Tornar a processar" : "Processar amb IA"}</BotoIA>
                      )}
                      <span className="ml-auto" />
                      {esborrant === a.id ? (
                        <>
                          <span className="text-[11px] text-red-600">Eliminar l&apos;acta?</span>
                          <Button size="sm" variant="danger" onClick={() => elimina(a.id)} loading={mut.eliminar.isPending}>Eliminar</Button>
                          <Button size="sm" variant="ghost" onClick={() => setEsborrant(null)}>Cancel·lar</Button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setEsborrant(a.id)} className="p-6 rounded-small text-text-tertiary hover:text-red-600 hover:bg-red-50" aria-label={`Eliminar ${a.titol}`} title="Eliminar"><Trash2 size={13} /></button>
                      )}
                    </div>
                  )}
                  <p className="text-[10px] text-text-tertiary">Afegida {fa(a.createdAt)}{a.autor ? ` per ${a.autor.name}` : ""}</p>
                </Card>
              </li>
            );
          })}
        </ol>
      )}

      <NovaActaModal open={nova} onClose={() => setNova(false)} ctx={ctx} entitats={entitats} />
      <ProcessarActaModal acta={processar} onClose={() => setProcessar(null)} ctx={ctx} />
    </div>
  );
}

// ─── Demandes ────────────────────────────────────────────────────────────────

type Agrupacio = "barri" | "punt";

function Demandes({ ctx }: { ctx: ProgramaCtx }) {
  const rutes = useRutesPrograma();
  const { programa, punts } = ctx;
  const { data, isLoading, error, refetch } = useElements(programa.id, { tipus: ["DEMANDA"] });
  const [agrup, setAgrup] = useState<Agrupacio>("barri");
  const [nomesObertes, setNomesObertes] = useState(false);
  const puntMap = useMemo(() => new Map(punts.map((p) => [p.id, p])), [punts]);

  const demandes = useMemo(() => (data?.items ?? []).filter((d) => !nomesObertes || d.estat === "PENDENT" || d.estat === "EN_CURS"), [data, nomesObertes]);

  const grups = useMemo(() => {
    const m = new Map<string, { nom: string; punt: PuntResum | null; items: ElementDTO[] }>();
    demandes.forEach((d) => {
      const pid = d.puntId ?? d.puntIds[0] ?? null;
      const k = agrup === "barri" ? (str(d.dades?.barri) ?? "") : (pid ?? "");
      const nom = agrup === "barri" ? (str(d.dades?.barri) ?? "Sense barri indicat") : pid ? (puntMap.get(pid)?.titol ?? "Punt") : "Sense punt";
      if (!m.has(k)) m.set(k, { nom, punt: agrup === "punt" && pid ? puntMap.get(pid) ?? null : null, items: [] });
      m.get(k)!.items.push(d);
    });
    const rec = (d: ElementDTO) => Number(d.dades?.recurrencia ?? 1) || 1;
    return Array.from(m.entries())
      .map(([k, g]) => ({ k, ...g, items: g.items.sort((a, b) => rec(b) - rec(a)), pes: g.items.reduce((s, d) => s + rec(d), 0) }))
      .sort((a, b) => (a.k === "" ? 1 : b.k === "" ? -1 : b.pes - a.pes));
  }, [demandes, agrup, puntMap]);

  if (isLoading) return <SkeletonGrid n={3} h={100} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  const totes = data?.items ?? [];
  const incorporades = totes.filter((d) => d.estat === "ACCEPTAT").length;

  return (
    <div className="space-y-16">
      <div className="grid grid-cols-3 gap-10">
        <Card className="p-12"><p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">Demandes</p><p className="text-[20px] font-bold tabular-nums text-text-primary">{totes.length}</p></Card>
        <Card className="p-12"><p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">Incorporades</p><p className="text-[20px] font-bold tabular-nums text-green-700">{pct(incorporades, totes.length)}%</p></Card>
        <Card className="p-12"><p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">Obertes</p><p className="text-[20px] font-bold tabular-nums text-amber-700">{totes.filter((d) => d.estat === "PENDENT" || d.estat === "EN_CURS").length}</p></Card>
      </div>
      <div className="flex items-center gap-12 flex-wrap">
        <Segmented<Agrupacio> size="xs" value={agrup} onChange={setAgrup} options={[{ key: "barri", label: "Per barri", icon: MapPin }, { key: "punt", label: "Per punt", icon: FileText }]} />
        <label className="flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer">
          <input type="checkbox" className="accent-[#0f4c81]" checked={nomesObertes} onChange={(e) => setNomesObertes(e.target.checked)} />
          Només les obertes
        </label>
      </div>
      {totes.length === 0 ? (
        <EmptyState icon={MessageSquareQuote} title="Encara no hi ha demandes">
          Les demandes es recullen a cada punt (pestanya Escolta) o s&apos;extreuen de les actes amb l&apos;assistent.
        </EmptyState>
      ) : grups.length === 0 ? (
        <p className="text-[12px] text-text-tertiary">Cap demanda oberta.</p>
      ) : (
        <div className="space-y-20">
          {grups.map((g) => (
            <section key={g.k || "buit"} className="space-y-8">
              <SectionHeader icon={agrup === "barri" ? MapPin : FileText} title={g.punt ? `${g.punt.codi} · ${g.nom}` : g.nom} count={g.items.length} />
              <ul className="bg-surface border border-border rounded-card shadow-card divide-y divide-border">
                {g.items.map((d) => {
                  const rec = Number(d.dades?.recurrencia ?? 0) || 0;
                  const pid = d.puntId ?? d.puntIds[0] ?? null;
                  const p = pid ? puntMap.get(pid) : null;
                  const canal = str(d.dades?.canal);
                  return (
                    <li key={d.id} className="flex items-start gap-10 px-14 py-10">
                      <span className={`flex items-center gap-2 text-[11px] font-bold tabular-nums px-6 py-[2px] rounded-pill border flex-shrink-0 mt-[1px] ${rec >= 3 ? "text-red-700 bg-red-50 border-red-200" : "text-text-secondary bg-background border-border"}`} title="Vegades que s'ha repetit">
                        <Repeat size={9} aria-hidden />×{rec || 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] text-text-primary leading-snug">{d.titol}</p>
                        <p className="text-[11px] text-text-tertiary mt-2 flex items-center gap-6 flex-wrap">
                          {canal && <span>{CANAL_DEMANDA_LABEL[canal] ?? canal}</span>}
                          {agrup === "punt" && str(d.dades?.barri) && <span className="flex items-center gap-3"><MapPin size={9} aria-hidden />{str(d.dades?.barri)}</span>}
                          {agrup === "barri" && p && (
                            <Link href={rutes.punt(programa.id, p.id, "escolta")} className="hover:text-brand hover:underline"><span className="font-mono">{p.codi}</span> · {p.titol}</Link>
                          )}
                          <OrigenBadge origen={d.origen} detall={d.origenDetall} />
                        </p>
                      </div>
                      {d.prioritat && <PrioritatChip prioritat={d.prioritat} curt />}
                      <EstatElementChip tipus="DEMANDA" estat={d.estat} />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
