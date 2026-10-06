"use client";

/**
 * Configuració → Dades brutes: arxiu en brut de tot el que s'ha descarregat de
 * parlament.cat (comú a tots els espais). Recomptes i mida per font, darrera
 * descàrrega, documents de l'espai amb text extret i navegació/descàrrega de
 * cada element. Permís: configuracio.dades_brutes (GESTIONAR).
 */

import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Archive, Download, Eye, HardDrive } from "lucide-react";
import { formatBytes } from "@/lib/drive-file-types";
import { ActionButton, EmptyState, ErrorState, FilterBar, FilterSelect, SearchInput, SectionCard, Skeleton, StatGrid, StatTile } from "../ui";

const FONT_LABELS: Record<string, string> = {
  "siap-api": "API JSON del SIAP",
  "siap-apex": "Cercadors APEX del SIAP",
  "siap-document": "Documents (PDF)",
  canal: "Canal Parlament",
  web: "Web parlament.cat",
  socrata: "Dades obertes (Socrata)",
  altre: "Altres",
};

const ESTAT_DOC_LABELS: Record<string, string> = { OK: "amb text", SENSE_TEXT: "sense text", PENDENT: "pendents", ERROR: "amb error" };

interface RawMeta {
  id: string;
  url: string;
  metode: string;
  font: string;
  clau: string | null;
  status: number;
  contentType: string | null;
  sha256: string;
  mida: number;
  aDisc: boolean;
  fetchedAt: string;
  vistAt: string;
  vegades: number;
}

interface RespostaRaw {
  estadistiques: {
    total: number;
    mida: number;
    versions: number;
    perFont: Array<{ font: string; n: number; mida: number; darrera: string | null; aDisc: number }>;
    retencioDies: number;
    actiu: boolean;
  };
  items: RawMeta[];
  seguent: string | null;
  documents: { total: number; perEstat: Record<string, number>; perTipus: Record<string, number> };
}

const nf = new Intl.NumberFormat("ca-ES");
const dataCurta = (s: string | null) => (s ? new Date(s).toLocaleString("ca-ES", { dateStyle: "short", timeStyle: "short" }) : "—");

export function DadesBrutesCard({ apiBase }: { apiBase: string }) {
  const [obert, setObert] = useState(false);
  const [font, setFont] = useState("");
  const [cerca, setCerca] = useState("");
  const [q, setQ] = useState("");

  const llista = useInfiniteQuery({
    queryKey: ["parlament-dades-brutes", apiBase, font, q],
    enabled: obert,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const sp = new URLSearchParams({ limit: "50", ...(font && { font }), ...(q && { q }), ...(pageParam && { cursor: pageParam }) });
      const r = await fetch(`${apiBase}/dades-brutes?${sp}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((d as { error?: string }).error || "No s'han pogut carregar les dades brutes");
      return d as RespostaRaw;
    },
    getNextPageParam: (last) => last.seguent,
  });

  const primera = llista.data?.pages[0];
  const items = llista.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <SectionCard
      title="Dades brutes"
      icon={<Archive size={15} />}
      description="Còpia íntegra de cada resposta obtinguda de parlament.cat (API, cercadors, pàgines, PDF, Canal). El contingut idèntic no es duplica; quan canvia se'n guarda l'historial."
      actions={!obert ? <ActionButton variant="secondary" size="sm" onClick={() => setObert(true)}><Eye size={13} aria-hidden /> Mostra</ActionButton> : undefined}
    >
      {!obert ? (
        <p className="text-[12px] text-text-tertiary">Obre-ho per veure els recomptes i navegar per l&apos;arxiu.</p>
      ) : llista.isError ? (
        <ErrorState title="No s'han pogut carregar les dades brutes" message={(llista.error as Error).message} onRetry={() => llista.refetch()} />
      ) : !primera ? (
        <div className="space-y-10" aria-busy="true">
          <Skeleton className="h-[64px] w-full" />
          <Skeleton className="h-[120px] w-full" />
        </div>
      ) : (
        <div className="space-y-16">
          <StatGrid cols={4}>
            <StatTile label="Respostes arxivades" value={nf.format(primera.estadistiques.total)} detail={`${nf.format(primera.estadistiques.versions)} descàrregues`} />
            <StatTile label="Mida" value={formatBytes(primera.estadistiques.mida)} detail="sense comprimir" icon={<HardDrive size={14} />} />
            <StatTile label="Documents de l'espai" value={nf.format(primera.documents.total)} detail={Object.entries(primera.documents.perEstat).map(([e, n]) => `${nf.format(n)} ${ESTAT_DOC_LABELS[e] ?? e}`).join(" · ") || "—"} />
            <StatTile label="Retenció" value={primera.estadistiques.retencioDies ? `${primera.estadistiques.retencioDies} dies` : "Per sempre"} detail={primera.estadistiques.actiu ? "Arxiu actiu" : "Arxiu desactivat"} tone={primera.estadistiques.actiu ? "default" : "warning"} />
          </StatGrid>

          {primera.estadistiques.perFont.length > 0 && (
            <div className="overflow-x-auto -mx-4 px-4">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-[0.5px] text-text-tertiary">
                    <th className="py-6 pr-12 font-semibold">Font</th>
                    <th className="py-6 pr-12 font-semibold text-right">Elements</th>
                    <th className="py-6 pr-12 font-semibold text-right">Mida</th>
                    <th className="py-6 pr-12 font-semibold text-right hidden sm:table-cell">A disc</th>
                    <th className="py-6 font-semibold">Darrera</th>
                  </tr>
                </thead>
                <tbody>
                  {primera.estadistiques.perFont.map((f) => (
                    <tr key={f.font} className="border-t border-border">
                      <td className="py-6 pr-12">
                        <button type="button" className="text-brand hover:underline" onClick={() => setFont(f.font)}>{FONT_LABELS[f.font] ?? f.font}</button>
                      </td>
                      <td className="py-6 pr-12 text-right tabular-nums">{nf.format(f.n)}</td>
                      <td className="py-6 pr-12 text-right tabular-nums">{formatBytes(f.mida)}</td>
                      <td className="py-6 pr-12 text-right tabular-nums hidden sm:table-cell">{nf.format(f.aDisc)}</td>
                      <td className="py-6 whitespace-nowrap">{dataCurta(f.darrera)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setQ(cerca.trim());
            }}
          >
            <FilterBar>
              <SearchInput
                value={cerca}
                onChange={(e) => setCerca(e.target.value)}
                placeholder="URL, número de tramitació, id de document, sha…"
                aria-label="Cerca a les dades brutes"
                wrapperClassName="flex-1 min-w-[200px]"
              />
              <FilterSelect label="Font" value={font} onChange={setFont} active={!!font}>
                <option value="">Totes les fonts</option>
                {Object.entries(FONT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </FilterSelect>
            </FilterBar>
          </form>

          {items.length === 0 ? (
            <EmptyState compact icon={<Archive size={18} />} title="Cap element" text="Encara no s'ha arxivat res amb aquests filtres." />
          ) : (
            <ul className="divide-y divide-border rounded-card border border-border bg-surface">
              {items.map((it) => (
                <li key={it.id} className="p-10 flex flex-col sm:flex-row sm:items-center gap-6 sm:gap-12">
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-mono text-text-primary truncate" title={it.url}>
                      <span className="text-text-tertiary">{it.metode} </span>
                      {it.url.replace(/^https?:\/\/(www\.)?/, "")}
                    </p>
                    <p className="text-[11px] text-text-tertiary mt-2">
                      {FONT_LABELS[it.font] ?? it.font}
                      {it.clau ? ` · ${it.clau}` : ""} · {it.status} · {it.contentType?.split(";")[0] ?? "?"} · {formatBytes(it.mida)}
                      {it.aDisc ? " · a disc" : ""} · {dataCurta(it.fetchedAt)}
                      {it.vegades > 1 ? ` · vist ${nf.format(it.vegades)} vegades (darrera ${dataCurta(it.vistAt)})` : ""}
                    </p>
                  </div>
                  <div className="flex gap-6 shrink-0">
                    <a href={`${apiBase}/dades-brutes/${it.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-5 h-[28px] px-10 rounded-small border border-border text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-slate-50">
                      <Eye size={13} aria-hidden /> Veure
                    </a>
                    <a href={`${apiBase}/dades-brutes/${it.id}?descarregar=1`} className="inline-flex items-center gap-5 h-[28px] px-10 rounded-small border border-border text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-slate-50">
                      <Download size={13} aria-hidden /> Descarrega
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {llista.hasNextPage && (
            <div className="flex justify-center">
              <ActionButton variant="secondary" size="sm" loading={llista.isFetchingNextPage} onClick={() => llista.fetchNextPage()}>
                Carrega&apos;n més
              </ActionButton>
            </div>
          )}
        </div>
      )}
    </SectionCard>
  );
}
