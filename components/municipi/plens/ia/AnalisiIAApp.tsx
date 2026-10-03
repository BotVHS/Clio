"use client";

/**
 * Subpestanya «Anàlisi IA» dels plens: quarantena de les anàlisis enviades
 * per una IA externa via MCP, seguiment dels compromisos i anàlisi
 * transversal vigent. La secció i el detall obert es desen a l'URL
 * (?s=compromisos&compromis=…, ?proposta=…) perquè es puguin compartir.
 */

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ClipboardList, Layers, ShieldAlert } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { usePlensLlista } from "../usePlens";
import { useGrups, useGrupsIndex } from "../useGrups";
import { usePlensMap, usePropostes, type AnalisiRefs } from "./comu";
import { Quarantena } from "./Quarantena";
import { Compromisos } from "./Compromisos";
import { Transversal } from "./Transversal";

type Seccio = "quarantena" | "compromisos" | "transversal";

const SECCIONS: Array<{ id: Seccio; label: string; icon: typeof ShieldAlert }> = [
  { id: "quarantena", label: "Quarantena", icon: ShieldAlert },
  { id: "compromisos", label: "Compromisos", icon: ClipboardList },
  { id: "transversal", label: "Anàlisi transversal", icon: Layers },
];

export function AnalisiIAApp() {
  const { basePath } = useMunicipi();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const s = params?.get("s");
  const seccio: Seccio = s === "compromisos" || s === "transversal" ? s : "quarantena";
  const propostaId = params?.get("proposta") ?? null;
  const compromisId = params?.get("compromis") ?? null;

  const grupsQ = useGrups();
  const index = useGrupsIndex(grupsQ.data);
  const plensQ = usePlensLlista("");
  const plens = usePlensMap(plensQ.data?.items);
  const pendents = usePropostes({ estat: "PENDENT", fase: "" });
  const nPendents = pendents.data?.items.length ?? 0;

  const refsBase: Omit<AnalisiRefs, "dataRef" | "pleId"> = useMemo(() => ({ index, basePath, plens }), [index, basePath, plens]);

  const navega = useCallback(
    (canvis: Record<string, string | null>) => {
      const q = new URLSearchParams(params?.toString() ?? "");
      for (const [k, v] of Object.entries(canvis)) {
        if (v) q.set(k, v);
        else q.delete(k);
      }
      const str = q.toString();
      router.replace(`${pathname}${str ? `?${str}` : ""}`, { scroll: false });
    },
    [params, pathname, router],
  );

  return (
    <div className="space-y-16">
      <header className="flex flex-col sm:flex-row sm:items-end gap-10">
        <div className="flex-1 min-w-0">
          <h2 className="text-[18px] font-bold text-text-primary leading-tight">Anàlisi IA</h2>
          <p className="mt-3 text-[13px] text-text-secondary max-w-[68ch]">
            Anàlisis dels plens fetes per una IA externa a través de l&apos;MCP de Clio. Res no s&apos;aplica fins que algú ho revisa a la quarantena.
          </p>
        </div>
      </header>

      <div className="-mx-16 px-16 sm:mx-0 sm:px-0 overflow-x-auto hide-scrollbar">
        <div className="inline-flex items-center gap-2 p-3 rounded-[10px] bg-slate-200/60 border border-border" role="tablist" aria-label="Seccions de l'anàlisi IA">
          {SECCIONS.map(({ id, label, icon: Icon }) => {
            const on = seccio === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls="ia-panell"
                onClick={() => navega({ s: id === "quarantena" ? null : id, proposta: null, compromis: null })}
                className={`inline-flex items-center gap-6 h-[32px] px-12 rounded-[7px] text-[12px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                  on ? "bg-surface text-text-primary font-semibold shadow-card" : "font-medium text-text-secondary hover:text-text-primary hover:bg-white/60"
                }`}
              >
                <Icon size={13} className={on ? "text-brand" : "text-text-tertiary"} aria-hidden />
                {label}
                {id === "quarantena" && nPendents > 0 && (
                  <span className="min-w-[18px] h-[18px] px-5 inline-flex items-center justify-center rounded-pill bg-amber-500 text-white text-[10px] font-bold tabular-nums">
                    {nPendents}
                    <span className="sr-only"> pendents</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div id="ia-panell" role="tabpanel">
        {seccio === "quarantena" && <Quarantena refsBase={refsBase} propostaId={propostaId} onObre={(id) => navega({ proposta: id })} />}
        {seccio === "compromisos" && <Compromisos refsBase={refsBase} compromisId={compromisId} onObre={(id) => navega({ compromis: id })} />}
        {seccio === "transversal" && <Transversal
            refsBase={refsBase}
            onVeuProposta={(id) => navega({ s: null, proposta: id })}
            onObreCompromis={(id) => navega({ s: "compromisos", compromis: id, proposta: null })}
          />}
      </div>
    </div>
  );
}
