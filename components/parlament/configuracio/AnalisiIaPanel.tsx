"use client";

/**
 * Configuració → Anàlisi IA de les sessions (API .../analisi-ia,
 * lib/parlament-plens-ia-worker.ts):
 *  - anàlisi automàtica en acabar la transcripció pròpia (Ple / comissions) i
 *    límit diari d'anàlisis;
 *  - «Analitza tots els plens transcrits», «Analitza les comissions»,
 *    «Anàlisi transversal (MULTI)» i «Seguiment de compromisos», amb progrés i
 *    cancel·lació. Tot queda en quarantena (Anàlisi IA → Propostes).
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Handshake, Landmark, Layers, Sparkles, Users } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import type { ResumAnalisiDTO } from "@/lib/parlament-plens-ia-worker";
import { useParlament } from "../ParlamentContext";
import { ActionButton, CapMeter, JobPanel, SectionCard, controlCls, type JobEstat, type JobView } from "../ui";

type Resum = ResumAnalisiDTO & { pot: { ple: boolean; comissions: boolean } };

async function json<T>(res: Response, fallback: string): Promise<T> {
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((d as { error?: string }).error || fallback);
  return d as T;
}

function estatAmbit(a: Resum["ambits"][number]): JobEstat {
  if (a.enCurs) return "running";
  if (a.pendents) return "queued";
  if (a.errors && !a.fetes) return "error";
  if (a.fetes) return a.errors ? "partial" : "done";
  return "idle";
}

export function AnalisiIaPanel() {
  const { apiBase, basePath } = useParlament();
  const qc = useQueryClient();
  const { success: toastOk, error: toastError } = useToast();
  const key = ["parlament-analisi-resum", apiBase];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => json<Resum>(await fetch(`${apiBase}/analisi-ia`, { cache: "no-store" }), "No s'ha pogut carregar l'anàlisi IA"),
    refetchInterval: (query) => {
      const d = query.state.data as Resum | undefined;
      return d && (d.ambits.some((a) => a.pendents || a.enCurs) || d.multi.pendents + d.multi.enCurs + d.seguiment.pendents + d.seguiment.enCurs > 0) ? 5000 : false;
    },
  });
  const [fent, setFent] = useState<string | null>(null);
  const [maxDia, setMaxDia] = useState("");
  useEffect(() => {
    if (q.data) setMaxDia(String(q.data.config.maxDia));
  }, [q.data?.config.maxDia]); // eslint-disable-line react-hooks/exhaustive-deps

  async function accio(id: string, body: Record<string, unknown>, ok: string) {
    setFent(id);
    try {
      const r = await json<Record<string, unknown>>(await fetch(`${apiBase}/analisi-ia`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), "No s'ha pogut fer");
      toastOk(typeof r.encuades === "number" ? `${ok}: ${r.encuades} sessions encuades` : ok);
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toastError((e as Error).message);
    } finally {
      setFent(null);
    }
  }

  if (!q.data) {
    return (
      <SectionCard title="Anàlisi IA de les sessions" icon={<Sparkles size={15} />}>
        <p className="text-[12px] text-text-secondary">{q.isError ? (q.error as Error).message : "Carregant…"}</p>
      </SectionCard>
    );
  }
  const d = q.data;
  const pendentsProp = Object.values(d.propostesPendents).reduce((n, x) => n + x, 0);
  return (
    <div className="space-y-12">
      <SectionCard
        title="Anàlisi IA de les sessions"
        icon={<Sparkles size={15} />}
        description={
          <>
            Analitza cada sessió a partir de la transcripció pròpia (revisada amb Qwen quan n&apos;hi ha) amb el model d&apos;IA de l&apos;espai
            {d.model ? <> (<span className="font-semibold">{d.model}</span>)</> : null}. El resultat queda pendent de revisar a{" "}
            <Link href={`${basePath}/analisi`} className="text-brand hover:underline">Anàlisi IA</Link>
            {pendentsProp ? ` (${pendentsProp} pendents)` : ""}.
          </>
        }
      >
        {!d.disponible && <p role="alert" className="mb-10 text-[12px] text-red-700">{d.motiu}</p>}
        <div className="flex flex-wrap items-end gap-16">
          <label className="inline-flex items-center gap-8 text-[12.5px]">
            <input type="checkbox" checked={d.config.auto.ple} disabled={!d.pot.ple || fent === "config"} onChange={(e) => accio("config", { accio: "config", auto: { ple: e.target.checked } }, "Configuració desada")} />
            Analitza automàticament els plens
          </label>
          <label className="inline-flex items-center gap-8 text-[12.5px]">
            <input type="checkbox" checked={d.config.auto.comissions} disabled={!d.pot.comissions || fent === "config"} onChange={(e) => accio("config", { accio: "config", auto: { comissions: e.target.checked } }, "Configuració desada")} />
            Analitza automàticament les comissions
          </label>
          <label className="space-y-4">
            <span className="block text-[11px] font-semibold text-text-secondary">Màxim d&apos;anàlisis cada 24 h</span>
            <span className="flex gap-6">
              <input type="number" min={1} max={1000} className={`${controlCls} w-[90px]`} value={maxDia} disabled={!d.pot.ple} onChange={(e) => setMaxDia(e.target.value)} />
              <ActionButton size="sm" variant="secondary" disabled={!d.pot.ple || !maxDia || +maxDia === d.config.maxDia} loading={fent === "max"} onClick={() => accio("max", { accio: "config", maxDia: Math.max(1, Math.min(1000, parseInt(maxDia, 10) || 1)) }, "Límit desat")}>
                Desa
              </ActionButton>
            </span>
          </label>
        </div>
        <CapMeter className="mt-12" cap={{ key: "24h", label: "Anàlisis de sessió", usat: d.fetes24h, max: d.config.maxDia, unitat: "", periode: "darreres 24 h" }} />
      </SectionCard>

      {d.ambits.map((a) => {
        const ple = a.ambit === "PLE";
        const pot = ple ? d.pot.ple : d.pot.comissions;
        const job: JobView = {
          id: a.ambit,
          titol: ple ? "Plens" : "Comissions",
          estat: estatAmbit(a),
          fet: a.ambAnalisi,
          total: a.transcrites,
          unitat: "sessions",
          fase: a.pendents || a.enCurs ? `${a.enCurs} en curs · ${a.pendents} a la cua` : null,
          stats: [
            { label: "Transcrites", value: a.transcrites },
            { label: "Amb anàlisi", value: a.ambAnalisi },
            { label: "Fetes", value: a.fetes },
            { label: "Errors", value: a.errors },
          ],
        };
        return (
          <JobPanel
            key={a.ambit}
            job={job}
            icon={ple ? <Landmark size={16} /> : <Users size={16} />}
            description={`Encua l'anàlisi de totes les sessions ${ple ? "del Ple" : "de comissió"} amb transcripció pròpia que encara no s'han analitzat (de la més recent a la més antiga), dins del límit diari.`}
            busy={fent === a.ambit}
            disabled={!pot || !d.disponible || a.transcrites === 0}
            disabledReason={!d.disponible ? d.motiu ?? undefined : !pot ? `Cal el permís «Analitzar amb IA» (${ple ? "plens" : "comissions"})` : "No hi ha sessions transcrites"}
            startLabel={ple ? "Analitza tots els plens transcrits" : "Analitza les comissions"}
            startIcon={<Sparkles size={12} aria-hidden />}
            onStart={pot ? () => accio(a.ambit, { accio: "lot", ambit: a.ambit }, "Anàlisi en bloc engegada") : undefined}
            onCancel={pot ? () => accio(a.ambit, { accio: "cancella", ambit: a.ambit }, "Anàlisis cancel·lades") : undefined}
          />
        );
      })}

      {(["MULTI", "SEGUIMENT"] as const).map((fase) => {
        const s = fase === "MULTI" ? d.multi : d.seguiment;
        const job: JobView = {
          id: fase,
          titol: fase === "MULTI" ? "Anàlisi transversal (MULTI)" : "Seguiment de compromisos",
          estat: s.enCurs ? "running" : s.pendents ? "queued" : "idle",
          fase: s.enCurs ? "Analitzant" : s.pendents ? "A la cua" : null,
        };
        return (
          <JobPanel
            key={fase}
            job={job}
            icon={fase === "MULTI" ? <Layers size={16} /> : <Handshake size={16} />}
            description={
              fase === "MULTI"
                ? "Evolució de les posicions dels grups, aliances, compromisos incomplerts i temes recurrents a partir de les anàlisis acceptades."
                : "Verifica els compromisos pendents del Govern amb el que s'ha dit a les sessions posteriors."
            }
            busy={fent === fase}
            disabled={!d.pot.ple || !d.disponible}
            disabledReason={!d.disponible ? d.motiu ?? undefined : "Cal el permís «Analitzar amb IA» (plens)"}
            startLabel={fase === "MULTI" ? "Anàlisi transversal" : "Seguiment de compromisos"}
            startIcon={<Sparkles size={12} aria-hidden />}
            onStart={d.pot.ple ? () => accio(fase, { accio: fase === "MULTI" ? "multi" : "seguiment" }, "Anàlisi encuada") : undefined}
            onCancel={d.pot.ple ? () => accio(fase, { accio: "cancella", fase }, "Anàlisi cancel·lada") : undefined}
          />
        );
      })}
    </div>
  );
}
