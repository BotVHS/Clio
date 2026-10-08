"use client";

/**
 * Pestanya "Text definitiu": editor amb vista prèvia i costat a costat,
 * desat versionat amb motiu (bloqueig optimista per versioBase), esborrany IA
 * comparat amb el text actual, reescriptura de la selecció i historial.
 */

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2, Circle, Columns2, Eye, FileCheck, Lock, PenLine, Save, Sparkles, Wand2, X, AlertTriangle, GitCompare,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ApiError, qk, useDesarTextDefinitiu } from "@/lib/hooks-programa";
import { OPERACIONS_PUNT, type ReescriureInstruccio } from "@/lib/programa/ia-contracte";
import { CardLabel, MarkdownView, Modal, Segmented, fa } from "../../ui";
import { INPUT, LABEL } from "../../ElementForm";
import { useRellotge } from "../MarkdownEditor";
import { DiffView, VersionsPanel } from "../VersionsPanel";
import { missatgeError, usePuntCtx } from "../PuntContext";

type Mode = "escriure" | "previsualitzar" | "costat";

const INSTRUCCIONS: { k: ReescriureInstruccio; l: string }[] = [
  { k: "MES_CONCRET", l: "Més concret" },
  { k: "MES_CURT", l: "Més curt" },
  { k: "TO_CAMPANYA", l: "To de campanya" },
  { k: "CORREGIR", l: "Corregir" },
];

function Requisits() {
  const { punt } = usePuntCtx();
  const item = (k: string) => punt.checklist.find((c) => c.key === k);
  const reqs = [
    { label: "Text definitiu desat", ok: punt.versioDefinitiu >= 1 },
    { label: item("text")?.label ?? "Text definitiu al dia", ok: !!item("text")?.ok },
    { label: item("mesures")?.label ?? "Almenys 3 mesures acceptades", ok: !!item("mesures")?.ok },
    { label: item("mesures_cost")?.label ?? "Mesures amb cost i calendari", ok: !!item("mesures_cost")?.ok },
    { label: "En revisió pel cap de llista", ok: punt.estat === "EN_REVISIO" || punt.estat === "APROVAT" },
  ];
  const fets = reqs.filter((r) => r.ok).length;
  return (
    <Card className="space-y-8">
      <div className="flex items-center"><CardLabel icon={FileCheck}>Requisits per aprovar</CardLabel><span className="flex-1" /><span className="text-[11px] font-semibold text-text-secondary tabular-nums -mt-8">{fets}/{reqs.length}</span></div>
      <ul className="space-y-4">
        {reqs.map((r) => (
          <li key={r.label} className="flex items-center gap-8 text-[12px]">
            {r.ok ? <CheckCircle2 size={13} className="text-green-600 flex-shrink-0" aria-label="Fet" /> : <Circle size={13} className="text-text-tertiary flex-shrink-0" aria-label="Pendent" />}
            <span className={r.ok ? "text-text-secondary" : "text-text-primary font-medium"}>{r.label}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function TextDefinitiuTab() {
  const { punt, programaId, potEditar, potIA, obrirIA, esborranyDefinitiu, setEsborranyDefinitiu } = usePuntCtx();
  const desar = useDesarTextDefinitiu(punt.id, programaId);
  const qc = useQueryClient();
  const { success, error } = useToast();
  useRellotge();
  const editable = potEditar && !punt.bloquejat;
  const [mode, setMode] = useState<Mode>(editable ? "escriure" : "previsualitzar");
  const [draft, setDraft] = useState(punt.textDefinitiu ?? "");
  const [origenIA, setOrigenIA] = useState(false);
  const [motiuObert, setMotiuObert] = useState(false);
  const [motiu, setMotiu] = useState("");
  const [seleccio, setSeleccio] = useState<{ ini: number; fi: number } | null>(null);
  const [instruccio, setInstruccio] = useState<ReescriureInstruccio>("MES_CONCRET");
  const [veureDiffIA, setVeureDiffIA] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const base = punt.textDefinitiu ?? "";
  const brut = draft !== base;
  const brutRef = useRef(brut);
  brutRef.current = brut;

  // Sincronitza el text del servidor si no hi ha canvis locals
  useEffect(() => { if (!brutRef.current) setDraft(punt.textDefinitiu ?? ""); }, [punt.textDefinitiu, punt.versioDefinitiu]);
  useEffect(() => { if (!editable && mode !== "previsualitzar") setMode("previsualitzar"); }, [editable, mode]);

  // Avís en sortir amb canvis sense desar
  useEffect(() => {
    if (!brut) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [brut]);

  const fesDesar = async () => {
    try {
      await desar.mutateAsync({ text: draft, motiu: motiu.trim() || null, versioBase: punt.versioDefinitiu, origen: origenIA ? "IA" : "MANUAL" });
      success(`Text definitiu desat (v${punt.versioDefinitiu + 1})`);
      setMotiuObert(false);
      setMotiu("");
      setOrigenIA(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === "CONFLICTE") {
        error("Algú altre ha desat el text mentrestant. S'ha carregat la versió nova; el teu text es manté a l'editor per comparar-lo.");
        qc.invalidateQueries({ queryKey: qk.punt(punt.id) });
        qc.invalidateQueries({ queryKey: qk.versions(punt.id) });
        setMotiuObert(false);
      } else {
        error(missatgeError(e, "No s'ha pogut desar el text"));
      }
    }
  };

  const redactar = () =>
    obrirIA({
      operacio: "redactar_definitiu",
      titol: OPERACIONS_PUNT.redactar_definitiu.label,
      descripcio: OPERACIONS_PUNT.redactar_definitiu.descripcio,
      onResultat: (r) => {
        if (typeof r.text === "string") setEsborranyDefinitiu({ text: r.text, avisos: Array.isArray(r.avisos) ? (r.avisos as string[]) : [] });
      },
    });

  const capturaSeleccio = () => {
    const ta = taRef.current;
    if (!ta) return;
    const { selectionStart: ini, selectionEnd: fi } = ta;
    setSeleccio(fi - ini > 3 ? { ini, fi } : null);
  };

  const reescriure = () => {
    if (!seleccio) return;
    const { ini, fi } = seleccio;
    const original = draft.slice(ini, fi);
    obrirIA({
      operacio: "reescriure",
      params: { text: original, instruccio },
      titol: `Reescriure: ${INSTRUCCIONS.find((i) => i.k === instruccio)?.l}`,
      descripcio: "Revisa la proposta abans de substituir el fragment seleccionat.",
      onResultat: (r) => {
        if (typeof r.text !== "string") return;
        const nou = r.text.trim();
        setDraft((d) => (d.slice(ini, fi) === original ? d.slice(0, ini) + nou + d.slice(fi) : d.replace(original, nou)));
        setSeleccio(null);
        success("Fragment substituït (pendent de desar)");
      },
    });
  };

  const ferServirEsborrany = () => {
    if (!esborranyDefinitiu) return;
    setDraft(esborranyDefinitiu.text);
    setOrigenIA(true);
    setEsborranyDefinitiu(null);
    setMode("escriure");
    success("Esborrany carregat a l'editor. Revisa'l i desa'l quan estigui a punt.");
  };

  const paraules = draft.trim() ? draft.trim().split(/\s+/).length : 0;

  const editor = (
    <div className="relative">
      <textarea
        ref={taRef}
        id="text-definitiu"
        aria-label="Text definitiu"
        className={`${INPUT} min-h-[520px] resize-y text-[14px] leading-[1.7] px-16 py-14`}
        value={draft}
        onChange={(e) => { setDraft(e.target.value); setSeleccio(null); }}
        onSelect={capturaSeleccio}
        onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (brut && draft.trim()) setMotiuObert(true); } }}
        placeholder={"## Diagnosi\n\n…\n\n## Què farem\n\n- Mesura 1…"}
      />
    </div>
  );

  return (
    <div className="space-y-16">
      <Card className="space-y-12">
        <div className="flex items-center gap-10 flex-wrap">
          <div className="min-w-0">
            <p className="text-[14px] font-bold text-text-primary flex items-center gap-6">
              Text definitiu
              {punt.bloquejat && <Lock size={13} className="text-green-700" aria-label="Bloquejat: punt aprovat" />}
            </p>
            <p className="text-[11px] text-text-tertiary">
              {punt.versioDefinitiu > 0 ? <>Versió vigent <strong className="text-text-secondary">v{punt.versioDefinitiu}</strong> · desat {fa(punt.textDefinitiuAt)}</> : "Encara no s'ha desat cap versió"}
              {brut && <span className="text-amber-700 font-semibold"> · canvis sense desar{origenIA ? " (esborrany IA)" : ""}</span>}
            </p>
          </div>
          <div className="flex-1" />
          <Segmented
            size="xs"
            value={mode}
            onChange={setMode}
            options={[
              ...(editable ? [{ key: "escriure" as const, label: "Escriure", icon: PenLine }] : []),
              { key: "previsualitzar" as const, label: "Previsualitzar", icon: Eye },
              ...(editable ? [{ key: "costat" as const, label: "Costat a costat", icon: Columns2 }] : []),
            ]}
          />
        </div>

        {editable && (
          <div className="flex items-center gap-6 flex-wrap">
            {potIA && (
              <Button size="sm" variant="secondary" onClick={redactar}><Sparkles size={12} className="text-violet-600" aria-hidden />Redactar amb IA</Button>
            )}
            {potIA && (mode === "escriure" || mode === "costat") && (
              <div className={`inline-flex items-center gap-4 border rounded-small pl-8 pr-2 py-2 transition-opacity ${seleccio ? "border-violet-200 bg-violet-50" : "border-border opacity-60"}`} title={seleccio ? undefined : "Selecciona un fragment del text per reescriure'l"}>
                <Wand2 size={12} className="text-violet-600" aria-hidden />
                <label htmlFor="instruccio" className="sr-only">Instrucció</label>
                <select id="instruccio" value={instruccio} onChange={(e) => setInstruccio(e.target.value as ReescriureInstruccio)} className="text-[11px] bg-transparent focus:outline-none" disabled={!seleccio}>
                  {INSTRUCCIONS.map((i) => <option key={i.k} value={i.k}>{i.l}</option>)}
                </select>
                <Button size="sm" variant="ghost" onClick={reescriure} disabled={!seleccio}>Reescriure selecció</Button>
              </div>
            )}
            <div className="flex-1" />
            {brut && <Button size="sm" variant="ghost" onClick={() => { setDraft(base); setOrigenIA(false); }}>Desfer canvis</Button>}
            <Button size="sm" onClick={() => setMotiuObert(true)} disabled={!brut || !draft.trim()} title="Ctrl+S"><Save size={12} aria-hidden />Desar versió</Button>
          </div>
        )}

        {punt.bloquejat && (
          <p className="flex items-center gap-8 text-[12px] text-green-800 bg-green-50 border border-green-200 rounded-small px-12 py-8">
            <Lock size={13} aria-hidden />El punt està aprovat: el text és de només lectura. Reobre&apos;l per modificar-lo.
          </p>
        )}
        {punt.textDesactualitzat && !punt.bloquejat && (
          <p className="flex items-center gap-8 text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-small px-12 py-8">
            <AlertTriangle size={13} aria-hidden />Hi ha mesures o objectius modificats després de la v{punt.versioDefinitiu}. Actualitza el text (pots regenerar-lo amb IA).
          </p>
        )}

        {/* Esborrany IA pendent de decidir */}
        {esborranyDefinitiu && (
          <div className="border border-violet-200 rounded-card bg-violet-50/40 p-14 space-y-12">
            <div className="flex items-center gap-8 flex-wrap">
              <Sparkles size={14} className="text-violet-600" aria-hidden />
              <p className="text-[13px] font-bold text-text-primary">Esborrany de l&apos;assistent IA</p>
              <span className="text-[11px] text-text-tertiary">No s&apos;ha desat: decideix si el fas servir.</span>
              <span className="flex-1" />
              <Button size="sm" variant="ghost" onClick={() => setVeureDiffIA((v) => !v)} aria-pressed={veureDiffIA}><GitCompare size={12} aria-hidden />{veureDiffIA ? "Costat a costat" : "Veure diferències"}</Button>
              <Button size="sm" variant="ghost" onClick={() => setEsborranyDefinitiu(null)}><X size={12} aria-hidden />Descartar</Button>
              {editable && <Button size="sm" onClick={ferServirEsborrany}>Fer servir aquest esborrany</Button>}
            </div>
            {esborranyDefinitiu.avisos.length > 0 && (
              <ul className="list-disc pl-18 text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-small py-8 pr-12 space-y-2">
                {esborranyDefinitiu.avisos.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            )}
            {veureDiffIA ? (
              <DiffView a={draft} b={esborranyDefinitiu.text} etiquetaA="Text actual" etiquetaB="Esborrany IA" />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
                <div className="min-w-0">
                  <p className={LABEL}>Text actual</p>
                  <div className="border border-border rounded-small bg-surface p-14 max-h-[520px] overflow-y-auto"><MarkdownView text={draft} empty="Sense text" /></div>
                </div>
                <div className="min-w-0">
                  <p className={LABEL}>Esborrany IA</p>
                  <div className="border border-violet-200 rounded-small bg-surface p-14 max-h-[520px] overflow-y-auto"><MarkdownView text={esborranyDefinitiu.text} /></div>
                </div>
              </div>
            )}
          </div>
        )}

        {mode === "escriure" && editable && editor}
        {mode === "previsualitzar" && (
          <div className="border border-border rounded-small px-20 py-16 min-h-[320px] bg-surface">
            <MarkdownView text={draft} empty={editable ? "Encara no hi ha text definitiu. Escriu-lo o redacta'l amb l'assistent IA a partir de la fitxa i les mesures acceptades." : "Encara no hi ha text definitiu."} />
          </div>
        )}
        {mode === "costat" && editable && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
            {editor}
            <div className="border border-border rounded-small px-16 py-14 bg-background/40 max-h-[720px] overflow-y-auto"><MarkdownView text={draft} empty="La vista prèvia apareixerà aquí." /></div>
          </div>
        )}
        <p className="text-[10px] text-text-tertiary flex justify-between">
          <span>Markdown: ## títols, **negreta**, llistes amb -. {editable && "Ctrl+S per desar."}</span>
          <span className="tabular-nums">{paraules} paraules</span>
        </p>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_260px] gap-16 items-start">
        <VersionsPanel textActual={draft} onRestaurat={() => { setDraft(base); setOrigenIA(false); brutRef.current = false; }} />
        <Requisits />
      </div>

      <Modal
        open={motiuObert}
        onClose={() => setMotiuObert(false)}
        title={`Desar com a v${punt.versioDefinitiu + 1}`}
        subtitle="Es crearà una nova versió a l'historial."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setMotiuObert(false)}>Cancel·lar</Button>
            <Button size="sm" onClick={fesDesar} loading={desar.isPending}><Save size={12} aria-hidden />Desar versió</Button>
          </>
        }
      >
        <div>
          <label htmlFor="motiu-versio" className={LABEL}>Motiu del canvi (opcional)</label>
          <input id="motiu-versio" data-autofocus className={INPUT} value={motiu} maxLength={200} onChange={(e) => setMotiu(e.target.value)}
            placeholder={origenIA ? "Redactat amb l'assistent IA" : "p.ex. Incorporades les mesures de mobilitat"}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); fesDesar(); } }} />
          {origenIA && <p className="text-[11px] text-violet-700 mt-6 flex items-center gap-4"><Sparkles size={10} aria-hidden />La versió quedarà marcada com a redactada amb IA.</p>}
        </div>
      </Modal>
    </div>
  );
}
