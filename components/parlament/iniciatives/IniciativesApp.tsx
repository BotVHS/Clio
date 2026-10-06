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
import { ChevronLeft, ChevronRight, FileText, RefreshCw, Star, StarOff, UserRound } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { legislaturaRomana } from "@/lib/parlament-composicio";
import { CATEGORIA_LABELS, ESTATS_INICIATIVA, type CategoriaIniciativa, type EstatIniciativaKey } from "@/lib/parlament-iniciatives-core";
import { tramASlug } from "@/lib/parlament-siap-core";
import type { IniciativaFilaDTO, RadarDTO } from "@/lib/parlament-iniciatives-server";
import { useParlament } from "../ParlamentContext";
import { formatDia } from "../tauler/ui";
import {
  ActionButton, CardList, CardListItem, DataTable, EmptyState, ErrorState, FilterBar, FilterChip, FilterSelect, GrupChip, IconButton,
  PageHeader, ResultCount, SearchInput, SkeletonRows, StatGrid, StatTile, StatusBadge, THead, Td, Th, Tr,
} from "../ui";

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
        <FilterChip active={sp.get("propies") === "1"} onClick={() => setParam({ propies: sp.get("propies") === "1" ? null : "1" })}>
          <UserRound size={13} aria-hidden /> Pròpies
        </FilterChip>
        <FilterChip active={sp.get("seguides") === "1"} onClick={() => setParam({ seguides: sp.get("seguides") === "1" ? null : "1" })}>
          <Star size={13} aria-hidden /> Seguides
        </FilterChip>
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
        <EmptyState icon={<FileText size={18} />} title="L'espai no té legislatura" text="Configura la legislatura de l'espai (Configuració) per poder sincronitzar les iniciatives." />
      ) : d.resum.total === 0 ? (
        <EmptyState
          icon={<FileText size={18} />}
          title="Encara no s'ha sincronitzat cap iniciativa"
          text="Les iniciatives es porten de parlament.cat cada dia (i les novetats, cada hora). També es pot llançar ara des de Sincronització."
          action={can("sincronitzacio") ? <Link href={`${basePath}/sincronitzacio`} className="text-[13px] font-semibold text-brand hover:underline">Anar a Sincronització</Link> : undefined}
        />
      ) : d.files.length === 0 ? (
        <EmptyState compact icon={<FileText size={18} />} title="Cap iniciativa amb aquests filtres" action={<ActionButton variant="secondary" size="sm" onClick={() => { setText(""); router.replace("?", { scroll: false }); }}>Treure filtres</ActionButton>} />
      ) : (
        <>
          <div className="hidden md:block" aria-busy={radar.isFetching || undefined}>
            <DataTable label="Iniciatives">
              <THead>
                <tr>
                  <Th className="w-[118px]">Tram</Th>
                  <Th>Iniciativa</Th>
                  <Th className="w-[180px]">Proponents</Th>
                  <Th className="w-[96px]">Obertura</Th>
                  <Th className="w-[130px]">Estat</Th>
                  {potEditar && <Th className="w-[44px]"><span className="sr-only">Seguir</span></Th>}
                </tr>
              </THead>
              <tbody>
                {d.files.map((ini) => (
                  <Tr key={ini.id} onActivate={() => router.push(href(ini))} label={`${ini.numTram}: ${ini.titol}`}>
                    <Td className="tabular-nums whitespace-nowrap">
                      <Link href={href(ini)} onClick={(e) => e.stopPropagation()} className="font-semibold text-brand hover:underline">{ini.numTram}</Link>
                      <span className="block text-[11px] text-text-tertiary truncate max-w-[110px]" title={ini.tipologiaNom}>{ini.tipologiaNom}</span>
                    </Td>
                    <Td>
                      <span className="line-clamp-2 text-text-primary">{ini.titol}</span>
                      <span className="flex flex-wrap items-center gap-4 mt-3">
                        {ini.propia && <StatusBadge size="xs" tone="brand">Pròpia</StatusBadge>}
                        {ini.seguida && <StatusBadge size="xs" tone="warning" icon={<Star size={9} aria-hidden />}>Seguida</StatusBadge>}
                        {ini.organ && <span className="text-[11px] text-text-tertiary">{ini.organ}</span>}
                      </span>
                    </Td>
                    <Td>
                      <Proponents ini={ini} grups={grupPerCodi} />
                    </Td>
                    <Td className="whitespace-nowrap text-text-secondary tabular-nums">{ini.dataObertura ? formatDia(ini.dataObertura, { day: "2-digit", month: "2-digit", year: "numeric" }) : "—"}</Td>
                    <Td><EstatBadge estat={ini.estat} /></Td>
                    {potEditar && (
                      <Td align="center">
                        <IconButton label={ini.seguida ? "Deixar de seguir" : "Seguir"} onClick={(e) => { e.stopPropagation(); canviaSeguida(ini); }}>
                          {ini.seguida ? <Star size={15} className="fill-amber-400 text-amber-500" /> : <StarOff size={15} />}
                        </IconButton>
                      </Td>
                    )}
                  </Tr>
                ))}
              </tbody>
            </DataTable>
          </div>
          <div className="md:hidden">
            <CardList label="Iniciatives">
              {d.files.map((ini) => (
                <CardListItem key={ini.id} onActivate={() => router.push(href(ini))} label={`${ini.numTram}: ${ini.titol}`}>
                  <span className="flex items-center gap-6 text-[12px]">
                    <span className="font-semibold text-brand tabular-nums">{ini.numTram}</span>
                    <span className="text-text-tertiary truncate">{ini.tipologiaNom}</span>
                    <span className="ml-auto"><EstatBadge estat={ini.estat} /></span>
                  </span>
                  <span className="block text-[13px] text-text-primary mt-4 line-clamp-3">{ini.titol}</span>
                  <span className="flex flex-wrap items-center gap-4 mt-6">
                    {ini.propia && <StatusBadge size="xs" tone="brand">Pròpia</StatusBadge>}
                    {ini.seguida && <StatusBadge size="xs" tone="warning">Seguida</StatusBadge>}
                    <Proponents ini={ini} grups={grupPerCodi} />
                  </span>
                </CardListItem>
              ))}
            </CardList>
          </div>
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

function Proponents({ ini, grups }: { ini: IniciativaFilaDTO; grups: Map<string, { nom: string; sigles: string | null; color: string | null; propi: boolean }> }) {
  if (ini.proponentsGrups.length) {
    return (
      <span className="flex flex-wrap gap-4">
        {ini.proponentsGrups.slice(0, 4).map((c) => {
          const g = grups.get(c);
          return <GrupChip key={c} size="xs" label={g?.sigles ?? g?.nom ?? c} color={g?.color ?? "#94a3b8"} propi={g?.propi} title={g?.nom} />;
        })}
      </span>
    );
  }
  return <span className="text-[12px] text-text-secondary line-clamp-2" title={ini.proponents ?? undefined}>{ini.proponents ?? "—"}</span>;
}
