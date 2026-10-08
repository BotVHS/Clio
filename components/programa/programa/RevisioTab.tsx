"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, CheckCheck, ClipboardCheck, Layers, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useElementMutacions, useElements } from "@/lib/hooks-programa";
import type { ElementEstatT } from "@/lib/programa/constants";
import { TIPUS_CATALEG } from "@/lib/programa/tipus";
import type { ElementDTO } from "@/lib/programa/types";
import { EixDot, EmptyState, IconaTipus, OrigenBadge, SectionHeader, Segmented, fa } from "../ui";
import { ErrorState, SkeletonGrid, missatgeError, useRutesPrograma } from "./shared";
import { CodiChip } from "./PuntCard";
import type { ProgramaCtx } from "./ProgramaWorkspace";

type FiltreOrigen = "tots" | "IA" | "MCP";

export function RevisioTab({ ctx }: { ctx: ProgramaCtx }) {
  const rutes = useRutesPrograma();
  const { programa, punts, eixos } = ctx;
  const cap = programa.capacitats;
  const toast = useToast();
  const { data, isLoading, error, refetch } = useElements(programa.id, { origen: ["IA", "MCP"], estat: ["PENDENT"] });
  const mut = useElementMutacions(programa.id);
  const [sel, setSel] = useState<string[]>([]);
  const [origen, setOrigen] = useState<FiltreOrigen>("tots");
  const [treballant, setTreballant] = useState<string[]>([]);

  const puntMap = useMemo(() => new Map(punts.map((p) => [p.id, p])), [punts]);
  const eixMap = useMemo(() => new Map(eixos.map((e) => [e.id, e])), [eixos]);
  const items = useMemo(() => (data?.items ?? []).filter((e) => origen === "tots" || e.origen === origen), [data, origen]);

  const grups = useMemo(() => {
    const m = new Map<string, ElementDTO[]>();
    items.forEach((e) => {
      const k = e.puntId ?? "";
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(e);
    });
    return Array.from(m.entries())
      .map(([k, els]) => ({ puntId: k || null, els: els.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }))
      .sort((a, b) => {
        if (!a.puntId) return 1;
        if (!b.puntId) return -1;
        return (puntMap.get(a.puntId)?.codi ?? "").localeCompare(puntMap.get(b.puntId)?.codi ?? "", "ca", { numeric: true });
      });
  }, [items, puntMap]);

  const decideix = async (ids: string[], estat: ElementEstatT) => {
    if (!ids.length) return;
    setTreballant((t) => t.concat(ids));
    const res = await Promise.allSettled(ids.map((id) => mut.actualitzar.mutateAsync({ id, estat })));
    const ok = res.filter((r) => r.status === "fulfilled").length;
    const ko = res.length - ok;
    const verb = estat === "ACCEPTAT" ? (ok === 1 ? "acceptat" : "acceptats") : (ok === 1 ? "descartat" : "descartats");
    if (ok) toast.success(`${ok} ${ok === 1 ? "element" : "elements"} ${verb}`);
    if (ko) {
      const primer = res.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
      toast.error(`${ko} no s'han pogut actualitzar${primer ? `: ${missatgeError(primer.reason)}` : ""}`);
    }
    setSel((s) => s.filter((x) => !ids.includes(x)));
    setTreballant((t) => t.filter((x) => !ids.includes(x)));
  };

  if (isLoading) return <SkeletonGrid n={4} h={100} />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  const totals = { ia: (data?.items ?? []).filter((e) => e.origen === "IA").length, mcp: (data?.items ?? []).filter((e) => e.origen === "MCP").length };
  const totSel = items.length > 0 && sel.length === items.length;

  return (
    <div className="space-y-16">
      <div className="flex items-start gap-12 bg-violet-50/60 border border-violet-200 rounded-card p-14">
        <div className="w-[30px] h-[30px] rounded-card bg-violet-100 text-violet-700 flex items-center justify-center flex-shrink-0"><ClipboardCheck size={15} aria-hidden /></div>
        <div className="text-[12px] text-violet-900 leading-relaxed">
          <p className="font-semibold">La IA proposa, l&apos;equip decideix</p>
          <p className="text-violet-800/90 mt-2">
            Aquí hi ha tot el contingut creat per l&apos;assistent IA o per clients MCP que encara no ha revisat ningú. Accepta&apos;l per incorporar-lo al punt o descarta&apos;l.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-10 flex-wrap">
        <Segmented<FiltreOrigen>
          size="xs"
          value={origen}
          onChange={(o) => { setOrigen(o); setSel([]); }}
          options={[
            { key: "tots", label: `Tot (${totals.ia + totals.mcp})` },
            { key: "IA", label: `Assistent IA (${totals.ia})` },
            { key: "MCP", label: `MCP (${totals.mcp})` },
          ]}
        />
        {cap.editar && items.length > 0 && (
          <div className="flex items-center gap-8 flex-wrap ml-auto">
            <label className="flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer">
              <input type="checkbox" className="accent-[#0f4c81]" checked={totSel} onChange={() => setSel(totSel ? [] : items.map((e) => e.id))} />
              {sel.length ? `${sel.length} seleccionats` : "Seleccionar-ho tot"}
            </label>
            <Button size="sm" variant="secondary" disabled={!sel.length} onClick={() => decideix(sel, "ACCEPTAT")}><CheckCheck size={12} aria-hidden /> Acceptar</Button>
            <Button size="sm" variant="danger" disabled={!sel.length} onClick={() => decideix(sel, "DESCARTAT")}><X size={12} aria-hidden /> Descartar</Button>
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState icon={CheckCheck} title="Tot revisat">
          No hi ha contingut de l&apos;assistent IA ni de clients MCP pendent de revisió.
        </EmptyState>
      ) : (
        <div className="space-y-20">
          {grups.map((g) => {
            const p = g.puntId ? puntMap.get(g.puntId) : null;
            const eix = p?.eixId ? eixMap.get(p.eixId) : null;
            const idsGrup = g.els.map((e) => e.id);
            return (
              <section key={g.puntId ?? "programa"} className="space-y-8">
                <SectionHeader icon={p ? undefined : Layers} title={p ? p.titol : "Nivell de programa"} count={g.els.length}>
                  {p && (
                    <span className="flex items-center gap-6">
                      <EixDot color={eix?.color} />
                      <CodiChip codi={p.codi} />
                      <Link href={rutes.punt(programa.id, p.id)} className="text-[11px] font-medium text-brand hover:underline flex items-center gap-2">Obrir el punt <ArrowUpRight size={11} aria-hidden /></Link>
                    </span>
                  )}
                  {cap.editar && g.els.length > 1 && (
                    <button type="button" onClick={() => decideix(idsGrup, "ACCEPTAT")} className="text-[11px] font-medium text-green-700 hover:underline whitespace-nowrap">Acceptar-ho tot</button>
                  )}
                </SectionHeader>
                <ul className="bg-surface border border-border rounded-card shadow-card divide-y divide-border">
                  {g.els.map((e) => {
                    const m = sel.includes(e.id);
                    const ocupat = treballant.includes(e.id);
                    return (
                      <li key={e.id} className={`flex items-start gap-10 px-14 py-12 transition-colors ${m ? "bg-brand-light/30" : ""} ${ocupat ? "opacity-60" : ""}`}>
                        {cap.editar && (
                          <input type="checkbox" className="accent-[#0f4c81] mt-[3px]" checked={m} onChange={() => setSel((s) => (m ? s.filter((x) => x !== e.id) : s.concat(e.id)))} aria-label={`Seleccionar «${e.titol}»`} />
                        )}
                        <span className="w-[26px] h-[26px] rounded-small bg-background border border-border flex items-center justify-center flex-shrink-0 text-text-secondary">
                          <IconaTipus tipus={e.tipus} size={13} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-6 flex-wrap">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">{TIPUS_CATALEG[e.tipus].label}</span>
                            <OrigenBadge origen={e.origen} detall={e.origenDetall} />
                            {e.origenDetall && <span className="text-[11px] text-text-tertiary truncate max-w-[260px]" title={e.origenDetall}>{e.origenDetall}</span>}
                          </div>
                          <p className="text-[13px] font-medium text-text-primary mt-3 leading-snug">{e.titol}</p>
                          {e.contingut && <p className="text-[12px] text-text-secondary mt-3 line-clamp-2 whitespace-pre-line">{e.contingut}</p>}
                          <p className="text-[11px] text-text-tertiary mt-4">{fa(e.createdAt)}{e.autor ? ` · ${e.autor.name}` : ""}</p>
                        </div>
                        <div className="flex items-center gap-4 flex-shrink-0 flex-wrap justify-end">
                          {cap.editar && (
                            <>
                              <Button size="sm" variant="secondary" disabled={ocupat} onClick={() => decideix([e.id], "ACCEPTAT")} aria-label={`Acceptar «${e.titol}»`}>
                                <Check size={12} className="text-green-600" aria-hidden /> <span className="hidden sm:inline">Acceptar</span>
                              </Button>
                              <Button size="sm" variant="ghost" disabled={ocupat} onClick={() => decideix([e.id], "DESCARTAT")} aria-label={`Descartar «${e.titol}»`}>
                                <X size={12} aria-hidden /> <span className="hidden sm:inline">Descartar</span>
                              </Button>
                            </>
                          )}
                          {e.puntId && (
                            <Link href={rutes.punt(programa.id, e.puntId, TIPUS_CATALEG[e.tipus].pestanya)} className="p-6 rounded-small text-text-tertiary hover:text-brand hover:bg-background" aria-label="Obrir al punt" title="Obrir al punt">
                              <ArrowUpRight size={14} />
                            </Link>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
