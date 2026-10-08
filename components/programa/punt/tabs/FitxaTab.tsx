"use client";

/**
 * Pestanya "Fitxa i diagnosi": resum i missatge clau, diagnosi, dades clau,
 * problema, objectius i indicadors.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown, ArrowUp, BarChart3, ExternalLink, Gauge, Megaphone, Minus, Plus, Stethoscope, Target, TrendingDown, TrendingUp, AlertOctagon, Sparkles, ChevronDown, ChevronUp, type LucideIcon,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { HORITZONS, PERIODICITATS } from "@/lib/programa/tipus";
import type { ElementDTO } from "@/lib/programa/types";
import { CHIP, CardLabel, EmptyState, EstatElementChip, OrigenBadge, fa } from "../../ui";
import { INPUT, LABEL } from "../../ElementForm";
import { MarkdownAutosave } from "../MarkdownEditor";
import { BlocHeader, CharCounter, ElementAccions, ErrorBox, IABoto, IconBtn, ListSkeleton, LockHint, ds, labelOpcio, useElementEditor } from "../shared";
import { missatgeError, usePuntCtx } from "../PuntContext";

export function ordenaPerOrdre(els: ElementDTO[]): ElementDTO[] {
  return els.slice().sort((a, b) => a.ordre - b.ordre || a.createdAt.localeCompare(b.createdAt));
}

function ResumMissatge() {
  const { punt, potEditar, desarPunt } = usePuntCtx();
  const editable = potEditar && !punt.bloquejat;
  const [missatge, setMissatge] = useState(punt.missatgeClau ?? "");
  const [resum, setResum] = useState(punt.resum ?? "");
  const [focus, setFocus] = useState<"m" | "r" | null>(null);
  useEffect(() => { if (focus !== "m") setMissatge(punt.missatgeClau ?? ""); }, [punt.missatgeClau, focus]);
  useEffect(() => { if (focus !== "r") setResum(punt.resum ?? ""); }, [punt.resum, focus]);

  const desaMissatge = () => {
    setFocus(null);
    const v = missatge.trim();
    if (v === (punt.missatgeClau ?? "")) return;
    desarPunt({ missatgeClau: v || null }, { optimista: { missatgeClau: v || null } });
  };
  const desaResum = () => {
    setFocus(null);
    const v = resum.trim();
    if (v === (punt.resum ?? "")) return;
    desarPunt({ resum: v || null }, { optimista: { resum: v || null } });
  };

  return (
    <Card className="space-y-12">
      <div className="flex items-center gap-8">
        <CardLabel icon={Megaphone}>Resum i missatge clau</CardLabel>
        <div className="flex-1" />
        {editable && <IABoto operacio="missatges" label="Missatges" variant="ghost" />}
      </div>
      <div>
        <div className="flex items-center justify-between">
          <label htmlFor="f-missatge" className={LABEL}>Missatge clau</label>
          <CharCounter n={missatge.length} max={300} />
        </div>
        {editable ? (
          <input id="f-missatge" className={`${INPUT} text-[14px] font-semibold`} value={missatge} maxLength={300}
            placeholder="La frase de campanya que resumeix aquest punt"
            onFocus={() => setFocus("m")} onChange={(e) => setMissatge(e.target.value)} onBlur={desaMissatge}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
        ) : (
          <p className="text-[15px] font-semibold text-text-primary leading-snug">{punt.missatgeClau ? `“${punt.missatgeClau}”` : <span className="text-text-tertiary italic font-normal text-[13px]">Sense missatge clau</span>}</p>
        )}
      </div>
      <div>
        <div className="flex items-center justify-between">
          <label htmlFor="f-resum" className={LABEL}>Resum</label>
          {editable && <CharCounter n={resum.length} max={500} />}
        </div>
        {editable ? (
          <textarea id="f-resum" className={`${INPUT} min-h-[64px] resize-y`} value={resum} maxLength={500}
            placeholder="Una o dues frases sobre què proposem en aquest punt"
            onFocus={() => setFocus("r")} onChange={(e) => setResum(e.target.value)} onBlur={desaResum} />
        ) : (
          <p className="text-[13px] text-text-secondary">{punt.resum ?? "—"}</p>
        )}
      </div>
    </Card>
  );
}

function CampLlarg({ camp, titol, icon, placeholder, minHeight, ia }: { camp: "diagnosi" | "problema"; titol: string; icon: LucideIcon; placeholder: string; minHeight: number; ia?: boolean }) {
  const { punt, potEditar, desarPunt } = usePuntCtx();
  const editable = potEditar && !punt.bloquejat;
  const onDesar = useCallback((text: string) => desarPunt({ [camp]: text.trim() || null }, { silenciós: true }), [desarPunt, camp]);
  const I = icon;
  return (
    <Card className="space-y-10">
      <div className="flex items-center gap-8">
        <CardLabel icon={I}>{titol}</CardLabel>
        {punt.bloquejat && <LockHint className="-mt-8" />}
      </div>
      <MarkdownAutosave
        id={`f-${camp}`}
        valor={punt[camp]}
        onDesar={onDesar}
        editable={editable}
        placeholder={placeholder}
        minHeight={minHeight}
        buit={camp === "diagnosi" ? "Encara no hi ha diagnosi. Descriu com està el municipi en aquest tema." : "Encara no s'ha definit el problema."}
        accions={ia && editable ? <IABoto operacio="diagnosi" label="Redactar diagnosi" variant="ghost" /> : undefined}
      />
    </Card>
  );
}

function Tendencia({ t }: { t: string | null }) {
  if (t === "PUJA") return <TrendingUp size={14} className="text-text-secondary" aria-label="A l'alça" />;
  if (t === "BAIXA") return <TrendingDown size={14} className="text-text-secondary" aria-label="A la baixa" />;
  if (t === "ESTABLE") return <Minus size={14} className="text-text-secondary" aria-label="Estable" />;
  return null;
}

function DadesClau() {
  const { elementsDe, elementsLoading, elementsError, refetchElements, potCrear, potModificar } = usePuntCtx();
  const editor = useElementEditor();
  const dades = ordenaPerOrdre(elementsDe("DADA")).filter((d) => d.estat !== "DESCARTAT");
  return (
    <Card>
      <BlocHeader icon={BarChart3} title="Dades clau" count={dades.length}>
        {potCrear("DADA") && <Button size="sm" variant="secondary" onClick={() => editor.obrir("DADA")}><Plus size={12} aria-hidden />Afegir dada</Button>}
      </BlocHeader>
      {elementsLoading ? <ListSkeleton rows={2} /> : elementsError ? <ErrorBox onRetry={refetchElements} /> : dades.length === 0 ? (
        <EmptyState icon={BarChart3} title="Cap dada encara" action={potCrear("DADA") ? <Button size="sm" variant="dashed" onClick={() => editor.obrir("DADA")}><Plus size={12} aria-hidden />Afegir la primera dada</Button> : undefined}>
          Les dades objectives (Idescat, Ajuntament, Mossos…) fan creïble la diagnosi. En calen almenys dues amb font.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-10">
          {dades.map((d) => {
            const font = ds(d, "font");
            const url = ds(d, "fontUrl");
            const clicable = potModificar(d);
            return (
              <div
                key={d.id}
                className={`group relative border border-border rounded-card p-14 bg-surface ${clicable ? "cursor-pointer hover:border-text-tertiary hover:shadow-card-hover transition-all" : ""}`}
                onClick={clicable ? () => editor.obrir("DADA", d) : undefined}
                role={clicable ? "button" : undefined}
                tabIndex={clicable ? 0 : undefined}
                onKeyDown={clicable ? (e) => { if (e.key === "Enter") editor.obrir("DADA", d); } : undefined}
              >
                <div className="flex items-start gap-6">
                  <p className="text-[11px] font-semibold text-text-secondary leading-snug flex-1">{d.titol}</p>
                  <span className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"><ElementAccions el={d} /></span>
                </div>
                <div className="flex items-baseline gap-6 mt-6">
                  <span className="text-[26px] font-bold text-text-primary tabular-nums leading-none">{ds(d, "valor") ?? "—"}</span>
                  {ds(d, "unitat") && <span className="text-[12px] text-text-secondary">{ds(d, "unitat")}</span>}
                  <Tendencia t={ds(d, "tendencia")} />
                </div>
                {ds(d, "comparativa") && <p className="text-[11px] text-text-secondary mt-4">{ds(d, "comparativa")}</p>}
                <div className="flex items-center gap-6 mt-8 text-[10px] text-text-tertiary flex-wrap">
                  {ds(d, "any") && <span className="tabular-nums">{ds(d, "any")}</span>}
                  {font && (url
                    ? <a href={url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-3 hover:text-brand underline-offset-2 hover:underline">{font}<ExternalLink size={9} aria-hidden /></a>
                    : <span>{font}</span>)}
                  {d.estat !== "ACCEPTAT" && <EstatElementChip tipus="DADA" estat={d.estat} />}
                  <OrigenBadge origen={d.origen} detall={d.origenDetall} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {editor.modal}
    </Card>
  );
}

function Objectius() {
  const { elementsDe, elementsLoading, elementsError, refetchElements, potCrear, potModificar, mut, puntId, patchElements } = usePuntCtx();
  const { success, error } = useToast();
  const editor = useElementEditor();
  const [nou, setNou] = useState("");
  const objectius = useMemo(() => ordenaPerOrdre(elementsDe("OBJECTIU")).filter((o) => o.estat !== "DESCARTAT"), [elementsDe]);

  const afegir = async () => {
    const t = nou.trim();
    if (!t) return;
    try {
      await mut.crear.mutateAsync({ tipus: "OBJECTIU", puntId, titol: t });
      setNou("");
      success("Objectiu afegit");
    } catch (e) {
      error(missatgeError(e, "No s'ha pogut afegir l'objectiu"));
    }
  };

  const moure = async (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= objectius.length) return;
    const arr = objectius.slice();
    const tmp = arr[idx]; arr[idx] = arr[j]; arr[j] = tmp;
    const canvis = arr.map((e, i) => ({ id: e.id, ordre: i })).filter((c, i) => arr[i].ordre !== c.ordre);
    const nouOrdre = new Map(canvis.map((c) => [c.id, c.ordre]));
    const rollback = patchElements((els) => els.map((e) => (nouOrdre.has(e.id) ? { ...e, ordre: nouOrdre.get(e.id)! } : e)));
    try {
      await Promise.all(canvis.map((c) => mut.actualitzar.mutateAsync({ id: c.id, ordre: c.ordre })));
    } catch (e) {
      rollback();
      error(missatgeError(e, "No s'ha pogut reordenar"));
    }
  };

  return (
    <Card>
      <BlocHeader icon={Target} title="Objectius" count={objectius.length}>
        <IABoto operacio="objectius" label="Objectius i indicadors" variant="ghost" />
      </BlocHeader>
      {elementsLoading ? <ListSkeleton rows={2} /> : elementsError ? <ErrorBox onRetry={refetchElements} /> : (
        <>
          {objectius.length === 0 && !potCrear("OBJECTIU") && (
            <EmptyState icon={Target} title="Sense objectius">Encara no s&apos;han definit els objectius de mandat d&apos;aquest punt.</EmptyState>
          )}
          {objectius.length > 0 && (
            <ol className="divide-y divide-border border border-border rounded-card overflow-hidden">
              {objectius.map((o, i) => (
                <li key={o.id} className="group flex items-start gap-10 px-12 py-10 bg-surface hover:bg-background/60">
                  <span className="w-[22px] h-[22px] rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center justify-center flex-shrink-0 tabular-nums">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-text-primary leading-snug">{o.titol}</p>
                    {o.contingut && <p className="text-[12px] text-text-secondary mt-2 line-clamp-2">{o.contingut}</p>}
                    <div className="flex items-center gap-6 mt-4 flex-wrap">
                      <EstatElementChip tipus="OBJECTIU" estat={o.estat} />
                      {ds(o, "horitzo") && <span className="text-[11px] text-text-tertiary">{labelOpcio(HORITZONS, ds(o, "horitzo"))}</span>}
                      <OrigenBadge origen={o.origen} detall={o.origenDetall} />
                    </div>
                  </div>
                  {potModificar(o) && (
                    <span className="flex items-center opacity-60 group-hover:opacity-100 focus-within:opacity-100">
                      <IconBtn label="Pujar" disabled={i === 0} onClick={() => moure(i, -1)}><ArrowUp size={13} /></IconBtn>
                      <IconBtn label="Baixar" disabled={i === objectius.length - 1} onClick={() => moure(i, 1)}><ArrowDown size={13} /></IconBtn>
                    </span>
                  )}
                  <ElementAccions el={o} onEdit={() => editor.obrir("OBJECTIU", o)} />
                </li>
              ))}
            </ol>
          )}
          {potCrear("OBJECTIU") && (
            <div className="flex items-center gap-8 mt-10">
              <input
                className={INPUT}
                value={nou}
                onChange={(e) => setNou(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); afegir(); } }}
                placeholder="Afegeix un objectiu i prem Enter"
                aria-label="Nou objectiu"
                disabled={mut.crear.isPending}
              />
              <Button size="sm" variant="secondary" onClick={afegir} disabled={!nou.trim()} loading={mut.crear.isPending}><Plus size={12} aria-hidden />Afegir</Button>
            </div>
          )}
        </>
      )}
      {editor.modal}
    </Card>
  );
}

function Indicadors() {
  const { elementsDe, elementsLoading, elementsError, refetchElements, potCrear } = usePuntCtx();
  const editor = useElementEditor();
  const indicadors = ordenaPerOrdre(elementsDe("INDICADOR")).filter((x) => x.estat !== "DESCARTAT");
  return (
    <Card>
      <BlocHeader icon={Gauge} title="Indicadors" count={indicadors.length}>
        {potCrear("INDICADOR") && <Button size="sm" variant="secondary" onClick={() => editor.obrir("INDICADOR")}><Plus size={12} aria-hidden />Afegir indicador</Button>}
      </BlocHeader>
      {elementsLoading ? <ListSkeleton rows={2} /> : elementsError ? <ErrorBox onRetry={refetchElements} /> : indicadors.length === 0 ? (
        <EmptyState icon={Gauge} title="Sense indicadors" action={potCrear("INDICADOR") ? <Button size="sm" variant="dashed" onClick={() => editor.obrir("INDICADOR")}><Plus size={12} aria-hidden />Afegir indicador</Button> : undefined}>
          Com sabrem si hem complert? Defineix almenys un indicador amb línia base i meta.
        </EmptyState>
      ) : (
        <>
          <div className="hidden md:block overflow-x-auto border border-border rounded-card">
            <table className="w-full text-[12px]">
              <thead className="bg-background text-[10px] uppercase tracking-wider text-text-tertiary">
                <tr>
                  <th className="text-left font-semibold px-12 py-8">Indicador</th>
                  <th className="text-left font-semibold px-12 py-8">Línia base → Meta</th>
                  <th className="text-left font-semibold px-12 py-8">Periodicitat</th>
                  <th className="text-left font-semibold px-12 py-8">Font</th>
                  <th className="w-[1%]" aria-label="Accions" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {indicadors.map((x) => (
                  <tr key={x.id} className="hover:bg-background/60">
                    <td className="px-12 py-9">
                      <p className="font-medium text-text-primary">{x.titol}</p>
                      <div className="flex gap-4 mt-2">{x.estat !== "ACCEPTAT" && <EstatElementChip tipus="INDICADOR" estat={x.estat} />}<OrigenBadge origen={x.origen} /></div>
                    </td>
                    <td className="px-12 py-9 whitespace-nowrap tabular-nums">
                      <span className="text-text-secondary">{ds(x, "liniaBase") ?? "—"}</span>
                      <span className="text-text-tertiary mx-6">→</span>
                      <span className="font-semibold text-text-primary">{ds(x, "meta") ?? "—"}</span>
                      {ds(x, "unitat") && <span className="text-text-tertiary ml-4">{ds(x, "unitat")}</span>}
                    </td>
                    <td className="px-12 py-9 text-text-secondary">{labelOpcio(PERIODICITATS, ds(x, "periodicitat")) ?? "—"}</td>
                    <td className="px-12 py-9 text-text-secondary">{ds(x, "font") ?? "—"}</td>
                    <td className="px-8 py-9 whitespace-nowrap"><ElementAccions el={x} onEdit={() => editor.obrir("INDICADOR", x)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="md:hidden space-y-8">
            {indicadors.map((x) => (
              <li key={x.id} className="border border-border rounded-card p-12">
                <div className="flex items-start gap-6">
                  <p className="text-[13px] font-medium text-text-primary flex-1">{x.titol}</p>
                  <ElementAccions el={x} onEdit={() => editor.obrir("INDICADOR", x)} />
                </div>
                <p className="text-[12px] mt-4 tabular-nums"><span className="text-text-secondary">{ds(x, "liniaBase") ?? "—"}</span> → <strong>{ds(x, "meta") ?? "—"}</strong> {ds(x, "unitat")}</p>
                <p className="text-[11px] text-text-tertiary mt-2">{[labelOpcio(PERIODICITATS, ds(x, "periodicitat")), ds(x, "font")].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
        </>
      )}
      {editor.modal}
    </Card>
  );
}

interface AnalisiBuits {
  buits?: { area: string; descripcio: string; suggeriment: string; gravetat: "ALTA" | "MITJANA" | "BAIXA" }[];
  preguntesObertes?: string[];
  fortaleses?: string[];
  generatAt?: string;
}

const GRAVETAT: Record<string, string> = {
  ALTA: "text-red-700 bg-red-50 border-red-200",
  MITJANA: "text-amber-700 bg-amber-50 border-amber-200",
  BAIXA: "text-text-secondary bg-background border-border",
};

/** Resultat desat de l'operació IA "Detectar buits" (punt.analisiIA.buits). */
function BuitsIA() {
  const { punt } = usePuntCtx();
  const [obert, setObert] = useState(false);
  const a = (punt.analisiIA?.buits ?? null) as AnalisiBuits | null;
  if (!a || !(a.buits?.length || a.preguntesObertes?.length)) return null;
  const altes = (a.buits ?? []).filter((b) => b.gravetat === "ALTA").length;
  return (
    <Card className="border-violet-200 bg-violet-50/30 space-y-10">
      <button type="button" onClick={() => setObert((v) => !v)} className="w-full flex items-center gap-8 text-left" aria-expanded={obert}>
        <Sparkles size={13} className="text-violet-600" aria-hidden />
        <span className="text-[13px] font-bold text-text-primary">Què li falta al punt</span>
        <span className="text-[11px] text-text-tertiary">· {a.buits?.length ?? 0} buits{altes ? `, ${altes} importants` : ""}{a.generatAt ? ` · ${fa(a.generatAt)}` : ""}</span>
        <span className="flex-1" />
        {obert ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
      </button>
      {obert && (
        <div className="space-y-12">
          {(a.buits ?? []).length > 0 && (
            <ul className="space-y-6">
              {a.buits!.map((b, i) => (
                <li key={i} className="bg-surface border border-border rounded-small p-10">
                  <div className="flex items-center gap-6">
                    <span className={`${CHIP} ${GRAVETAT[b.gravetat] ?? GRAVETAT.BAIXA}`}>{b.gravetat === "ALTA" ? "Important" : b.gravetat === "MITJANA" ? "Mitjà" : "Menor"}</span>
                    <p className="text-[13px] font-semibold text-text-primary">{b.area}</p>
                  </div>
                  <p className="text-[12px] text-text-secondary mt-4">{b.descripcio}</p>
                  {b.suggeriment && <p className="text-[12px] text-brand mt-4">→ {b.suggeriment}</p>}
                </li>
              ))}
            </ul>
          )}
          {(a.preguntesObertes ?? []).length > 0 && (
            <div>
              <p className={LABEL}>Preguntes obertes</p>
              <ul className="list-disc pl-18 text-[12px] text-text-primary space-y-2">{a.preguntesObertes!.map((q, i) => <li key={i}>{q}</li>)}</ul>
            </div>
          )}
          {(a.fortaleses ?? []).length > 0 && (
            <div>
              <p className={LABEL}>Fortaleses</p>
              <ul className="list-disc pl-18 text-[12px] text-text-primary space-y-2">{a.fortaleses!.map((q, i) => <li key={i}>{q}</li>)}</ul>
            </div>
          )}
          <IABoto operacio="detectar_buits" label="Tornar a analitzar" variant="ghost" />
        </div>
      )}
    </Card>
  );
}

export function FitxaTab() {
  return (
    <div className="space-y-16">
      <BuitsIA />
      <ResumMissatge />
      <CampLlarg camp="diagnosi" titol="Diagnosi" icon={Stethoscope} minHeight={220} ia placeholder="Com està el municipi en aquest tema? Dades, percepció veïnal, què ha fet (o no) el govern actual…" />
      <DadesClau />
      <CampLlarg camp="problema" titol="Problema" icon={AlertOctagon} minHeight={100} placeholder="Quin problema concret volem resoldre?" />
      <Objectius />
      <Indicadors />
    </div>
  );
}
