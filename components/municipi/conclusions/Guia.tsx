"use client";

/**
 * Guia del flux de conclusions (1. Adjunta el ple · 2. Genera · 3. Revisa) i
 * els dos camins per generar-les: la IA de Clio o una IA externa per MCP.
 */

import { Bot, Check, CircleAlert, ClipboardCheck, FolderOpen, PlugZap, Sparkles } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { BotoCopiar, TextCopiable } from "@/components/municipi/preparacio/informe/comu";
import { ETIQUETA, dataCurta } from "@/components/municipi/preparacio/ui";
import type { ConclusionsDetall } from "@/lib/municipi-conclusions-api";

// ─── Passos ──────────────────────────────────────────────────────────────────

type EstatPas = "fet" | "actiu" | "pendent";

export function Passos({ d, nMaterial, enCurs, className = "" }: { d: ConclusionsDetall; nMaterial: number; enCurs: boolean; className?: string }) {
  const teMaterial = nMaterial > 0;
  const teConclusions = d.versions.length > 0;
  const passos: { n: number; titol: string; text: string; estat: EstatPas; icon: typeof FolderOpen }[] = [
    {
      n: 1,
      titol: "Adjunta el ple",
      text: teMaterial ? `${nMaterial} ${nMaterial === 1 ? "element" : "elements"} de material` : "Acta, transcripció, vídeo de Clio, votacions o notes",
      estat: teMaterial ? "fet" : "actiu",
      icon: FolderOpen,
    },
    {
      n: 2,
      titol: "Genera",
      text: enCurs ? "La IA hi està treballant…" : teConclusions ? `${d.versions.length} ${d.versions.length === 1 ? "versió" : "versions"}` : "Amb la IA de Clio o una IA externa (MCP)",
      estat: teConclusions ? "fet" : teMaterial || enCurs ? "actiu" : "pendent",
      icon: Sparkles,
    },
    {
      n: 3,
      titol: "Revisa",
      text: teConclusions ? "Previsions, actuació i seguiment" : "Compara previsió i realitat, i decideix el seguiment",
      estat: teConclusions ? "actiu" : "pendent",
      icon: ClipboardCheck,
    },
  ];
  return (
    <ol aria-label="Passos per fer les conclusions" className={`grid gap-8 sm:grid-cols-3 ${className}`}>
      {passos.map((p) => {
        const cls =
          p.estat === "fet"
            ? "border-emerald-200 bg-emerald-50/50"
            : p.estat === "actiu"
              ? "border-brand/30 bg-brand-light/60"
              : "border-border bg-surface";
        const cercle =
          p.estat === "fet" ? "bg-emerald-600 text-white" : p.estat === "actiu" ? "bg-brand text-white" : "bg-background border border-border text-text-tertiary";
        return (
          <li key={p.n} aria-current={p.estat === "actiu" ? "step" : undefined} className={`flex items-start gap-10 rounded-card border px-12 py-10 ${cls}`}>
            <span className={`w-[24px] h-[24px] rounded-full flex items-center justify-center text-[12px] font-bold shrink-0 ${cercle}`} aria-hidden>
              {p.estat === "fet" ? <Check size={13} /> : p.n}
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-text-primary">
                {p.n}. {p.titol}
                {p.estat === "fet" && <span className="sr-only"> (fet)</span>}
              </span>
              <span className="block text-[11px] text-text-secondary leading-snug mt-1">{p.text}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ─── Generar a Clio ──────────────────────────────────────────────────────────

export function PanellApp({
  d,
  nMaterial,
  potEditar,
  enCurs,
  onGenera,
  generantPeticio,
}: {
  d: ConclusionsDetall;
  nMaterial: number;
  potEditar: boolean;
  enCurs: boolean;
  onGenera: () => void;
  generantPeticio: boolean;
}) {
  const teConclusions = d.versions.length > 0;
  const comprovacions: { ok: boolean | "avis"; text: string }[] = [
    {
      ok: nMaterial > 0,
      text: nMaterial > 0 ? `Material del ple: ${[d.ple ? "ple de Clio" : null, d.documents.length ? `${d.documents.length} doc.` : null, d.notes?.trim() ? "notes" : null].filter(Boolean).join(" · ")}` : "Falta el material del ple",
    },
    {
      ok: d.tePreparacio ? true : "avis",
      text: d.tePreparacio ? "Hi ha informe de preparació per comparar" : "Sense informe de preparació: es farà el balanç sense comparar previsions",
    },
    {
      ok: d.ple ? (d.ple.teTranscripcio ? (d.ple.parlantsAssignats > 0 ? true : "avis") : "avis") : true,
      text: !d.ple
        ? "Opcional: vincula el vídeo del ple de Clio per tenir cites amb minut"
        : !d.ple.teTranscripcio
          ? "El ple de Clio encara no té transcripció"
          : d.ple.parlantsAssignats > 0
            ? "Transcripció amb parlants identificats"
            : "Transcripció sense parlants identificats: costarà atribuir les intervencions",
    },
  ];
  const motiu = !d.model ? "Cal configurar un model d'IA" : enCurs ? "Les conclusions s'estan generant" : nMaterial === 0 ? "Adjunta primer el material del ple" : undefined;

  return (
    <section aria-labelledby="panell-app-titol" className="rounded-card border border-border bg-surface shadow-card p-14 sm:p-16 space-y-12">
      <div className="flex items-start gap-10">
        <span className="w-[28px] h-[28px] rounded-small bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0" aria-hidden>
          <Bot size={14} />
        </span>
        <div className="min-w-0">
          <h3 id="panell-app-titol" className="text-[15px] font-semibold text-text-primary leading-snug">
            Genera-les amb la IA de Clio
          </h3>
          <p className="text-[12px] text-text-secondary leading-snug mt-1">
            {d.model ? (
              <>
                Model: <span className="font-medium text-text-primary">{d.model.split("/").pop()}</span>. Es genera en segon pla.
              </>
            ) : (
              "No hi ha cap model d'IA configurat a l'espai."
            )}
          </p>
        </div>
      </div>

      <ul className="space-y-6">
        {comprovacions.map((c, i) => (
          <li key={i} className="flex items-start gap-8 text-[12px] leading-snug">
            {c.ok === true ? (
              <Check size={14} className="text-emerald-600 shrink-0 mt-1" aria-label="Correcte" />
            ) : (
              <CircleAlert size={14} className={`${c.ok === "avis" ? "text-amber-600" : "text-rose-600"} shrink-0 mt-1`} aria-label={c.ok === "avis" ? "Avís" : "Falta"} />
            )}
            <span className={c.ok === false ? "text-rose-800 font-medium" : "text-text-secondary"}>{c.text}</span>
          </li>
        ))}
      </ul>

      {potEditar && (
        <span title={motiu} className="flex">
          <ActionButton onClick={onGenera} loading={generantPeticio} disabled={!!motiu} className="w-full">
            {!generantPeticio && <Sparkles size={14} aria-hidden />}
            {enCurs ? "Generant…" : teConclusions ? "Regenera les conclusions" : "Genera les conclusions"}
          </ActionButton>
        </span>
      )}
      {!d.model && (
        <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-small px-10 py-6 leading-relaxed">
          Un administrador el pot triar a Configuració → Model d&apos;IA. Mentrestant, fes servir una IA externa connectada per MCP.
        </p>
      )}
    </section>
  );
}

// ─── IA externa (MCP) ────────────────────────────────────────────────────────

export function promptMcp(d: ConclusionsDetall, slug: string): string {
  const data = d.dataPle ? ` (${dataCurta(d.dataPle)})` : "";
  return [
    `Fes les conclusions del ple «${d.titol}»${data} del municipi «${slug}» a Clio.`,
    `1. Crida l'eina obtenir_conclusions amb preparacioId "${d.preparacioId}" per llegir el material del ple celebrat (acta, transcripció, votacions, notes) i l'informe de preparació.`,
    "2. Compara punt per punt les previsions i la recomanació de vot amb el que ha passat realment; calcula la precisió de les previsions.",
    "3. Avalua l'actuació dels nostres regidors (amb cites i minut quan hi hagi transcripció), les preguntes i precs i la resposta del govern, les mocions, el comportament dels altres grups, els nous compromisos del govern i els riscos que s'han materialitzat.",
    "4. Proposa la comunicació post-ple, les tasques de seguiment i les lliçons per al proper ple.",
    `5. Desa l'informe amb l'eina enviar_conclusions (mateix preparacioId). No inventis dades: si no consten al material, digues-ho.`,
  ].join("\n");
}

export function PanellMcp({ d, principal = false }: { d: ConclusionsDetall; principal?: boolean }) {
  const { slug } = useMunicipi();
  const prompt = promptMcp(d, slug);
  return (
    <section
      aria-labelledby="panell-mcp-titol"
      className={`rounded-card border shadow-card p-14 sm:p-16 space-y-12 ${principal ? "border-violet-200 bg-violet-50/40" : "border-border bg-surface"}`}
    >
      <div className="flex items-start gap-10">
        <span className="w-[28px] h-[28px] rounded-small bg-violet-50 border border-violet-200 text-violet-700 flex items-center justify-center shrink-0" aria-hidden>
          <PlugZap size={14} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="panell-mcp-titol" className="text-[15px] font-semibold text-text-primary leading-snug flex flex-wrap items-center gap-6">
            Amb una IA externa (MCP)
            {principal && <span className="text-[10px] font-bold uppercase tracking-[1px] px-6 py-[1px] rounded-pill bg-violet-600 text-white">Recomanat</span>}
          </h3>
          <p className="text-[12px] text-text-secondary leading-snug mt-1">
            Des d&apos;un assistent connectat a Clio per MCP (Claude, ChatGPT…). Les conclusions apareixeran aquí com una versió nova.
          </p>
        </div>
      </div>

      <ol className="space-y-6 text-[12px] text-text-secondary leading-relaxed">
        <li className="flex gap-8">
          <span className="w-[18px] h-[18px] rounded-full bg-violet-100 text-violet-800 text-[10px] font-bold flex items-center justify-center shrink-0 mt-1" aria-hidden>
            1
          </span>
          <span>
            L&apos;assistent llegeix el material amb <code className="px-4 rounded-[4px] bg-background border border-border text-[11px] text-text-primary">obtenir_conclusions</code>.
          </span>
        </li>
        <li className="flex gap-8">
          <span className="w-[18px] h-[18px] rounded-full bg-violet-100 text-violet-800 text-[10px] font-bold flex items-center justify-center shrink-0 mt-1" aria-hidden>
            2
          </span>
          <span>
            Desa l&apos;informe amb <code className="px-4 rounded-[4px] bg-background border border-border text-[11px] text-text-primary">enviar_conclusions</code>.
          </span>
        </li>
      </ol>

      <dl className="grid gap-6">
        <ValorCopiable etiqueta="preparacioId" valor={d.preparacioId} />
        <ValorCopiable etiqueta="Municipi (slug)" valor={slug} />
      </dl>

      <div>
        <p className={`${ETIQUETA} mb-4`}>Instrucció suggerida</p>
        <TextCopiable text={prompt} label="Copia la instrucció" preformatat className="[&>p]:text-[12px] [&>p]:max-h-[220px] [&>p]:overflow-y-auto" />
      </div>
    </section>
  );
}

function ValorCopiable({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex items-center gap-8 rounded-small border border-border bg-background/70 pl-10 pr-4 py-4 min-w-0">
      <dt className="text-[11px] text-text-secondary whitespace-nowrap">{etiqueta}</dt>
      <dd className="flex-1 min-w-0 font-mono text-[12px] text-text-primary truncate select-all" title={valor}>
        {valor}
      </dd>
      <BotoCopiar text={valor} label={`Copia ${etiqueta}`} compacte />
    </div>
  );
}
