"use client";

/**
 * Pestanya "Seguiment": tasques, comentaris, notes i documents, activitat.
 */

import { useRef, useState } from "react";
import { Activity, Calendar, CheckSquare, Download, MessageSquare, Paperclip, Plus, StickyNote, Upload, ChevronDown, ChevronUp, Check } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { pujarFitxerElement, urlFitxerElement, useApiPrograma, useInvalidaPrograma } from "@/lib/hooks-programa";
import { PRIORITAT_LABEL } from "@/lib/programa/constants";
import type { ElementDTO } from "@/lib/programa/types";
import { Avatar, CHIP, EmptyState, MarkdownView, OrigenBadge, PRIORITAT_CFG, esVencuda, fa, formatData } from "../../ui";
import { INPUT } from "../../ElementForm";
import { ActivitatTimeline } from "../ActivitatTimeline";
import { ComentarisThread } from "../ComentarisThread";
import { BlocHeader, ElementAccions, ErrorBox, ListSkeleton, ds, useElementEditor } from "../shared";
import { missatgeError, usePuntCtx } from "../PuntContext";

type FiltreT = "totes" | "meves" | "pendents" | "fetes";

function Tasques() {
  const { elementsDe, elementsLoading, elementsError, refetchElements, potCrear, potModificar, mut, puntId, assignables, userId, patchElements } = usePuntCtx();
  const { success, error } = useToast();
  const editor = useElementEditor();
  const [titol, setTitol] = useState("");
  const [assignat, setAssignat] = useState("");
  const [limit, setLimit] = useState("");
  const [filtre, setFiltre] = useState<FiltreT>("pendents");

  const tasques = elementsDe("TASCA").filter((t) => t.estat !== "DESCARTAT");
  const feta = (t: ElementDTO) => t.estat === "ACCEPTAT";
  const comptes: Record<FiltreT, number> = {
    totes: tasques.length,
    meves: tasques.filter((t) => t.assignat?.id === userId).length,
    pendents: tasques.filter((t) => !feta(t)).length,
    fetes: tasques.filter(feta).length,
  };
  const visibles = tasques
    .filter((t) => (filtre === "meves" ? t.assignat?.id === userId : filtre === "pendents" ? !feta(t) : filtre === "fetes" ? feta(t) : true))
    .slice()
    .sort((a, b) => Number(feta(a)) - Number(feta(b)) || (a.dataLimit ?? "9999").localeCompare(b.dataLimit ?? "9999") || b.createdAt.localeCompare(a.createdAt));

  const afegir = async () => {
    const t = titol.trim();
    if (!t) return;
    try {
      await mut.crear.mutateAsync({ tipus: "TASCA", puntId, titol: t, assignatId: assignat || null, dataLimit: limit || null });
      setTitol(""); setLimit("");
      success("Tasca afegida");
    } catch (e) { error(missatgeError(e, "No s'ha pogut afegir la tasca")); }
  };

  const toggle = (t: ElementDTO) => {
    const nou = feta(t) ? "PENDENT" : "ACCEPTAT";
    const rollback = patchElements((els) => els.map((e) => (e.id === t.id ? { ...e, estat: nou } : e)));
    mut.actualitzar.mutate({ id: t.id, estat: nou }, { onError: (e) => { rollback(); error(missatgeError(e)); } });
  };

  const FILTRES: { k: FiltreT; l: string }[] = [{ k: "totes", l: "Totes" }, { k: "meves", l: "Meves" }, { k: "pendents", l: "Pendents" }, { k: "fetes", l: "Fetes" }];

  return (
    <Card>
      <BlocHeader icon={CheckSquare} title="Tasques" count={comptes.pendents} hint={<span className="text-[11px] text-text-tertiary">pendents</span>} />
      {potCrear("TASCA") && (
        <form className="flex flex-col sm:flex-row gap-6 mb-12" onSubmit={(e) => { e.preventDefault(); afegir(); }}>
          <input className={INPUT} value={titol} onChange={(e) => setTitol(e.target.value)} placeholder="Nova tasca i prem Enter" aria-label="Nova tasca" />
          <select className={`${INPUT} sm:w-[170px] py-5 text-[12px]`} value={assignat} onChange={(e) => setAssignat(e.target.value)} aria-label="Responsable">
            <option value="">Sense assignar</option>
            {assignables.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <input type="date" className={`${INPUT} sm:w-[150px] py-5 text-[12px]`} value={limit} onChange={(e) => setLimit(e.target.value)} aria-label="Data límit" />
          <Button size="sm" type="submit" disabled={!titol.trim()} loading={mut.crear.isPending}><Plus size={12} aria-hidden />Afegir</Button>
        </form>
      )}
      <div className="flex items-center gap-4 mb-10 flex-wrap" role="group" aria-label="Filtre de tasques">
        {FILTRES.map((f) => (
          <button key={f.k} type="button" onClick={() => setFiltre(f.k)} aria-pressed={filtre === f.k}
            className={`inline-flex items-center gap-4 text-[11px] font-medium px-8 py-3 rounded-pill border ${filtre === f.k ? "bg-brand text-white border-brand" : "bg-surface text-text-secondary border-border hover:text-text-primary"}`}>
            {f.l}<span className={`tabular-nums ${filtre === f.k ? "text-white/80" : "text-text-tertiary"}`}>{comptes[f.k]}</span>
          </button>
        ))}
      </div>
      {elementsLoading ? <ListSkeleton rows={3} /> : elementsError ? <ErrorBox onRetry={refetchElements} /> : visibles.length === 0 ? (
        <EmptyState icon={CheckSquare} title={filtre === "fetes" ? "Cap tasca feta encara" : filtre === "meves" ? "No tens tasques assignades" : "Cap tasca pendent"}>
          Repartiu la feina per desenvolupar el punt: dades a buscar, reunions a fer, textos a revisar…
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border border border-border rounded-card overflow-hidden">
          {visibles.map((t) => {
            const vencuda = !feta(t) && esVencuda(t.dataLimit);
            const pot = potModificar(t);
            return (
              <li key={t.id} className="group flex items-center gap-10 px-12 py-8 bg-surface hover:bg-background/60">
                <span
                  role="checkbox"
                  aria-checked={feta(t)}
                  aria-label={`${feta(t) ? "Marcar com a pendent" : "Marcar com a feta"}: ${t.titol}`}
                  aria-disabled={!pot}
                  tabIndex={pot ? 0 : -1}
                  onClick={() => pot && toggle(t)}
                  onKeyDown={(e) => { if (pot && (e.key === " " || e.key === "Enter")) { e.preventDefault(); toggle(t); } }}
                  className={`w-[18px] h-[18px] rounded-[5px] border-2 flex items-center justify-center flex-shrink-0 transition-colors ${pot ? "cursor-pointer" : "cursor-default opacity-60"} ${feta(t) ? "bg-green-600 border-green-600 text-white" : "border-text-tertiary hover:border-brand"}`}
                >
                  {feta(t) && <Check size={11} strokeWidth={3} aria-hidden />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`text-[13px] leading-snug ${feta(t) ? "line-through text-text-tertiary" : "text-text-primary"}`}>{t.titol}</p>
                  <div className="flex items-center gap-6 mt-2 text-[11px] text-text-tertiary flex-wrap">
                    {t.dataLimit && (
                      <span className={`inline-flex items-center gap-3 ${vencuda ? "text-red-600 font-semibold" : ""}`}><Calendar size={10} aria-hidden />{formatData(t.dataLimit, { day: "numeric", month: "short" })}{vencuda ? " · vençuda" : ""}</span>
                    )}
                    {t.prioritat && <span className={`${CHIP} ${PRIORITAT_CFG[t.prioritat].color}`}>{PRIORITAT_LABEL[t.prioritat]}</span>}
                    <OrigenBadge origen={t.origen} detall={t.origenDetall} />
                  </div>
                </div>
                {t.assignat ? <Avatar nom={t.assignat.name} size={22} /> : <span className="text-[10px] text-text-tertiary hidden sm:inline">Sense assignar</span>}
                <span className="sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity"><ElementAccions el={t} onEdit={() => editor.obrir("TASCA", t)} /></span>
              </li>
            );
          })}
        </ul>
      )}
      {editor.modal}
    </Card>
  );
}

function NotaItem({ n, onEdit }: { n: ElementDTO; onEdit: () => void }) {
  const api = useApiPrograma();
  const [obert, setObert] = useState(false);
  const sub = ds(n, "subtipus");
  return (
    <li className="px-12 py-10 bg-surface">
      <div className="flex items-start gap-8">
        <StickyNote size={14} className="text-amber-500 mt-[2px] flex-shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-text-primary">{n.titol}</p>
          <div className="flex items-center gap-6 mt-2 text-[11px] text-text-tertiary flex-wrap">
            {sub && <span>{sub === "BONA_PRACTICA" ? "Bona pràctica" : sub === "DOCUMENT_TREBALL" ? "Document de treball" : "Nota"}</span>}
            {ds(n, "municipiReferent") && <span>· {ds(n, "municipiReferent")}</span>}
            <span>· {n.autor?.name ?? "—"} · {fa(n.createdAt)}</span>
            <OrigenBadge origen={n.origen} />
          </div>
          {n.contingut && (
            <div className={`mt-6 ${obert ? "" : "max-h-[60px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_50%,transparent)]"}`}><MarkdownView text={n.contingut} /></div>
          )}
          <div className="flex items-center gap-8 mt-4">
            {n.contingut && n.contingut.length > 160 && (
              <button type="button" onClick={() => setObert((v) => !v)} className="inline-flex items-center gap-3 text-[11px] font-medium text-text-secondary hover:text-text-primary" aria-expanded={obert}>
                {obert ? <ChevronUp size={11} aria-hidden /> : <ChevronDown size={11} aria-hidden />}{obert ? "Menys" : "Llegir més"}
              </button>
            )}
            {n.fitxer && (
              <a href={urlFitxerElement(api, n.id)} download className="inline-flex items-center gap-3 text-[11px] font-medium text-text-secondary hover:text-brand">
                <Paperclip size={11} aria-hidden />{n.fitxer.nom}{n.fitxer.mida ? ` · ${Math.max(1, Math.round(n.fitxer.mida / 1024))} kB` : ""}<Download size={10} aria-hidden />
              </a>
            )}
          </div>
        </div>
        <ElementAccions el={n} onEdit={onEdit} />
      </div>
    </li>
  );
}

function Notes() {
  const api = useApiPrograma();
  const { elementsDe, potCrear, programaId, puntId } = usePuntCtx();
  const invalida = useInvalidaPrograma();
  const { success, error } = useToast();
  const editor = useElementEditor();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pujant, setPujant] = useState(false);
  const notes = elementsDe("NOTA").filter((n) => n.estat !== "DESCARTAT").slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const puja = async (f: File) => {
    setPujant(true);
    try {
      await pujarFitxerElement(api, programaId, f, { tipus: "NOTA", titol: f.name.replace(/\.[^.]+$/, ""), puntId, dades: { subtipus: "DOCUMENT_TREBALL" } });
      invalida(programaId, puntId);
      success("Document pujat");
    } catch (e) { error(missatgeError(e, "No s'ha pogut pujar el document")); }
    finally { setPujant(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  return (
    <Card>
      <BlocHeader icon={StickyNote} title="Notes i documents" count={notes.length}>
        {potCrear("NOTA") && (
          <>
            <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()} loading={pujant}><Upload size={12} aria-hidden />Pujar document</Button>
            <Button size="sm" variant="secondary" onClick={() => editor.obrir("NOTA")}><Plus size={12} aria-hidden />Nova nota</Button>
            <input ref={fileRef} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) puja(f); }} aria-label="Fitxer a pujar" />
          </>
        )}
      </BlocHeader>
      {notes.length === 0 ? (
        <EmptyState icon={StickyNote} title="Sense notes">
          Desa bones pràctiques d&apos;altres municipis, notes de treball o documents de suport.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border border border-border rounded-card overflow-hidden">
          {notes.map((n) => <NotaItem key={n.id} n={n} onEdit={() => editor.obrir("NOTA", n)} />)}
        </ul>
      )}
      {editor.modal}
    </Card>
  );
}

export function SeguimentTab() {
  const { programaId, puntId, punt } = usePuntCtx();
  return (
    <div className="space-y-16">
      <Tasques />
      <Card>
        <BlocHeader icon={MessageSquare} title="Comentaris" count={punt.comptadors.comentarisOberts} hint={<span className="text-[11px] text-text-tertiary">oberts</span>} />
        <ComentarisThread />
      </Card>
      <Notes />
      <Card>
        <BlocHeader icon={Activity} title="Activitat" />
        <ActivitatTimeline programaId={programaId} puntId={puntId} />
      </Card>
    </div>
  );
}
