"use client";

/**
 * Preguntes de fiscalització i accions suggerides: cada element es pot copiar
 * i, amb permís d'edició del tauler, convertir en una targeta de seguiment
 * vinculada al decret.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { CircleHelp, ClipboardCopy, KanbanSquare, ListChecks, Loader2 } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { copiaText } from "@/components/municipi/plens/ui";
import { useToast } from "@/components/ui/Toast";
import { BotoCopia, SECCIONS, Seccio } from "./comu";

interface DecretRef {
  id: string;
  titol: string;
  numero: string | null;
}

/** Crea una targeta del tauler vinculada al decret. */
function useCreaTasca(decret: DecretRef) {
  const { apiBase, basePath, can } = useMunicipi();
  const qc = useQueryClient();
  const router = useRouter();
  const { success, error } = useToast();
  const [creant, setCreant] = useState<string | null>(null);
  const pot = can("tauler", "EDIT");

  async function crea(clau: string, titol: string, tipus: "pregunta" | "acció") {
    setCreant(clau);
    try {
      const ref = decret.numero ? `decret ${decret.numero}` : "decret";
      const res = await fetch(`${apiBase}/tauler/tasques`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titol: titol.slice(0, 200),
          descripcio: `${tipus === "pregunta" ? "Pregunta de fiscalització" : "Acció suggerida"} de l'anàlisi IA del ${ref}: «${decret.titol}».\n\n${titol}`,
          decretId: decret.id,
        }),
      });
      const d = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !d.id) throw new Error(d.error || "No s'ha pogut crear la targeta");
      qc.invalidateQueries({ queryKey: ["municipi-decret-tasques", apiBase, decret.id] });
      qc.invalidateQueries({ queryKey: ["municipi-tauler", apiBase] });
      success("Targeta creada al tauler", { action: { label: "Obre-la", onClick: () => router.push(`${basePath}/tauler?vista=backlog&tasca=${d.id}`) } });
    } catch (e) {
      error(e instanceof Error ? e.message : "No s'ha pogut crear la targeta");
    } finally {
      setCreant(null);
    }
  }
  return { crea, creant, pot };
}

function BotoTasca({ onClick, loading, label }: { onClick: () => void; loading: boolean; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      aria-label={label}
      title={label}
      className="inline-flex items-center justify-center gap-4 h-[32px] px-8 rounded-small text-[12px] font-medium text-text-secondary hover:text-brand hover:bg-brand-light transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 print:hidden shrink-0"
    >
      {loading ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <KanbanSquare size={13} aria-hidden />}
      <span className="hidden sm:inline">Crea tasca</span>
    </button>
  );
}

export function PreguntesFiscalitzacio({ preguntes, decret }: { preguntes: string[]; decret: DecretRef }) {
  const { crea, creant, pot } = useCreaTasca(decret);
  const { success } = useToast();
  return (
    <Seccio
      id={SECCIONS.preguntes}
      titol="Preguntes de fiscalització"
      icon={<CircleHelp size={14} />}
      n={preguntes.length}
      subtitol="Per registrar-les al ple o a la comissió informativa"
      dreta={
        <button
          type="button"
          onClick={async () => {
            if (await copiaText(preguntes.map((p, i) => `${i + 1}. ${p}`).join("\n"))) success("Preguntes copiades");
          }}
          className="inline-flex items-center gap-5 h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] font-medium text-text-secondary hover:text-text-primary hover:border-slate-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <ClipboardCopy size={13} aria-hidden /> Copia-les totes
        </button>
      }
      flush
    >
      <ol className="divide-y divide-border border-t border-border">
        {preguntes.map((p, i) => (
          <li key={i} className="flex items-start gap-10 px-14 sm:px-16 py-10">
            <span className="w-[22px] h-[22px] mt-[1px] rounded-full bg-brand-light text-brand text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0" aria-hidden>
              {i + 1}
            </span>
            <p className="flex-1 min-w-0 text-[13px] text-text-primary leading-relaxed pt-[2px]">{p}</p>
            <div className="flex items-center gap-2 -my-2">
              <BotoCopia text={p} label={`Copia la pregunta ${i + 1}`} />
              {pot && <BotoTasca onClick={() => crea(`p${i}`, p, "pregunta")} loading={creant === `p${i}`} label={`Crea una tasca amb la pregunta ${i + 1}`} />}
            </div>
          </li>
        ))}
      </ol>
    </Seccio>
  );
}

export function AccionsSuggerides({ accions, decret }: { accions: string[]; decret: DecretRef }) {
  const { crea, creant, pot } = useCreaTasca(decret);
  return (
    <Seccio id={SECCIONS.accions} titol="Accions suggerides" icon={<ListChecks size={14} />} n={accions.length} flush>
      <ul className="divide-y divide-border border-t border-border">
        {accions.map((x, i) => (
          <li key={i} className="flex items-start gap-10 px-14 sm:px-16 py-10">
            <span className="w-[6px] h-[6px] mt-[8px] rounded-full bg-slate-400 shrink-0" aria-hidden />
            <p className="flex-1 min-w-0 text-[13px] text-text-primary leading-relaxed">{x}</p>
            {pot && <BotoTasca onClick={() => crea(`a${i}`, x, "acció")} loading={creant === `a${i}`} label={`Crea una tasca: ${x.slice(0, 60)}`} />}
          </li>
        ))}
      </ul>
    </Seccio>
  );
}
