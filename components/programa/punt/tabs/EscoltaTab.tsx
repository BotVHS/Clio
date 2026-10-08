"use client";

/**
 * Pestanya "Escolta i entitats": demandes veïnals, actes de reunions
 * relacionades (amb processament IA) i mapa d'entitats implicades.
 */

import { useMemo, useRef, useState } from "react";
import {
  ArrowRight, Calendar, ChevronDown, ChevronUp, Download, FileText, Link2, ListChecks, MapPin, MessageSquareQuote, Paperclip, Plus, Repeat, Sparkles, Unlink, Upload, Users, ClipboardPaste,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { pujarFitxerElement, urlFitxerElement, useApiPrograma, useElements, useInvalidaPrograma } from "@/lib/hooks-programa";
import { CANALS_DEMANDA, POSICIONAMENTS, TIPUS_ENTITAT, TIPUS_REUNIO } from "@/lib/programa/tipus";
import { PRIORITAT_LABEL } from "@/lib/programa/constants";
import type { ElementDTO } from "@/lib/programa/types";
import { CHIP, EmptyState, EstatElementChip, MarkdownView, Modal, OrigenBadge, PRIORITAT_CFG, Segmented, formatData } from "../../ui";
import { INPUT, LABEL } from "../../ElementForm";
import { BlocHeader, ElementAccions, ErrorBox, IconBtn, ListSkeleton, ds, labelOpcio, useElementEditor } from "../shared";
import { missatgeError, usePuntCtx } from "../PuntContext";

const POS_COLOR: Record<string, string> = {
  ALIAT: "text-green-800 bg-green-50 border-green-300",
  FAVORABLE: "text-green-700 bg-green-50 border-green-200",
  NEUTRAL: "text-text-secondary bg-background border-border",
  CRITIC: "text-amber-700 bg-amber-50 border-amber-200",
  HOSTIL: "text-red-700 bg-red-50 border-red-200",
  DESCONEGUT: "text-text-tertiary bg-background border-border",
};

// ─── Demandes ────────────────────────────────────────────────────────────────

function Demandes() {
  const { elementsDe, potCrear, potEditar, mut, anarA } = usePuntCtx();
  const { success, error } = useToast();
  const editor = useElementEditor();
  const demandes = elementsDe("DEMANDA").slice().sort((a, b) => Number(ds(b, "recurrencia") ?? 0) - Number(ds(a, "recurrencia") ?? 0) || b.createdAt.localeCompare(a.createdAt));

  const convertir = async (d: ElementDTO) => {
    try {
      const m = await mut.convertir.mutateAsync({ id: d.id });
      success("Demanda convertida en mesura");
      anarA("mesures", { mesura: m.id });
    } catch (e) { error(missatgeError(e, "No s'ha pogut convertir")); }
  };

  return (
    <Card>
      <BlocHeader icon={MessageSquareQuote} title="Demandes veïnals" count={demandes.length}>
        {potCrear("DEMANDA") && <Button size="sm" variant="secondary" onClick={() => editor.obrir("DEMANDA")}><Plus size={12} aria-hidden />Afegir demanda</Button>}
      </BlocHeader>
      {demandes.length === 0 ? (
        <EmptyState icon={MessageSquareQuote} title="Cap demanda recollida" action={potCrear("DEMANDA") ? <Button size="sm" variant="dashed" onClick={() => editor.obrir("DEMANDA")}><Plus size={12} aria-hidden />Recollir una demanda</Button> : undefined}>
          Registra el que us demanen veïns i entitats: després podràs convertir-ho en mesura i mantenir la traçabilitat.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border border border-border rounded-card overflow-hidden">
          {demandes.map((d) => {
            const mesura = d.derivats.find((x) => x.tipus === "MESURA");
            return (
              <li key={d.id} className={`group px-12 py-10 bg-surface hover:bg-background/60 ${d.estat === "DESCARTAT" ? "opacity-60" : ""}`}>
                <div className="flex items-start gap-8">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-text-primary leading-snug">{d.titol}</p>
                    {d.contingut && <p className="text-[12px] text-text-secondary mt-2 line-clamp-2">{d.contingut}</p>}
                    <div className="flex items-center gap-8 mt-6 flex-wrap text-[11px] text-text-secondary">
                      <EstatElementChip tipus="DEMANDA" estat={d.estat} />
                      {d.prioritat && <span className={`${CHIP} ${PRIORITAT_CFG[d.prioritat].color}`}>{PRIORITAT_LABEL[d.prioritat]}</span>}
                      {ds(d, "barri") && <span className="inline-flex items-center gap-3"><MapPin size={10} aria-hidden />{ds(d, "barri")}</span>}
                      {ds(d, "canal") && <span>{labelOpcio(CANALS_DEMANDA, ds(d, "canal"))}</span>}
                      {Number(ds(d, "recurrencia")) > 1 && <span className="inline-flex items-center gap-3 font-semibold text-text-primary" title="Vegades que s'ha repetit"><Repeat size={10} aria-hidden />×{ds(d, "recurrencia")}</span>}
                      <OrigenBadge origen={d.origen} detall={d.origenDetall} />
                      {mesura && (
                        <button type="button" onClick={() => anarA("mesures", { mesura: mesura.id })} className="inline-flex items-center gap-3 font-semibold text-green-700 hover:underline">
                          <ListChecks size={10} aria-hidden />{mesura.titol}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {potEditar && !mesura && d.estat !== "DESCARTAT" && (
                      <button type="button" onClick={() => convertir(d)} disabled={mut.convertir.isPending} className="inline-flex items-center gap-3 text-[11px] font-semibold text-brand hover:bg-brand-light px-6 py-3 rounded-small disabled:opacity-50">
                        <ArrowRight size={11} aria-hidden />Mesura
                      </button>
                    )}
                    <ElementAccions el={d} onEdit={() => editor.obrir("DEMANDA", d)} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editor.modal}
    </Card>
  );
}

// ─── Actes ───────────────────────────────────────────────────────────────────

function ActaItem({ acta, entitatsPerId }: { acta: ElementDTO; entitatsPerId: Map<string, ElementDTO> }) {
  const api = useApiPrograma();
  const { potIA, obrirIA, potModificar } = usePuntCtx();
  const editor = useElementEditor();
  const [obert, setObert] = useState(false);
  const resum = ds(acta, "resumIA");
  const acords = Array.isArray(acta.dades.acords) ? (acta.dades.acords as string[]) : [];
  const entitatIds = Array.isArray(acta.dades.entitatIds) ? (acta.dades.entitatIds as string[]) : [];
  const processada = !!ds(acta, "processadaIA");
  return (
    <li className="relative pl-24">
      <span className="absolute left-[6px] top-[6px] w-[11px] h-[11px] rounded-full bg-surface border-2 border-slate-500" aria-hidden />
      <div className="bg-surface border border-border rounded-card p-12 shadow-card">
        <div className="flex items-start gap-8">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-6 flex-wrap text-[11px] text-text-secondary">
              <span className="inline-flex items-center gap-3 font-semibold text-text-primary"><Calendar size={10} aria-hidden />{acta.data ? formatData(acta.data) : "Sense data"}</span>
              {ds(acta, "tipusReunio") && <span>· {labelOpcio(TIPUS_REUNIO, ds(acta, "tipusReunio"))}</span>}
              {ds(acta, "lloc") && <span>· {ds(acta, "lloc")}</span>}
              <EstatElementChip tipus="ACTA" estat={acta.estat} />
              {processada && <span className={`${CHIP} text-violet-700 bg-violet-50 border-violet-200`}><Sparkles size={9} aria-hidden />Processada</span>}
            </div>
            <p className="text-[13px] font-semibold text-text-primary mt-4">{acta.titol}</p>
            {entitatIds.length > 0 && (
              <div className="flex flex-wrap gap-4 mt-4">
                {entitatIds.map((id) => entitatsPerId.get(id)).filter(Boolean).map((e) => (
                  <span key={e!.id} className="inline-flex items-center gap-3 text-[10px] px-6 py-[1px] rounded-pill border border-border bg-background text-text-secondary"><Users size={9} aria-hidden />{e!.titol}</span>
                ))}
              </div>
            )}
            {resum ? <p className={`text-[12px] text-text-secondary mt-6 ${obert ? "" : "line-clamp-3"}`}>{resum}</p> : acta.contingut && !obert && <p className="text-[12px] text-text-secondary mt-6 line-clamp-2">{acta.contingut}</p>}
            {acords.length > 0 && (
              <ul className="mt-6 space-y-2">
                {(obert ? acords : acords.slice(0, 3)).map((a, i) => <li key={i} className="text-[12px] text-text-primary flex gap-6"><span className="text-green-600">✓</span>{a}</li>)}
                {!obert && acords.length > 3 && <li className="text-[11px] text-text-tertiary">+{acords.length - 3} acords més</li>}
              </ul>
            )}
            {obert && acta.contingut && (
              <div className="mt-10 border-t border-border pt-10 max-h-[360px] overflow-y-auto"><MarkdownView text={acta.contingut} /></div>
            )}
          </div>
          <ElementAccions el={acta} onEdit={potModificar(acta) ? () => editor.obrir("ACTA", acta) : undefined} />
        </div>
        <div className="flex items-center gap-6 mt-8 flex-wrap">
          {(acta.contingut || acords.length > 3 || (resum && resum.length > 200)) && (
            <button type="button" onClick={() => setObert((v) => !v)} className="inline-flex items-center gap-3 text-[11px] font-medium text-text-secondary hover:text-text-primary" aria-expanded={obert}>
              {obert ? <ChevronUp size={11} aria-hidden /> : <ChevronDown size={11} aria-hidden />}{obert ? "Amagar" : "Veure l'acta"}
            </button>
          )}
          {acta.fitxer && (
            <a href={urlFitxerElement(api, acta.id)} className="inline-flex items-center gap-3 text-[11px] font-medium text-text-secondary hover:text-brand" download>
              <Paperclip size={11} aria-hidden />{acta.fitxer.nom}<Download size={10} aria-hidden />
            </a>
          )}
          <span className="flex-1" />
          {potIA && (acta.contingut || acta.teTextExtret) && (
            <Button size="sm" variant="ghost" onClick={() => obrirIA({ operacio: "processar_acta", params: { elementId: acta.id }, titol: `Processar l'acta: ${acta.titol}`, descripcio: "Resum, acords, demandes i compromisos de l'acta." })}>
              <Sparkles size={12} className="text-violet-600" aria-hidden />{processada ? "Tornar a processar" : "Processar amb IA"}
            </Button>
          )}
        </div>
      </div>
      {editor.modal}
    </li>
  );
}

function NovaActaModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useApiPrograma();
  const { programaId, puntId, mut, potIA, obrirIA } = usePuntCtx();
  const invalida = useInvalidaPrograma();
  const { success, error } = useToast();
  const [mode, setMode] = useState<"text" | "fitxer">("text");
  const [titol, setTitol] = useState("");
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [tipusReunio, setTipusReunio] = useState("");
  const [text, setText] = useState("");
  const [fitxer, setFitxer] = useState<File | null>(null);
  const [pujant, setPujant] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = () => { setTitol(""); setText(""); setFitxer(null); setTipusReunio(""); };
  const valid = titol.trim().length > 1 && (mode === "text" ? text.trim().length > 0 : !!fitxer);

  const desa = async (processar: boolean) => {
    if (!valid) return;
    const dades = tipusReunio ? { tipusReunio } : {};
    try {
      let el: ElementDTO;
      if (mode === "fitxer" && fitxer) {
        setPujant(true);
        el = await pujarFitxerElement(api, programaId, fitxer, { tipus: "ACTA", titol: titol.trim(), puntIds: [puntId], data: data || null, dades });
        invalida(programaId, puntId);
      } else {
        el = await mut.crear.mutateAsync({ tipus: "ACTA", puntIds: [puntId], titol: titol.trim(), contingut: text.trim(), data: data || null, dades });
      }
      success("Acta afegida");
      reset();
      onClose();
      if (processar) obrirIA({ operacio: "processar_acta", params: { elementId: el.id }, titol: `Processar l'acta: ${el.titol}`, descripcio: "Resum, acords, demandes i compromisos de l'acta." });
    } catch (e) {
      error(missatgeError(e, "No s'ha pogut afegir l'acta"));
    } finally {
      setPujant(false);
    }
  };

  const carregant = pujant || mut.crear.isPending;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova acta de reunió"
      subtitle="L'acta queda al programa i vinculada a aquest punt."
      width={640}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel·lar</Button>
          <Button variant={potIA ? "secondary" : "primary"} size="sm" onClick={() => desa(false)} disabled={!valid} loading={carregant}>Afegir</Button>
          {potIA && <Button size="sm" onClick={() => desa(true)} disabled={!valid || carregant}><Sparkles size={12} aria-hidden />Afegir i processar amb IA</Button>}
        </>
      }
    >
      <Segmented value={mode} onChange={setMode} options={[{ key: "text", label: "Enganxar text", icon: ClipboardPaste }, { key: "fitxer", label: "Pujar fitxer", icon: Upload }]} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
        <div className="sm:col-span-2">
          <label htmlFor="acta-titol" className={LABEL}>Títol de la reunió *</label>
          <input id="acta-titol" data-autofocus className={INPUT} value={titol} onChange={(e) => setTitol(e.target.value)} placeholder="p.ex. Reunió amb l'AV del Centre" maxLength={300} />
        </div>
        <div>
          <label htmlFor="acta-data" className={LABEL}>Data</label>
          <input id="acta-data" type="date" className={INPUT} value={data} onChange={(e) => setData(e.target.value)} />
        </div>
        <div>
          <label htmlFor="acta-tipus" className={LABEL}>Tipus de reunió</label>
          <select id="acta-tipus" className={INPUT} value={tipusReunio} onChange={(e) => setTipusReunio(e.target.value)}>
            <option value="">—</option>
            {TIPUS_REUNIO.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      </div>
      {mode === "text" ? (
        <div>
          <label htmlFor="acta-text" className={LABEL}>Acta / notes *</label>
          <textarea id="acta-text" className={`${INPUT} min-h-[200px] resize-y`} value={text} onChange={(e) => setText(e.target.value)} placeholder="Enganxa aquí l'acta o les notes de la reunió" />
        </div>
      ) : (
        <div>
          <span className={LABEL}>Fitxer *</span>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) setFitxer(f); }}
            className="w-full flex flex-col items-center justify-center gap-6 border-2 border-dashed border-border rounded-card py-28 text-text-secondary hover:border-brand hover:text-brand transition-colors"
          >
            <Upload size={20} aria-hidden />
            <span className="text-[13px] font-medium">{fitxer ? fitxer.name : "Arrossega o clica per triar un fitxer"}</span>
            <span className="text-[11px] text-text-tertiary">PDF, DOCX o TXT · se n&apos;extraurà el text per a la IA</span>
          </button>
          <input ref={fileRef} type="file" className="hidden" accept=".pdf,.doc,.docx,.txt,.md,.odt" onChange={(e) => setFitxer(e.target.files?.[0] ?? null)} />
        </div>
      )}
    </Modal>
  );
}

function Actes({ entitatsPerId }: { entitatsPerId: Map<string, ElementDTO> }) {
  const { elementsDe, potCrear } = usePuntCtx();
  const [nova, setNova] = useState(false);
  const actes = elementsDe("ACTA").slice().sort((a, b) => (b.data ?? b.createdAt).localeCompare(a.data ?? a.createdAt));
  return (
    <Card>
      <BlocHeader icon={FileText} title="Actes de reunions" count={actes.length}>
        {potCrear("ACTA") && <Button size="sm" variant="secondary" onClick={() => setNova(true)}><Plus size={12} aria-hidden />Nova acta</Button>}
      </BlocHeader>
      {actes.length === 0 ? (
        <EmptyState icon={FileText} title="Cap acta vinculada" action={potCrear("ACTA") ? <Button size="sm" variant="dashed" onClick={() => setNova(true)}><Plus size={12} aria-hidden />Afegir una acta</Button> : undefined}>
          Enganxa o puja l&apos;acta d&apos;una reunió amb entitats o veïns. L&apos;assistent en pot extreure demandes, acords i tasques.
        </EmptyState>
      ) : (
        <ol className="relative space-y-12 before:absolute before:left-[11px] before:top-[8px] before:bottom-[8px] before:w-[2px] before:bg-border">
          {actes.map((a) => <ActaItem key={a.id} acta={a} entitatsPerId={entitatsPerId} />)}
        </ol>
      )}
      <NovaActaModal open={nova} onClose={() => setNova(false)} />
    </Card>
  );
}

// ─── Entitats ────────────────────────────────────────────────────────────────

function Entitats({ entitats }: { entitats: ElementDTO[] }) {
  const { programaId, puntId, potCrear, potEditar, mut } = usePuntCtx();
  const { success, error } = useToast();
  const editor = useElementEditor();
  const [vincular, setVincular] = useState(false);
  const totes = useElements(programaId, { tipus: ["ENTITAT"] }, { enabled: vincular });
  const disponibles = (totes.data?.items ?? []).filter((e) => !e.puntIds.includes(puntId) && e.estat !== "DESCARTAT");

  const enllaca = async (e: ElementDTO) => {
    try {
      await mut.actualitzar.mutateAsync({ id: e.id, puntIds: [...e.puntIds, puntId] });
      success(`«${e.titol}» vinculada al punt`);
    } catch (err) { error(missatgeError(err)); }
  };
  const desenllaca = async (e: ElementDTO) => {
    try {
      await mut.actualitzar.mutateAsync({ id: e.id, puntIds: e.puntIds.filter((x) => x !== puntId) });
      success("Entitat desvinculada del punt");
    } catch (err) { error(missatgeError(err)); }
  };

  return (
    <Card>
      <BlocHeader icon={Users} title="Entitats implicades" count={entitats.length}>
        {potEditar && <Button size="sm" variant="ghost" onClick={() => setVincular((v) => !v)}><Link2 size={12} aria-hidden />Vincular existent</Button>}
        {potCrear("ENTITAT") && <Button size="sm" variant="secondary" onClick={() => editor.obrir("ENTITAT")}><Plus size={12} aria-hidden />Nova entitat</Button>}
      </BlocHeader>
      {vincular && (
        <div className="mb-12 border border-border rounded-card p-10 bg-background/60">
          {totes.isLoading ? <ListSkeleton rows={1} /> : disponibles.length === 0 ? (
            <p className="text-[12px] text-text-tertiary">No hi ha altres entitats al programa per vincular.</p>
          ) : (
            <ul className="flex flex-wrap gap-6">
              {disponibles.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => enllaca(e)} className="inline-flex items-center gap-4 text-[12px] px-10 py-4 rounded-pill border border-border bg-surface hover:border-brand hover:text-brand">
                    <Plus size={11} aria-hidden />{e.titol}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {entitats.length === 0 ? (
        <EmptyState icon={Users} title="Cap entitat vinculada" action={potCrear("ENTITAT") ? <Button size="sm" variant="dashed" onClick={() => editor.obrir("ENTITAT")}><Plus size={12} aria-hidden />Afegir entitat</Button> : undefined}>
          Mapeja els actors implicats en aquest tema: AV, comerciants, AFA, entitats esportives… amb el seu posicionament i influència.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
          {entitats.map((e) => {
            const pos = ds(e, "posicionament");
            const inf = ds(e, "influencia");
            return (
              <div key={e.id} className="group border border-border rounded-card p-12 bg-surface">
                <div className="flex items-start gap-6">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-text-primary">{e.titol}</p>
                    <p className="text-[11px] text-text-tertiary">{[labelOpcio(TIPUS_ENTITAT, ds(e, "tipusEntitat")), ds(e, "barri")].filter(Boolean).join(" · ") || "—"}</p>
                  </div>
                  {potEditar && e.puntIds.length > 0 && !e.puntId && (
                    <IconBtn label="Desvincular del punt" onClick={() => desenllaca(e)} className="sm:opacity-0 sm:group-hover:opacity-100"><Unlink size={12} /></IconBtn>
                  )}
                  <ElementAccions el={e} onEdit={() => editor.obrir("ENTITAT", e)} />
                </div>
                <div className="flex items-center gap-6 mt-8 flex-wrap">
                  {pos && <span className={`${CHIP} ${POS_COLOR[pos] ?? POS_COLOR.DESCONEGUT}`}>{labelOpcio(POSICIONAMENTS, pos)}</span>}
                  {inf && <span className={`${CHIP} text-slate-700 bg-slate-50 border-slate-200`}>Influència {inf.toLowerCase()}</span>}
                  <EstatElementChip tipus="ENTITAT" estat={e.estat} />
                </div>
                {ds(e, "interessos") && <p className="text-[12px] text-text-secondary mt-6 line-clamp-2">{ds(e, "interessos")}</p>}
              </div>
            );
          })}
        </div>
      )}
      {editor.modal}
    </Card>
  );
}

export function EscoltaTab() {
  const { elementsDe, elementsLoading, elementsError, refetchElements } = usePuntCtx();
  const entitats = elementsDe("ENTITAT");
  const entitatsPerId = useMemo(() => new Map(entitats.map((e) => [e.id, e])), [entitats]);
  if (elementsLoading) return <ListSkeleton rows={5} />;
  if (elementsError) return <ErrorBox onRetry={refetchElements} />;
  return (
    <div className="space-y-16">
      <Demandes />
      <Actes entitatsPerId={entitatsPerId} />
      <Entitats entitats={entitats} />
    </div>
  );
}
