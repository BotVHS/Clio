"use client";

/** Ús de les eines MCP: crides, errors per codi i latència (GET /api/admin/mcp-metriques). */

import { useEffect, useState } from "react";
import { Activity } from "lucide-react";

interface Metrica {
  eina: string;
  ambit: string | null;
  acces: "LECTURA" | "ESCRIPTURA" | null;
  crides: number;
  errors: number;
  perCodi: Record<string, number>;
  msMitjana: number;
  msMax: number;
}

const PERIODES = [1, 7, 30];

export function McpMetriquesPanel() {
  const [dies, setDies] = useState(7);
  const [dades, setDades] = useState<{ eines: Metrica[]; font: string; desde: string; fins: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let viu = true;
    setError(null);
    fetch(`/api/admin/mcp-metriques?dies=${dies}`)
      .then(async (r) => {
        if (!r.ok) throw new Error("No s'han pogut carregar les mètriques");
        return r.json();
      })
      .then((d) => viu && setDades(d))
      .catch((e: unknown) => viu && setError(e instanceof Error ? e.message : "Error"));
    return () => {
      viu = false;
    };
  }, [dies]);

  const total = dades?.eines.reduce((s, e) => s + e.crides, 0) ?? 0;
  const errors = dades?.eines.reduce((s, e) => s + e.errors, 0) ?? 0;

  return (
    <section className="space-y-12">
      <div className="flex flex-wrap items-center gap-10">
        <p className="text-section-label uppercase text-text-tertiary flex items-center gap-6 flex-1">
          <Activity size={13} aria-hidden /> Ús de les eines
        </p>
        <div role="radiogroup" aria-label="Període" className="flex rounded-small border border-border overflow-hidden">
          {PERIODES.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={dies === d}
              onClick={() => setDies(d)}
              className={`px-10 min-h-[30px] text-[12px] border-l first:border-l-0 border-border ${dies === d ? "bg-brand-light text-brand font-medium" : "bg-surface text-text-secondary hover:bg-background"}`}
            >
              {d === 1 ? "Avui" : `${d} dies`}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <p className="text-[13px] text-red-600">{error}</p>
      ) : !dades ? (
        <div className="h-[120px] bg-surface border border-border rounded-card animate-pulse" />
      ) : dades.eines.length === 0 ? (
        <p className="text-[13px] text-text-tertiary">Cap crida en aquest període.</p>
      ) : (
        <>
          <p className="text-[12px] text-text-secondary">
            <strong className="text-text-primary">{total.toLocaleString("ca-ES")}</strong> crides ·{" "}
            <strong className="text-text-primary">{errors.toLocaleString("ca-ES")}</strong> errors ({total ? Math.round((errors / total) * 1000) / 10 : 0}%)
            {dades.font === "memoria" && " · només d'aquest servidor (sense Redis)"}
          </p>
          <div className="overflow-x-auto border border-border rounded-card bg-surface">
            <table className="w-full text-[12px]">
              <thead className="bg-background text-text-tertiary">
                <tr>
                  <th scope="col" className="text-left font-medium px-10 py-6">Eina</th>
                  <th scope="col" className="text-right font-medium px-10 py-6">Crides</th>
                  <th scope="col" className="text-right font-medium px-10 py-6">Errors</th>
                  <th scope="col" className="text-left font-medium px-10 py-6">Codis</th>
                  <th scope="col" className="text-right font-medium px-10 py-6">Mitjana</th>
                  <th scope="col" className="text-right font-medium px-10 py-6">Màx.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {dades.eines.map((e) => (
                  <tr key={e.eina}>
                    <td className="px-10 py-6">
                      <code className="text-text-primary">{e.eina}</code>
                      {e.ambit && <span className="text-[10px] text-text-tertiary"> · {e.ambit}{e.acces === "ESCRIPTURA" ? " · escriptura" : ""}</span>}
                    </td>
                    <td className="px-10 py-6 text-right tabular-nums">{e.crides.toLocaleString("ca-ES")}</td>
                    <td className={`px-10 py-6 text-right tabular-nums ${e.errors / Math.max(1, e.crides) > 0.2 ? "text-red-600 font-medium" : ""}`}>{e.errors.toLocaleString("ca-ES")}</td>
                    <td className="px-10 py-6 text-text-secondary">
                      {Object.entries(e.perCodi).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${n}`).join(" · ") || "—"}
                    </td>
                    <td className="px-10 py-6 text-right tabular-nums">{e.msMitjana.toLocaleString("ca-ES")} ms</td>
                    <td className="px-10 py-6 text-right tabular-nums">{e.msMax.toLocaleString("ca-ES")} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
