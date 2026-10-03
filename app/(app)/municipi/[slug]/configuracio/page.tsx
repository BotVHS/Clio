"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BrainCircuit, ShieldCheck } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { MunicipiRolsPanel } from "@/components/municipi/MunicipiRolsPanel";
import { ModelIAPanel } from "@/components/municipi/configuracio/ModelIAPanel";

const SECCIONS = [
  { id: "rols", label: "Rols i permisos", icon: ShieldCheck },
  { id: "ia", label: "Model d'IA", icon: BrainCircuit },
] as const;
type Seccio = (typeof SECCIONS)[number]["id"];

/** Configuració de l'espai municipal: rols i permisos, i model d'IA. */
export default function MunicipiConfiguracioPage() {
  return (
    <Suspense fallback={null}>
      <Configuracio />
    </Suspense>
  );
}

function Configuracio() {
  const { apiBase, can } = useMunicipi();
  const router = useRouter();
  const sp = useSearchParams();
  const seccio: Seccio = sp.get("seccio") === "ia" ? "ia" : "rols";

  if (!can("permisos", "EDIT")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet canviar la configuració d&apos;aquest municipi.</p>;
  }

  return (
    <div className="max-w-4xl space-y-16">
      <nav aria-label="Seccions de la configuració" className="-mx-16 px-16 sm:mx-0 sm:px-0 overflow-x-auto hide-scrollbar">
        <div role="tablist" className="inline-flex items-center gap-2 p-3 rounded-[10px] bg-slate-200/60 border border-border">
          {SECCIONS.map(({ id, label, icon: Icon }) => {
            const on = seccio === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => router.replace(`?seccio=${id}`, { scroll: false })}
                className={`inline-flex items-center gap-6 h-[32px] px-12 rounded-[7px] text-[12px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                  on ? "bg-surface text-text-primary font-semibold shadow-card" : "font-medium text-text-secondary hover:text-text-primary hover:bg-white/60"
                }`}
              >
                <Icon size={13} className={on ? "text-brand" : "text-text-tertiary"} aria-hidden />
                {label}
              </button>
            );
          })}
        </div>
      </nav>

      <div role="tabpanel">{seccio === "ia" ? <ModelIAPanel apiBase={apiBase} /> : <MunicipiRolsPanel apiBase={apiBase} />}</div>
    </div>
  );
}
