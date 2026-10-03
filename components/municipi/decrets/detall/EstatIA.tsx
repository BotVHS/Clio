"use client";

/**
 * Estat de l'anàlisi IA d'un decret: encuar-la (o tornar-la a fer), seguir-ne
 * el progrés mentre és a la cua o s'està analitzant (amb sondeig) i mostrar
 * l'error amb «Torna-ho a provar».
 */

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, FileX2, RotateCcw, Sparkles } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { tempsRelatiu } from "@/components/municipi/plens/ui";
import { useToast } from "@/components/ui/Toast";
import { useDecretsIaProgres } from "@/lib/hooks";

/** Encua el decret per a l'anàlisi IA (force) i manté la fitxa al dia mentre dura. */
export function useAnalisiIA(decretId: string, iaEstat: string | null) {
  const { slug, apiBase, can } = useMunicipi();
  const qc = useQueryClient();
  const { success, error } = useToast();
  const [enviant, setEnviant] = useState(false);
  const enCurs = iaEstat === "PENDENT" || iaEstat === "PROCESSANT";
  const anterior = useRef(iaEstat);

  // Sondeig mentre és a la cua o s'analitza
  useEffect(() => {
    if (!enCurs) return;
    const t = setInterval(() => qc.invalidateQueries({ queryKey: ["municipi-decret", slug, decretId] }), 5000);
    return () => clearInterval(t);
  }, [enCurs, qc, slug, decretId]);

  // Avís quan acaba (només si l'hem vist en curs en aquesta sessió)
  useEffect(() => {
    const abans = anterior.current;
    anterior.current = iaEstat;
    if ((abans === "PENDENT" || abans === "PROCESSANT") && iaEstat === "COMPLETAT") success("Anàlisi IA completada");
  }, [iaEstat, success]);

  async function analitza() {
    setEnviant(true);
    try {
      const res = await fetch(`${apiBase}/decrets/ia`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [decretId], force: true }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(d.error || `Error ${res.status}`);
      success("Decret encuat per a l'anàlisi IA");
      await qc.invalidateQueries({ queryKey: ["municipi-decret", slug, decretId] });
      qc.invalidateQueries({ queryKey: ["municipi-decrets-ia", slug] });
    } catch (e) {
      error(e instanceof Error ? e.message : "No s'ha pogut encuar l'anàlisi");
    } finally {
      setEnviant(false);
    }
  }

  return { analitza, enviant, enCurs, potAnalitzar: can("decrets", "EDIT") };
}

const PASSOS = [
  { id: "PENDENT", label: "A la cua" },
  { id: "PROCESSANT", label: "Analitzant el text" },
  { id: "COMPLETAT", label: "Fitxa llesta" },
];

/**
 * Bàner d'estat: sense anàlisi, sense text, en curs (amb passos i progrés
 * indeterminat) o error. No pinta res si l'anàlisi és completa.
 */
export function EstatIA({
  iaEstat,
  iaError,
  teAnalisi,
  teText,
  desde,
  analitza,
  enviant,
  potAnalitzar,
}: {
  iaEstat: string | null;
  iaError: string | null;
  teAnalisi: boolean;
  teText: boolean;
  /** Darrer canvi d'estat (updatedAt) per al temps relatiu */
  desde: string | null;
  analitza: () => void;
  enviant: boolean;
  potAnalitzar: boolean;
}) {
  const { slug } = useMunicipi();
  const enCurs = iaEstat === "PENDENT" || iaEstat === "PROCESSANT";
  const { data: cua } = useDecretsIaProgres(slug, enCurs);
  // Refresca el temps relatiu
  const [, setTic] = useState(0);
  useEffect(() => {
    if (!enCurs) return;
    const t = setInterval(() => setTic((x) => x + 1), 15_000);
    return () => clearInterval(t);
  }, [enCurs]);

  if (enCurs) {
    const actiu = PASSOS.findIndex((p) => p.id === iaEstat);
    const pct = iaEstat === "PROCESSANT" ? 66 : 33;
    const altres = cua ? cua.perEstat.PENDENT + cua.perEstat.PROCESSANT - 1 : 0;
    return (
      <div className="rounded-card border border-sky-200 bg-sky-50 px-14 sm:px-16 py-12 space-y-10 print:hidden" aria-live="polite">
        <div className="flex flex-wrap items-baseline gap-x-10 gap-y-2">
          <p className="text-[13px] font-semibold text-sky-900">
            {iaEstat === "PROCESSANT" ? "El model està llegint i analitzant el decret" : "Decret a la cua per a l'anàlisi IA"}
          </p>
          <p className="text-[12px] text-sky-800">
            {desde && <>des de {tempsRelatiu(desde)}</>}
            {altres > 0 && <> · {altres.toLocaleString("ca-ES")} {altres === 1 ? "decret més" : "decrets més"} a la cua</>}
          </p>
        </div>
        <div
          role="progressbar"
          aria-label="Progrés de l'anàlisi IA"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={`${PASSOS[actiu]?.label ?? ""} (${pct}%)`}
          className="h-[6px] rounded-full bg-sky-100 overflow-hidden"
        >
          <div className="h-full rounded-full bg-sky-600 animate-pulse motion-reduce:animate-none transition-all duration-500" style={{ width: `${pct}%` }} />
        </div>
        <ol className="flex flex-wrap items-center gap-x-14 gap-y-4 text-[12px]">
          {PASSOS.map((p, i) => {
            const fet = i < actiu;
            const ara = i === actiu;
            return (
              <li key={p.id} className={`inline-flex items-center gap-6 ${ara ? "font-semibold text-sky-900" : fet ? "text-sky-800" : "text-sky-700/70"}`} aria-current={ara ? "step" : undefined}>
                <span
                  className={`w-[16px] h-[16px] rounded-full inline-flex items-center justify-center text-[9px] font-bold ${
                    fet ? "bg-sky-600 text-white" : ara ? "bg-white border-2 border-sky-600 text-sky-700" : "bg-white border border-sky-200 text-sky-600"
                  }`}
                  aria-hidden
                >
                  {fet ? <Check size={10} /> : i + 1}
                </span>
                {p.label}
              </li>
            );
          })}
          <li className="text-[12px] text-sky-800 tabular-nums ml-auto">{pct}%</li>
        </ol>
        {teAnalisi && <p className="text-[12px] text-sky-800">Mentrestant es mostra l&apos;anàlisi anterior.</p>}
      </div>
    );
  }

  if (iaEstat === "ERROR") {
    return (
      <div role="alert" className="flex flex-wrap items-start gap-10 rounded-card border border-red-200 bg-red-50 px-14 sm:px-16 py-12 text-red-800 print:hidden">
        <AlertTriangle size={16} className="shrink-0 mt-[2px]" aria-hidden />
        <div className="flex-1 min-w-[200px]">
          <p className="text-[13px] font-semibold">L&apos;anàlisi IA ha fallat</p>
          <p className="text-[12px] mt-2 break-words">{iaError ?? "Error desconegut."}</p>
          {teAnalisi && <p className="text-[12px] mt-2">Es mostra l&apos;anàlisi anterior.</p>}
        </div>
        {potAnalitzar && teText && (
          <ActionButton size="sm" variant="secondary" onClick={analitza} loading={enviant} className="h-[32px]">
            {!enviant && <RotateCcw size={12} aria-hidden />} Torna-ho a provar
          </ActionButton>
        )}
      </div>
    );
  }

  if (teAnalisi) return null;

  if (!teText) {
    return (
      <div className="flex items-start gap-10 rounded-card border border-amber-200 bg-amber-50 px-14 sm:px-16 py-12 text-amber-900">
        <FileX2 size={16} className="shrink-0 mt-[2px]" aria-hidden />
        <div>
          <p className="text-[13px] font-semibold">Aquest decret no té text</p>
          <p className="text-[12px] mt-2">Cal un PDF amb text (o passat per OCR) per poder-lo analitzar amb IA.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-12 rounded-card border border-dashed border-brand/30 bg-brand-light/50 px-14 sm:px-16 py-14">
      <span className="w-[36px] h-[36px] rounded-full bg-surface border border-brand/20 text-brand flex items-center justify-center shrink-0" aria-hidden>
        <Sparkles size={16} />
      </span>
      <div className="flex-1 min-w-[200px]">
        <p className="text-[13px] font-semibold text-text-primary">Encara no s&apos;ha analitzat amb IA</p>
        <p className="text-[12px] text-text-secondary mt-1 leading-relaxed">
          L&apos;anàlisi n&apos;extreu imports, beneficiaris, alertes, terminis, preguntes de fiscalització i el creuament amb els acords de ple.
        </p>
      </div>
      {potAnalitzar ? (
        <ActionButton onClick={analitza} loading={enviant}>
          {!enviant && <Sparkles size={14} aria-hidden />} Analitza amb IA
        </ActionButton>
      ) : (
        <p className="text-[12px] text-text-tertiary">Cal permís d&apos;edició de decrets per analitzar-lo.</p>
      )}
    </div>
  );
}
