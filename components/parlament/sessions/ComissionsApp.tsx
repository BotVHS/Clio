"use client";

/**
 * Comissions: totes les comissions de la legislatura (i Mesa, Junta de
 * Portaveus i Diputació Permanent) agrupades per tipus, amb els diputats del
 * grup que en són membres (i el càrrec), la presidència, la propera sessió i
 * el nombre de sessions celebrades. Filtre «només on som» i cerca.
 */

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarClock, ChevronRight, Star, UsersRound } from "lucide-react";
import { ORGAN_CARREC_LABELS, ORGAN_TIPUS_LABELS, type OrganTipus } from "@/lib/parlament-sessions-labels";
import { useParlament } from "../ParlamentContext";
import { EmptyState, ErrorState, FilterBar, FilterChip, PageHeader, ResultCount, SearchInput, SkeletonRows, StatGrid, StatTile } from "../ui";
import { HiSomMarker, organ as organToken } from "../ui/viz";
import { organVizKey, useComissions, type ComissionsDTO } from "./dades";

const ORDRE_TIPUS: OrganTipus[] = [
  "COMISSIO_LEGISLATIVA", "COMISSIO_REGLAMENT", "CONTROL", "SEGUIMENT", "ESTUDI", "INVESTIGACIO", "MESA", "JUNTA_PORTAVEUS", "DIPUTACIO_PERMANENT",
];

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function ComissionsApp() {
  const { apiBase, basePath } = useParlament();
  const router = useRouter();
  const sp = useSearchParams();
  const nostres = sp.get("nostres") === "1";
  const [text, setText] = useState("");
  const q = useComissions(apiBase);

  const setNostres = (v: boolean) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set("nostres", "1");
    else p.delete("nostres");
    router.replace(`${basePath}/comissions${p.toString() ? `?${p}` : ""}`, { scroll: false });
  };

  const d = q.data;
  const filtrats = useMemo(() => {
    const t = norm(text.trim());
    return (d?.organs ?? []).filter((o) => (!nostres || o.nostres.length > 0) && (!t || norm(`${o.nom} ${o.sigla ?? ""}`).includes(t)));
  }, [d, nostres, text]);
  const perTipus = useMemo(() => ORDRE_TIPUS.map((t) => ({ tipus: t, organs: filtrats.filter((o) => o.tipus === t) })).filter((g) => g.organs.length), [filtrats]);

  const comissions = (d?.organs ?? []).filter((o) => !["MESA", "JUNTA_PORTAVEUS", "DIPUTACIO_PERMANENT"].includes(o.tipus) && !o.finalitzada);
  const onSom = comissions.filter((o) => o.nostres.length > 0);
  const presidim = comissions.filter((o) => o.nostres.some((m) => m.carrec === "PRESIDENT"));
  const properes = comissions.filter((o) => o.propera);

  return (
    <div className="max-w-[1200px] space-y-16">
      <PageHeader
        title="Comissions"
        icon={<UsersRound size={20} />}
        subtitle="Comissions i òrgans de la cambra amb la composició, els nostres membres i les sessions. Es sincronitzen cada dia amb parlament.cat."
      />
      {q.isError ? (
        <ErrorState title="No s'han pogut carregar les comissions" message={(q.error as Error)?.message} onRetry={() => q.refetch()} />
      ) : q.isLoading || !d ? (
        <SkeletonRows rows={8} avatar={false} />
      ) : d.organs.length === 0 ? (
        <EmptyState
          icon={<UsersRound size={18} />}
          title="Encara no hi ha comissions"
          text="Executa la sincronització «Òrgans i composició» (Sincronització) per importar les comissions i la seva composició des de parlament.cat."
        />
      ) : (
        <>
          <StatGrid>
            <StatTile label="Comissions actives" value={comissions.length} icon={<UsersRound size={14} />} />
            <StatTile label="On som" value={d.teNostres ? onSom.length : "—"} detail={d.teNostres ? `${presidim.length} presidides pel grup` : "Marca el grup propi a Composició"} icon={<Star size={14} />} accent={d.grupPropi?.color} />
            <StatTile label="Amb sessió convocada" value={properes.length} icon={<CalendarClock size={14} />} />
            <StatTile label="Composició" value={d.teComposicio ? "Sí" : "—"} detail={d.teComposicio ? "Mesa i membres per grup" : "Pendent de sincronitzar"} />
          </StatGrid>
          <FilterBar right={<ResultCount shown={filtrats.length} total={d.organs.length} noun="òrgans" />}>
            <SearchInput value={text} onChange={(e) => setText(e.target.value)} placeholder="Cerca una comissió…" aria-label="Cerca una comissió" wrapperClassName="w-full sm:w-[260px]" />
            <FilterChip active={nostres} onClick={() => setNostres(!nostres)}>
              <Star size={12} aria-hidden className={nostres ? "fill-current" : ""} /> Només on som
            </FilterChip>
          </FilterBar>
          {perTipus.length === 0 ? (
            <EmptyState compact title="Cap òrgan amb aquests filtres" />
          ) : (
            perTipus.map((g) => (
              <section key={g.tipus} aria-labelledby={`tipus-${g.tipus}`} className="space-y-8">
                <h2 id={`tipus-${g.tipus}`} className="text-[11px] font-bold uppercase tracking-[1.2px] text-text-secondary">
                  {ORGAN_TIPUS_LABELS[g.tipus]} <span className="text-text-tertiary tabular-nums">· {g.organs.length}</span>
                </h2>
                <ul className="grid gap-8 md:grid-cols-2">
                  {g.organs.map((o) => (
                    <OrganTargeta key={o.id} o={o} href={`${basePath}/comissions/${o.codi}`} grupPropi={d.grupPropi} />
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}

function OrganTargeta({ o, href, grupPropi }: { o: ComissionsDTO["organs"][number]; href: string; grupPropi: ComissionsDTO["grupPropi"] }) {
  const tok = organToken(organVizKey(o.tipus, o.nom));
  return (
    <li>
      <Link
        href={href}
        className={`group relative flex items-start gap-12 rounded-card border bg-surface px-14 py-12 min-h-[88px] shadow-card hover:shadow-card-hover hover:border-slate-300 transition-[box-shadow,border-color] motion-reduce:transition-none ${
          o.nostres.length ? "border-amber-200" : "border-border"
        } ${o.finalitzada ? "opacity-70" : ""}`}
      >
        <span className="w-[44px] h-[44px] rounded-small flex items-center justify-center text-white text-[10.5px] font-bold shrink-0" style={{ background: tok.color }} aria-hidden>
          {(o.sigla ?? tok.curt).slice(0, 6)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold text-text-primary leading-snug line-clamp-2">{o.nom}</span>
          <span className="block text-[11.5px] text-text-secondary mt-3 tabular-nums">
            {o.nMembres ? `${o.nMembres} membres` : "Composició pendent"}
            {o.presidencia ? ` · Presideix ${o.presidencia.nom}${o.presidencia.grup ? ` (${o.presidencia.grup.sigles})` : ""}` : ""}
            {o.finalitzada ? " · Finalitzada" : ""}
          </span>
          {o.nostres.length > 0 && (
            <span className="flex flex-wrap items-center gap-4 mt-6">
              <HiSomMarker grup={grupPropi} size="xs" label={`Hi som · ${o.nostres.length}`} />
              {o.nostres.slice(0, 3).map((m) => (
                <span key={m.codi} className="text-[11px] text-text-primary">
                  {m.nom}
                  {m.carrec !== "MEMBRE" && <span className="text-amber-800 font-semibold"> ({ORGAN_CARREC_LABELS[m.carrec].toLowerCase()})</span>}
                </span>
              ))}
            </span>
          )}
          {o.propera && (
            <span className="inline-flex items-center gap-4 mt-6 text-[11.5px] font-semibold text-brand">
              <CalendarClock size={12} aria-hidden />
              {new Date(o.propera.data).toLocaleDateString("ca-ES", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Madrid" })}
              {o.propera.hora ? ` · ${o.propera.hora}` : ""}
            </span>
          )}
        </span>
        <ChevronRight size={15} className="text-text-tertiary shrink-0 mt-2 group-hover:text-text-secondary" aria-hidden />
      </Link>
    </li>
  );
}
