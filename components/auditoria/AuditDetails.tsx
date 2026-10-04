"use client";

/**
 * Detalls d'un event d'auditoria: llista clau → valor llegible (amb els
 * objectes niats com a JSON compacte) i, a sota, el JSON complet formatat.
 * Compartit pel visor global (/logs) i per Configuració → Auditoria dels espais.
 */

import { useState } from "react";
import { Check, Copy } from "lucide-react";

const CLAU_LABELS: Record<string, string> = {
  espaiId: "Espai (id)",
  slug: "Espai",
  camps: "Camps canviats",
  canvis: "Canvis",
  before: "Abans",
  after: "Després",
  abans: "Abans",
  despres: "Després",
  reason: "Motiu",
  motiu: "Motiu",
  checks: "Permís demanat",
  via: "Via",
  tool: "Eina",
  filtres: "Filtres",
  files: "Files",
  resultats: "Resultats",
  mida: "Mida (bytes)",
  bytes: "Mida (bytes)",
  mimeType: "Tipus de fitxer",
  caracters: "Caràcters",
};

function valorText(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "sí" : "no";
  if (typeof v === "string") return v;
  if (typeof v === "number") return v.toLocaleString("ca-ES");
  return JSON.stringify(v);
}

/** Objecte pla de canvis (camp → "abans→després") */
function esMapaCanvis(v: unknown): v is Record<string, string> {
  return !!v && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => typeof x === "string");
}

export function AuditDetails({ details }: { details: unknown }) {
  const [copiat, setCopiat] = useState(false);
  if (details === null || details === undefined) {
    return <p className="text-[12px] text-text-tertiary">Sense detalls.</p>;
  }
  const json = JSON.stringify(details, null, 2);
  const entrades = typeof details === "object" && !Array.isArray(details) ? Object.entries(details as Record<string, unknown>) : [];

  const copia = async () => {
    try {
      await navigator.clipboard.writeText(json);
      setCopiat(true);
      setTimeout(() => setCopiat(false), 1500);
    } catch {
      /* el porta-retalls no és disponible */
    }
  };

  return (
    <div className="space-y-12">
      {entrades.length > 0 && (
        <dl className="grid grid-cols-[minmax(96px,auto)_1fr] gap-x-12 gap-y-6 text-[12px]">
          {entrades.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-text-tertiary font-medium break-words">{CLAU_LABELS[k] ?? k}</dt>
              <dd className="text-text-primary min-w-0 break-words">
                {(k === "canvis" || k === "filtres") && esMapaCanvis(v) && Object.keys(v).length ? (
                  <ul className="space-y-2">
                    {Object.entries(v).map(([ck, cv]) => (
                      <li key={ck} className="font-mono text-[11px]">
                        <span className="text-text-secondary">{ck}:</span> {cv}
                      </li>
                    ))}
                  </ul>
                ) : k === "camps" && typeof v === "string" && v ? (
                  <span className="flex flex-wrap gap-4">
                    {v.split(",").map((c) => (
                      <span key={c} className="px-6 py-[1px] rounded-pill bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-700">
                        {c}
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className={typeof v === "object" && v !== null ? "font-mono text-[11px] text-text-secondary" : ""}>{valorText(v)}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div>
        <div className="flex items-center justify-between mb-4">
          <p className="text-[11px] font-semibold text-text-tertiary uppercase tracking-wide">JSON</p>
          <button
            type="button"
            onClick={() => void copia()}
            className="inline-flex items-center gap-4 text-[11px] text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded"
          >
            {copiat ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}
            {copiat ? "Copiat" : "Copia"}
          </button>
        </div>
        <pre className="text-[11px] leading-[1.5] font-mono text-text-secondary bg-background border border-border rounded-small p-10 overflow-x-auto max-h-[320px]">{json}</pre>
      </div>
    </div>
  );
}
