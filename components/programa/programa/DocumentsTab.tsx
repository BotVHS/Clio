"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle, BookOpen, CheckCircle2, Download, Eye, FileText, Lightbulb, Megaphone, PenLine, Save, ScrollText, ShieldCheck, Undo2, Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { urlExportPrograma, useActualitzarPrograma, useApiPrograma, useInvalidaPrograma, type DocumentPrograma } from "@/lib/hooks-programa";
import type { ResultatsPrograma } from "@/lib/programa/ia-contracte";
import { CardLabel, EixDot, EstatPuntChip, MarkdownView, SectionHeader, Segmented, formatData, fa } from "../ui";
import { ABAST_OPCIONS, BotoIA, IAProgress, INPUT, extraAbast, missatgeError, useRutesPrograma, useIA, type AbastDocument } from "./shared";
import { CodiChip } from "./PuntCard";
import type { ProgramaCtx } from "./ProgramaWorkspace";

const DOCS: { key: DocumentPrograma; titol: string; descripcio: string; icon: typeof FileText }[] = [
  { key: "programa_complet", titol: "Programa complet", descripcio: "Document final amb carta del cap de llista, resum executiu, eixos, punts, mesures, calendari i indicadors.", icon: BookOpen },
  { key: "argumentari", titol: "Argumentari de campanya", descripcio: "Missatges clau, crítiques previsibles amb resposta i Q&A de cada punt, per a portaveus i candidats.", icon: Megaphone },
];

function DocumentCard({ programaId, doc, exportar }: { programaId: string; doc: (typeof DOCS)[number]; exportar: boolean }) {
  const rutes = useRutesPrograma();
  const api = useApiPrograma();
  const [abast, setAbast] = useState<AbastDocument>("aprovats");
  const extra = extraAbast(abast);
  const I = doc.icon;
  const qs = new URLSearchParams({ document: doc.key, ...extra }).toString();
  return (
    <Card className="flex flex-col gap-12">
      <div className="flex items-start gap-12">
        <div className="w-[40px] h-[40px] rounded-card bg-gradient-to-br from-slate-600 to-slate-800 text-white flex items-center justify-center flex-shrink-0"><I size={18} aria-hidden /></div>
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold text-text-primary">{doc.titol}</h3>
          <p className="text-[12px] text-text-secondary mt-2 leading-relaxed">{doc.descripcio}</p>
        </div>
      </div>
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-6">Punts inclosos</p>
        <Segmented<AbastDocument> size="xs" value={abast} onChange={setAbast} options={ABAST_OPCIONS} />
      </div>
      <div className="flex items-center gap-8 flex-wrap mt-auto pt-10 border-t border-border">
        <Link href={rutes.documentPrograma(programaId, qs)} className="inline-flex items-center gap-6 px-10 py-5 text-[12px] font-medium rounded-small bg-brand text-white hover:bg-brand-hover shadow-sm transition-colors">
          <Eye size={12} aria-hidden /> Previsualitzar
        </Link>
        {exportar && (
          <>
            <a href={urlExportPrograma(api, programaId, doc.key, "docx", extra)} className="inline-flex items-center gap-6 px-10 py-5 text-[12px] font-medium rounded-small bg-surface border border-border text-text-primary hover:bg-background shadow-card transition-colors">
              <Download size={12} aria-hidden /> DOCX
            </a>
            <a href={urlExportPrograma(api, programaId, doc.key, "md", extra)} className="inline-flex items-center gap-6 px-10 py-5 text-[12px] font-medium rounded-small text-text-secondary hover:text-text-primary hover:bg-background transition-colors">
              <Download size={12} aria-hidden /> Markdown
            </a>
          </>
        )}
      </div>
    </Card>
  );
}

function TextProgramaEditor({
  ctx, camp, titol, descripcio, operacio, icon,
}: {
  ctx: ProgramaCtx;
  camp: "textIntroduccio" | "resumExecutiu";
  titol: string;
  descripcio: string;
  operacio: "introduccio" | "resum_executiu";
  icon: typeof FileText;
}) {
  const { programa } = ctx;
  const cap = programa.capacitats;
  const toast = useToast();
  const actualitzar = useActualitzarPrograma(programa.id);
  const ia = useIA<{ text: string }>();
  const desat = programa[camp] ?? "";
  const [text, setText] = useState(desat);
  const [mode, setMode] = useState<"editar" | "previsualitzar">(desat ? "previsualitzar" : "editar");
  const [abansIA, setAbansIA] = useState<string | null>(null);

  // Si el valor desat canvia (per exemple després de desar), sincronitza si no hi ha canvis locals
  const [base, setBase] = useState(desat);
  useEffect(() => {
    if (desat !== base) {
      if (text === base) setText(desat);
      setBase(desat);
    }
  }, [desat, base, text]);

  const brut = text !== desat;
  const potEditar = cap.gestionar;

  const redacta = async () => {
    const r = await ia.run({ programa: programa.id }, operacio);
    if (r?.text) {
      setAbansIA(text);
      setText(r.text);
      setMode("editar");
      toast.success("Esborrany generat. Revisa'l i desa'l quan estigui a punt");
    }
  };

  const desa = async () => {
    try {
      await actualitzar.mutateAsync({ [camp]: text.trim() || null } as Partial<typeof programa>);
      setAbansIA(null);
      toast.success(`${titol} desat`);
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut desar"));
    }
  };

  const paraules = text.trim() ? text.trim().split(/\s+/).length : 0;

  if (!potEditar) {
    return (
      <Card>
        <CardLabel icon={icon}>{titol}</CardLabel>
        <MarkdownView text={desat} empty="Encara no s'ha redactat." />
      </Card>
    );
  }

  return (
    <Card className="space-y-12">
      <div className="flex items-start gap-8 flex-wrap">
        <div className="min-w-0 flex-1">
          <CardLabel icon={icon}>{titol}</CardLabel>
          <p className="text-[12px] text-text-secondary -mt-4">{descripcio}</p>
        </div>
        <Segmented size="xs" value={mode} onChange={setMode} options={[{ key: "editar", label: "Editar", icon: PenLine }, { key: "previsualitzar", label: "Previsualitzar", icon: Eye }]} />
      </div>
      {mode === "editar" ? (
        <div>
          <label htmlFor={`doc-${camp}`} className="sr-only">{titol}</label>
          <textarea
            id={`doc-${camp}`}
            className={`${INPUT} min-h-[220px] resize-y leading-relaxed`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Admet Markdown: **negreta**, llistes amb -, títols amb ##…"
            onKeyDown={(e) => { if (e.key === "s" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (brut) desa(); } }}
          />
        </div>
      ) : (
        <div className="border border-border rounded-small px-14 py-12 bg-background/40 min-h-[120px]">
          <MarkdownView text={text} empty="Encara no hi ha text." />
        </div>
      )}
      <IAProgress running={ia.running} steps={ia.steps} error={ia.error} onCancel={ia.cancel} />
      <div className="flex items-center gap-8 flex-wrap">
        {cap.ia && <BotoIA onClick={redacta} loading={ia.running}>Redactar amb IA</BotoIA>}
        {abansIA !== null && (
          <Button size="sm" variant="ghost" onClick={() => { setText(abansIA); setAbansIA(null); }}><Undo2 size={12} aria-hidden /> Recuperar el text anterior</Button>
        )}
        <span className="text-[11px] text-text-tertiary ml-auto tabular-nums">{paraules} paraules{brut ? " · canvis sense desar" : ""}</span>
        <Button size="sm" variant="ghost" onClick={() => setText(desat)} disabled={!brut}>Desfer</Button>
        <Button size="sm" onClick={desa} loading={actualitzar.isPending} disabled={!brut}><Save size={12} aria-hidden /> Desar</Button>
      </div>
    </Card>
  );
}

type Coherencia = ResultatsPrograma["coherencia"];

function llegeixCoherencia(a: unknown): Coherencia | null {
  if (!a || typeof a !== "object") return null;
  const o = a as Record<string, unknown>;
  const c = (o.coherencia && typeof o.coherencia === "object" ? o.coherencia : o) as Partial<Coherencia>;
  if (!c.resum && !Array.isArray(c.contradiccions) && !Array.isArray(c.recomanacions)) return null;
  return {
    resum: c.resum ?? "",
    contradiccions: Array.isArray(c.contradiccions) ? c.contradiccions : [],
    alineament: Array.isArray(c.alineament) ? c.alineament : [],
    riscosPressupostaris: Array.isArray(c.riscosPressupostaris) ? c.riscosPressupostaris : [],
    cobertura: Array.isArray(c.cobertura) ? c.cobertura : [],
    recomanacions: Array.isArray(c.recomanacions) ? c.recomanacions : [],
  };
}

const VALORACIO_CFG: Record<string, { label: string; cls: string }> = {
  ALINEAT: { label: "Alineat", cls: "text-green-700 bg-green-50 border-green-200" },
  PARCIAL: { label: "Parcial", cls: "text-amber-700 bg-amber-50 border-amber-200" },
  DESALINEAT: { label: "Desalineat", cls: "text-red-700 bg-red-50 border-red-200" },
};

function AnalisiCoherencia({ ctx }: { ctx: ProgramaCtx }) {
  const rutes = useRutesPrograma();
  const { programa, punts } = ctx;
  const cap = programa.capacitats;
  const inv = useInvalidaPrograma();
  const toast = useToast();
  const ia = useIA<Coherencia>();
  const puntMap = useMemo(() => new Map(punts.map((p) => [p.id, p])), [punts]);
  const analisi = llegeixCoherencia(ia.resultat) ?? llegeixCoherencia(programa.analisiIA);
  const data = ia.resultat ? new Date().toISOString() : programa.analisiIAAt;

  const executa = async () => {
    const r = await ia.run({ programa: programa.id }, "coherencia");
    if (r) {
      inv(programa.id);
      toast.success("Anàlisi de coherència actualitzada");
    }
  };

  const puntRef = (id: string) => {
    const p = puntMap.get(id);
    if (!p) return null;
    return (
      <Link key={id} href={rutes.punt(programa.id, p.id)} className="inline-flex items-center gap-4 text-[10px] font-medium px-7 py-[2px] rounded-pill border border-border bg-surface text-text-secondary hover:border-brand hover:text-brand max-w-[220px]">
        <span className="font-mono">{p.codi}</span><span className="truncate">{p.titol}</span>
      </Link>
    );
  };

  return (
    <Card className="space-y-14">
      <div className="flex items-start gap-10 flex-wrap">
        <div className="w-[34px] h-[34px] rounded-card bg-violet-100 text-violet-700 flex items-center justify-center flex-shrink-0"><ShieldCheck size={16} aria-hidden /></div>
        <div className="min-w-0 flex-1">
          <h3 className="text-[14px] font-semibold text-text-primary">Anàlisi de coherència</h3>
          <p className="text-[12px] text-text-secondary mt-2">Contradiccions entre punts, alineament amb el partit, riscos pressupostaris i recomanacions.</p>
          {data && analisi && <p className="text-[11px] text-text-tertiary mt-3">Darrera anàlisi: {formatData(data, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })} ({fa(data)})</p>}
        </div>
        {cap.ia && <BotoIA onClick={executa} loading={ia.running}>{analisi ? "Tornar a analitzar" : "Analitzar el programa"}</BotoIA>}
      </div>
      <IAProgress running={ia.running} steps={ia.steps} error={ia.error} onCancel={ia.cancel} />

      {!analisi && !ia.running && (
        <p className="text-[12px] text-text-tertiary border border-dashed border-border rounded-small px-14 py-12">
          {cap.ia ? "Encara no s'ha fet cap anàlisi. Executa-la quan el programa tingui uns quants punts desenvolupats." : "Encara no s'ha fet cap anàlisi de coherència."}
        </p>
      )}

      {analisi && (
        <div className="space-y-16">
          {analisi.resum && <div className="bg-background border border-border rounded-small px-14 py-12"><MarkdownView text={analisi.resum} /></div>}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-14">
            <div>
              <CardLabel icon={AlertTriangle}>Contradiccions ({analisi.contradiccions.length})</CardLabel>
              {analisi.contradiccions.length === 0 ? (
                <p className="text-[12px] text-green-700 flex items-center gap-5"><CheckCircle2 size={12} aria-hidden />No s&apos;han detectat contradiccions.</p>
              ) : (
                <ul className="space-y-8">
                  {analisi.contradiccions.map((c, i) => (
                    <li key={i} className="border border-red-200 bg-red-50/50 rounded-small px-10 py-8">
                      <p className="text-[12px] text-text-primary">{c.descripcio}</p>
                      {c.puntIds.length > 0 && <div className="flex flex-wrap gap-4 mt-6">{c.puntIds.map((id) => puntRef(id))}</div>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <CardLabel icon={Wallet}>Riscos pressupostaris ({analisi.riscosPressupostaris.length})</CardLabel>
              {analisi.riscosPressupostaris.length === 0 ? (
                <p className="text-[12px] text-text-tertiary">Cap risc destacat.</p>
              ) : (
                <ul className="space-y-6">
                  {analisi.riscosPressupostaris.map((r, i) => (
                    <li key={i} className="flex items-start gap-8 text-[12px] text-text-primary"><span className="w-[6px] h-[6px] rounded-full bg-amber-500 mt-[6px] flex-shrink-0" aria-hidden />{r}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {analisi.alineament.length > 0 && (
            <div>
              <CardLabel icon={ScrollText}>Alineament amb el partit</CardLabel>
              <ul className="divide-y divide-border border border-border rounded-small">
                {analisi.alineament.map((a, i) => {
                  const cfg = VALORACIO_CFG[a.valoracio] ?? VALORACIO_CFG.PARCIAL;
                  return (
                    <li key={i} className="flex items-start gap-10 px-10 py-8">
                      <span className={`text-[10px] font-semibold px-7 py-[2px] rounded-pill border flex-shrink-0 ${cfg.cls}`}>{cfg.label}</span>
                      <div className="min-w-0 flex-1">
                        {puntRef(a.puntId)}
                        <p className="text-[12px] text-text-secondary mt-3">{a.comentari}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {analisi.recomanacions.length > 0 && (
            <div>
              <CardLabel icon={Lightbulb}>Recomanacions</CardLabel>
              <ol className="space-y-6 list-decimal pl-20 text-[12px] text-text-primary">
                {analisi.recomanacions.map((r, i) => <li key={i}>{r}</li>)}
              </ol>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export function DocumentsTab({ ctx }: { ctx: ProgramaCtx }) {
  const rutes = useRutesPrograma();
  const { programa, punts, eixos } = ctx;
  const cap = programa.capacitats;
  const eixMap = new Map(eixos.map((e) => [e.id, e]));
  const ordreEix = new Map(eixos.map((e, i) => [e.id, i]));
  const llista = punts
    .filter((p) => p.estat !== "DESCARTAT")
    .slice()
    .sort((a, b) => (ordreEix.get(a.eixId ?? "") ?? 999) - (ordreEix.get(b.eixId ?? "") ?? 999) || a.ordre - b.ordre);

  const docUrl = (puntId: string, d: string) => rutes.documentPunt(programa.id, puntId, `document=${d}`);

  return (
    <div className="space-y-24">
      <section className="space-y-12">
        <SectionHeader icon={BookOpen} title="Documents del programa" />
        {!cap.exportar && <p className="text-[12px] text-text-tertiary">Pots previsualitzar els documents; la descàrrega requereix el permís d&apos;exportació.</p>}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
          {DOCS.map((d) => <DocumentCard key={d.key} programaId={programa.id} doc={d} exportar={cap.exportar} />)}
        </div>
      </section>

      <section className="space-y-12">
        <SectionHeader icon={PenLine} title="Textos del document" />
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-12">
          <TextProgramaEditor ctx={ctx} camp="textIntroduccio" titol="Carta del cap de llista" descripcio="Pròleg en primera persona que obre el programa complet." operacio="introduccio" icon={PenLine} />
          <TextProgramaEditor ctx={ctx} camp="resumExecutiu" titol="Resum executiu" descripcio="Síntesi del programa: prioritats, compromisos estrella i model de municipi." operacio="resum_executiu" icon={FileText} />
        </div>
      </section>

      <section className="space-y-12">
        <SectionHeader icon={ShieldCheck} title="Revisió estratègica" />
        <AnalisiCoherencia ctx={ctx} />
      </section>

      <section className="space-y-12">
        <SectionHeader icon={FileText} title="Documents per punt" count={llista.length} />
        {llista.length === 0 ? (
          <p className="text-[12px] text-text-tertiary">Encara no hi ha punts.</p>
        ) : (
          <div className="bg-surface border border-border rounded-card shadow-card overflow-x-auto">
            <table className="w-full text-[12px] min-w-[720px]">
              <thead>
                <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-text-tertiary border-b border-border bg-background/60">
                  <th scope="col" className="px-12 py-9 w-[64px]">Codi</th>
                  <th scope="col" className="px-12 py-9">Punt</th>
                  <th scope="col" className="px-12 py-9">Estat</th>
                  <th scope="col" className="px-12 py-9 text-right">Documents</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {llista.map((p) => {
                  const eix = p.eixId ? eixMap.get(p.eixId) : null;
                  return (
                    <tr key={p.id} className="hover:bg-background transition-colors">
                      <td className="px-12 py-9"><CodiChip codi={p.codi} /></td>
                      <td className="px-12 py-9">
                        <Link href={rutes.punt(programa.id, p.id)} className="font-medium text-text-primary hover:text-brand line-clamp-1">{p.titol}</Link>
                        <span className="flex items-center gap-5 text-[11px] text-text-tertiary mt-1"><EixDot color={eix?.color} size={6} />{eix?.nom ?? "Sense eix"}</span>
                      </td>
                      <td className="px-12 py-9"><EstatPuntChip estat={p.estat} /></td>
                      <td className="px-12 py-9">
                        <div className="flex items-center gap-4 justify-end flex-wrap">
                          <Link href={docUrl(p.id, "informe_treball")} className="text-[11px] font-medium px-8 py-4 rounded-small border border-border hover:border-text-tertiary hover:bg-background text-text-secondary">Informe de treball</Link>
                          {p.estat === "APROVAT" || p.estat === "EN_REVISIO" ? (
                            <Link href={docUrl(p.id, "document_definitiu")} className="text-[11px] font-medium px-8 py-4 rounded-small border border-border hover:border-text-tertiary hover:bg-background text-text-secondary">Document definitiu</Link>
                          ) : (
                            <span className="text-[11px] px-8 py-4 rounded-small border border-dashed border-border text-text-tertiary" title="Disponible quan el punt estigui en revisió o aprovat">Document definitiu</span>
                          )}
                          <Link href={docUrl(p.id, "fitxa_debat")} className="text-[11px] font-medium px-8 py-4 rounded-small border border-border hover:border-text-tertiary hover:bg-background text-text-secondary">Fitxa de debat</Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
