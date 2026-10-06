"use client";

/**
 * Radar d'iniciatives de l'espai parlamentari: totes les iniciatives de la
 * legislatura (sincronitzades del SIAP) amb filtres per tipologia, grup
 * proponent, estat, comissió, pròpies/seguides i text. Els filtres viuen a
 * l'URL perquè tornar de la fitxa conservi la vista.
 */

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, FileText, RefreshCw, Star, UserRound } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { legislaturaRomana } from "@/lib/parlament-composicio";
import { CATEGORIA_LABELS, ESTATS_INICIATIVA, titolSensePrefix, type CategoriaIniciativa, type EstatIniciativaKey } from "@/lib/parlament-iniciatives-core";
import { tramASlug } from "@/lib/parlament-siap-core";
import type { IniciativaFilaDTO, RadarDTO } from "@/lib/parlament-iniciatives-server";
import { useParlament } from "../ParlamentContext";
import { IniciativaPrevia, type IniciativaPreviaRef } from "./IniciativaPrevia";
import {
  ActionButton, ErrorState, FilterBar, FilterSelect, PageHeader, ResultCount, SearchInput, SectionCard, SkeletonRows, StatGrid, StatTile, StatusBadge,
} from "../ui";
import { IniciativesRadar, SavedFiltersBar, TipologiaMix, VizEmptyState, tipologia, type IniciativaView, type TipologiaKey } from "../ui/viz";

/** Camps opcionals que el servidor pot afegir a la fila (si no hi són, no es mostren). */
type FilaAmbCos = IniciativaFilaDTO & { extracte?: string | null; teResposta?: boolean };

const ORDRES = [
  { value: "recents", label: "Més recents" },
  { value: "antigues", label: "Més antigues" },
  { value: "tram", label: "Per número" },
  { value: "actualitzades", label: "Actualitzades fa poc" },
];

export function IniciativesApp() {
  const { apiBase, basePath, can, legislatura } = useParlament();
  const router = useRouter();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const potEditar = can("iniciatives", "EDIT");
  const [text, setText] = useState(sp.get("q") ?? "");
  const [previa, setPrevia] = useState<IniciativaPreviaRef | null>(null);

  const query = sp.toString();
  const radar = useQuery({
    queryKey: ["parlament-iniciatives", apiBase, query],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<RadarDTO> => {
      const r = await fetch(`${apiBase}/iniciatives?${query}`, { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      return r.json();
    },
  });

  const setParam = (canvis: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(canvis)) {
      if (v === null || v === "") p.delete(k);
      else p.set(k, v);
    }
    if (!("pagina" in canvis)) p.delete("pagina");
    router.replace(`?${p.toString()}`, { scroll: false });
  };

  const d = radar.data;
  const grupPerCodi = useMemo(() => new Map((d?.facetes.grups ?? []).map((g) => [g.codi, g])), [d?.facetes.grups]);
  const filtresActius = ["q", "tipologia", "categoria", "grup", "estat", "organ", "propies", "seguides"].filter((k) => sp.get(k));
  const colorPropi = d?.facetes.grups.find((g) => g.propi)?.color ?? undefined;
  const files: IniciativaView[] = useMemo(
    () =>
      (d?.files ?? []).map((ini) => ({
        id: ini.id,
        numExpedient: ini.numTram,
        tipologia: ini.tipologia,
        // Sense el text predefinit de la tipologia (ja la indica la icona): «Pregunta al Govern … sobre X» → «X»
        titol: titolSensePrefix(ini.titol, ini.tipologia),
        dataObertura: ini.dataObertura,
        proponents: ini.proponentsGrups.map((c) => {
          const g = grupPerCodi.get(c);
          return { label: g?.sigles ?? g?.nom ?? c, nom: g?.nom, color: g?.color ?? "#94a3b8", propi: g?.propi };
        }),
        proponentsText: ini.proponents,
        estat: ini.estat,
        comissio: ini.organ,
        propia: ini.propia,
        seguida: ini.seguida,
        // Camps opcionals del servidor (extracte del cos del BOPC i resposta publicada)
        extracte: (ini as FilaAmbCos).extracte ?? null,
        resposta: (ini as FilaAmbCos).teResposta ?? false,
      })),
    [d?.files, grupPerCodi]
  );
  const perId = useMemo(() => new Map((d?.files ?? []).map((ini) => [ini.id, ini])), [d?.files]);
  const mix = useMemo(() => {
    const out: Partial<Record<TipologiaKey, number>> = {};
    for (const t of d?.facetes.tipologies ?? []) {
      const k = tipologia(t.codi).key;
      out[k] = (out[k] ?? 0) + t.n;
    }
    return out;
  }, [d?.facetes.tipologies]);
  // Vistes ràpides (combinables amb la resta de filtres)
  const vista = sp.get("propies") === "1" ? "propies" : sp.get("seguides") === "1" ? "seguides" : sp.get("estat") === "OBERTES" ? "obertes" : "totes";
  const triaVista = (v: string) =>
    setParam({ propies: v === "propies" ? "1" : null, seguides: v === "seguides" ? "1" : null, estat: v === "obertes" ? "OBERTES" : sp.get("estat") === "OBERTES" ? null : sp.get("estat") });
  const pagines = d ? Math.max(1, Math.ceil(d.total / d.mida)) : 1;
  const pagina = d?.pagina ?? 1;

  async function canviaSeguida(ini: IniciativaFilaDTO) {
    try {
      const r = await fetch(`${apiBase}/iniciatives/${tramASlug(ini.numTram)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seguida: !ini.seguida }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      toastSuccess(ini.seguida ? `Has deixat de seguir ${ini.numTram}` : `Segueixes ${ini.numTram}`);
      qc.invalidateQueries({ queryKey: ["parlament-iniciatives", apiBase] });
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut desar");
    }
  }

  const href = (ini: IniciativaFilaDTO) => `${basePath}/iniciatives/${tramASlug(ini.numTram)}${query ? `?tornar=${encodeURIComponent(query)}` : ""}`;

  return (
    <div className="max-w-[1200px] space-y-16">
      <PageHeader
        title="Iniciatives"
        icon={<FileText size={18} />}
        subtitle={`Radar de totes les iniciatives registrades${legislatura ? ` a la ${legislaturaRomana(d?.legislatura ?? legislatura)} legislatura` : ""}, amb la tramitació publicada a parlament.cat.`}
        actions={
          can("sincronitzacio") ? (
            <Link href={`${basePath}/sincronitzacio`} className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-[13px] font-semibold text-text-primary hover:border-slate-300 hover:bg-slate-50">
              <RefreshCw size={14} aria-hidden /> Sincronització
            </Link>
          ) : undefined
        }
      />

      {d && (
        <StatGrid>
          <StatTile label="Iniciatives al radar" value={d.resum.total.toLocaleString("ca-ES")} icon={<FileText size={14} />} />
          <StatTile label="Pròpies" value={d.resum.propies.toLocaleString("ca-ES")} icon={<UserRound size={14} />} detail="Del grup propi" />
          <StatTile label="Seguides" value={d.resum.seguides.toLocaleString("ca-ES")} icon={<Star size={14} />} detail="Terminis a l'agenda" />
          <StatTile label="Obertes" value={d.resum.obertes.toLocaleString("ca-ES")} icon={<RefreshCw size={14} />} detail="En tramitació o pendents de detall" />
        </StatGrid>
      )}

      {d && d.resum.total > 0 && (
        <>
          <SavedFiltersBar
            actiu={vista}
            onSelect={triaVista}
            filtres={[
              { id: "totes", label: "Totes", count: d.resum.total },
              { id: "propies", label: "Pròpies", count: d.resum.propies, color: colorPropi, icon: colorPropi ? undefined : <UserRound size={12} aria-hidden /> },
              { id: "seguides", label: "Seguides", count: d.resum.seguides, icon: <Star size={12} aria-hidden /> },
              { id: "obertes", label: "Obertes", count: d.resum.obertes },
            ]}
          />
          {d.facetes.tipologies.length > 0 && (
            <SectionCard padded>
              <TipologiaMix counts={mix} />
            </SectionCard>
          )}
        </>
      )}

      <FilterBar
        right={d ? <ResultCount shown={d.files.length} total={d.total} noun="iniciatives" /> : undefined}
      >
        <form
          className="w-full sm:w-[280px]"
          onSubmit={(e) => {
            e.preventDefault();
            setParam({ q: text.trim() || null });
          }}
          role="search"
        >
          <SearchInput
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => text.trim() !== (sp.get("q") ?? "") && setParam({ q: text.trim() || null })}
            placeholder="Cerca per títol, tram o proponent"
            aria-label="Cerca iniciatives"
          />
        </form>
        <FilterSelect label="Tipologia" value={sp.get("tipologia") ?? sp.get("categoria") ?? ""} active={!!(sp.get("tipologia") || sp.get("categoria"))}
          onChange={(v) => setParam(v.startsWith("cat:") ? { categoria: v.slice(4), tipologia: null } : { tipologia: v || null, categoria: null })}
        >
          <option value="">Totes les tipologies</option>
          <optgroup label="Categories">
            {(Object.keys(CATEGORIA_LABELS) as CategoriaIniciativa[]).map((c) => (
              <option key={c} value={`cat:${c}`}>{CATEGORIA_LABELS[c]}</option>
            ))}
          </optgroup>
          <optgroup label="Tipologies">
            {d?.facetes.tipologies.map((t) => (
              <option key={t.codi} value={t.codi}>{t.codi} · {t.nom} ({t.n.toLocaleString("ca-ES")})</option>
            ))}
          </optgroup>
        </FilterSelect>
        <FilterSelect label="Grup proponent" value={sp.get("grup") ?? ""} active={!!sp.get("grup")} onChange={(v) => setParam({ grup: v || null })}>
          <option value="">Tots els grups</option>
          {d?.facetes.grups.map((g) => (
            <option key={g.codi} value={g.codi}>{g.sigles ?? g.nom}{g.propi ? " (propi)" : ""}</option>
          ))}
        </FilterSelect>
        <FilterSelect label="Estat" value={sp.get("estat") ?? ""} active={!!sp.get("estat")} onChange={(v) => setParam({ estat: v || null })}>
          <option value="">Tots els estats</option>
          <option value="OBERTES">Obertes</option>
          <option value="TANCADES">Tancades</option>
          {(Object.keys(ESTATS_INICIATIVA) as EstatIniciativaKey[]).map((k) => (
            <option key={k} value={k}>{ESTATS_INICIATIVA[k].label}</option>
          ))}
        </FilterSelect>
        <FilterSelect label="Comissió" value={sp.get("organ") ?? ""} active={!!sp.get("organ")} onChange={(v) => setParam({ organ: v || null })}>
          <option value="">Totes les comissions</option>
          {d?.facetes.organs.map((o) => (
            <option key={o.organ} value={o.organ}>{o.organ} ({o.n})</option>
          ))}
        </FilterSelect>
        <FilterSelect label="Ordre" value={sp.get("ordre") ?? "recents"} onChange={(v) => setParam({ ordre: v === "recents" ? null : v })}>
          {ORDRES.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </FilterSelect>
        {filtresActius.length > 0 && (
          <button type="button" onClick={() => { setText(""); router.replace("?", { scroll: false }); }} className="text-[12px] font-medium text-brand hover:underline px-4">
            Treure filtres
          </button>
        )}
      </FilterBar>

      {radar.isError ? (
        <ErrorState title="No s'han pogut carregar les iniciatives" message={(radar.error as Error).message} onRetry={() => radar.refetch()} />
      ) : !d ? (
        <SkeletonRows rows={8} avatar={false} />
      ) : !d.legislatura ? (
        <VizEmptyState cas="iniciatives" title="L'espai no té legislatura" text="Configura la legislatura de l'espai (Configuració) per poder sincronitzar les iniciatives." />
      ) : d.resum.total === 0 ? (
        <VizEmptyState
          cas="sync"
          title="Encara no s'ha sincronitzat cap iniciativa"
          text="Les iniciatives es porten de parlament.cat cada dia (i les novetats, cada hora). També es pot llançar ara des de Sincronització."
          action={can("sincronitzacio") ? <Link href={`${basePath}/sincronitzacio`} className="text-[13px] font-semibold text-brand hover:underline">Anar a Sincronització</Link> : undefined}
        />
      ) : d.files.length === 0 ? (
        <VizEmptyState cas="cerca" compact title="Cap iniciativa amb aquests filtres" action={<ActionButton variant="secondary" size="sm" onClick={() => { setText(""); router.replace("?", { scroll: false }); }}>Treure filtres</ActionButton>} />
      ) : (
        <>
          <IniciativesRadar
            rows={files}
            sortable={false}
            busy={radar.isFetching}
            hrefFor={(r) => href(perId.get(r.id)!)}
            onOpen={(r) => router.push(href(perId.get(r.id)!))}
            onToggleSeguida={potEditar ? (r) => canviaSeguida(perId.get(r.id)!) : undefined}
            onPreview={(r) => {
              const ini = perId.get(r.id);
              if (ini) setPrevia({ numTram: ini.numTram, titol: ini.titol, tipologia: ini.tipologia });
            }}
          />
          <IniciativaPrevia
            ini={previa}
            apiBase={apiBase}
            hrefFitxa={previa ? `${basePath}/iniciatives/${tramASlug(previa.numTram)}${query ? `?tornar=${encodeURIComponent(query)}` : ""}` : null}
            onClose={() => setPrevia(null)}
          />
          {pagines > 1 && (
            <nav className="flex items-center justify-between gap-8" aria-label="Paginació">
              <ActionButton variant="secondary" size="sm" disabled={pagina <= 1} onClick={() => setParam({ pagina: String(pagina - 1) })}>
                <ChevronLeft size={14} aria-hidden /> Anterior
              </ActionButton>
              <span className="text-[12px] text-text-secondary tabular-nums">Pàgina {pagina} de {pagines.toLocaleString("ca-ES")}</span>
              <ActionButton variant="secondary" size="sm" disabled={pagina >= pagines} onClick={() => setParam({ pagina: String(pagina + 1) })}>
                Següent <ChevronRight size={14} aria-hidden />
              </ActionButton>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

export function EstatBadge({ estat }: { estat: EstatIniciativaKey }) {
  const e = ESTATS_INICIATIVA[estat] ?? ESTATS_INICIATIVA.SENSE_DETALL;
  return <StatusBadge tone={e.tone} dot={estat === "TRAMITACIO"}>{e.label}</StatusBadge>;
}
