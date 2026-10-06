"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ExternalLink, ShieldCheck, Sparkles, Star, Check, X, RotateCcw } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import {
  ActionButton, AlertCard, EmptyState, FilterBar, FilterChip, FilterSelect, SearchInput, SectionLabel, SegmentedControl, Skeleton, SkeletonRows, SEVERITATS,
  type Severitat,
} from "./ui";
import { useAlerta, useAlertes, useActualitzaAlerta, useRedactaAlerta, type Alerta } from "@/lib/institucions-hooks";
import { LABEL_REGLA, data, euro } from "./format";

const ESTATS = [
  { id: "", label: "Pendents" },
  { id: "DESTACADA", label: "Destacades" },
  { id: "REVISADA", label: "Revisades" },
  { id: "DESCARTADA", label: "Descartades" },
];

function DetallAlerta({ alerta, potEditar }: { alerta: Alerta; potEditar: boolean }) {
  const { data: d, isLoading } = useAlerta(alerta.id);
  const redacta = useRedactaAlerta();
  const toast = useToast();
  if (isLoading || !d)
    return (
      <div className="space-y-8" aria-busy="true" aria-label="Carregant el detall">
        <Skeleton className="h-[12px] w-[50%]" />
        <Skeleton className="h-[48px]" />
      </div>
    );
  const r = d.registres;
  const slug = d.diputacio.slug;
  return (
    <div className="space-y-14">
      {d.redaccioIa ? (
        <div className="rounded-small bg-violet-50/40 border border-violet-200 px-12 py-10">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-violet-700 flex items-center gap-4"><Sparkles size={11} aria-hidden /> Anàlisi amb IA</p>
          <p className="text-[12.5px] text-text-primary mt-6 leading-relaxed whitespace-pre-line">{d.redaccioIa}</p>
          <p className="text-[11px] text-text-tertiary mt-6">Text generat automàticament: verifica-ho amb els registres de sota.</p>
        </div>
      ) : null}
      {potEditar && (
        <ActionButton
          size="sm"
          variant="secondary"
          loading={redacta.isPending}
          onClick={() => redacta.mutate(alerta.id, { onError: (e) => toast.error(e instanceof Error ? e.message : "Error") })}
        >
          {!redacta.isPending && <Sparkles size={12} className="text-violet-600" aria-hidden />} {d.redaccioIa ? "Torna a redactar amb IA" : "Explica-ho amb IA"}
        </ActionButton>
      )}
      {r.licitacions.length > 0 && (
        <div>
          <SectionLabel className="mb-6">Contractes implicats ({r.licitacions.length})</SectionLabel>
          <div className="rounded-small border border-border divide-y divide-border">
            {r.licitacions.map((l) => (
              <div key={l.id} className="flex flex-wrap items-start gap-x-10 gap-y-2 px-10 py-8 text-[12px]">
                <Link href={`/institucions/diputacions/${slug}/licitacions?id=${l.id}`} className="flex-1 min-w-[180px] text-text-primary hover:text-brand">{l.objecte}</Link>
                <span className="text-text-tertiary whitespace-nowrap tabular-nums">{data(l.dataAdjudicacio)}</span>
                <span className="font-semibold tabular-nums whitespace-nowrap">{euro(l.importAdjudicacio)}</span>
                {l.url && <a href={l.url} target="_blank" rel="noopener noreferrer" aria-label="Obre el contracte a la font" className="text-text-tertiary hover:text-text-primary"><ExternalLink size={12} aria-hidden /></a>}
              </div>
            ))}
          </div>
        </div>
      )}
      {r.subvencions.length > 0 && (
        <div>
          <SectionLabel className="mb-6">Subvencions implicades ({r.subvencions.length})</SectionLabel>
          {r.subvencions.map((s) => (
            <div key={s.id} className="flex items-start gap-8 text-[12px]">
              <Link href={`/institucions/diputacions/${slug}/subvencions?id=${s.id}`} className="flex-1 hover:underline">{s.beneficiari ?? "—"} · {s.convocatoria}</Link>
              <span className="text-text-tertiary whitespace-nowrap">{data(s.dataConcessio)}</span>
              <span className="font-semibold tabular-nums">{euro(s.import)}</span>
            </div>
          ))}
        </div>
      )}
      {r.convenis.length > 0 && (
        <div>
          <SectionLabel className="mb-6">Convenis</SectionLabel>
          {r.convenis.map((c) => (
            <div key={c.id} className="flex items-start gap-8 text-[12px]">
              <Link href={`/institucions/diputacions/${slug}/convenis?id=${c.id}`} className="flex-1 hover:underline">{c.titol}</Link>
              <span className="font-semibold tabular-nums">{euro(c.aportacio)}</span>
            </div>
          ))}
        </div>
      )}
      {r.retribucions.length > 0 && (
        <div className="text-[12px] space-y-2">
          {r.retribucions.map((x) => (
            <p key={x.id}>{x.any}: {x.nom} ({x.carrec ?? "—"}) — <b>{euro(x.importAnualBrut)}</b></p>
          ))}
        </div>
      )}
      {r.actes.length > 0 && (
        <div className="text-[12px]">
          {r.actes.map((a) => (
            <Link key={a.id} href={`/institucions/diputacions/${slug}/actes/${a.id}`} className="hover:underline block">{a.titol ?? a.organ} · {data(a.data)}</Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function AlertaItem({ alerta, potEditar, obert, onToggle, mostraInstitucio }: { alerta: Alerta; potEditar: boolean; obert: boolean; onToggle: () => void; mostraInstitucio: boolean }) {
  const actualitza = useActualitzaAlerta();
  const canvia = (estat: string) => actualitza.mutate({ id: alerta.id, estat });
  const btn = "inline-flex items-center gap-4 h-[28px] px-8 rounded-small text-[11.5px] font-semibold text-text-secondary hover:text-text-primary hover:bg-background transition-colors disabled:opacity-50";
  return (
    <AlertCard
      expanded={obert}
      onToggle={onToggle}
      alerta={{
        id: alerta.id,
        titol: alerta.titol,
        descripcio: alerta.descripcio,
        severitat: alerta.severitat,
        categoria: LABEL_REGLA[alerta.regla] ?? alerta.regla,
        estat: alerta.estat,
        ia: !!alerta.redaccioIa,
        data: alerta.data ?? alerta.createdAt,
        import: alerta.import ? euro(alerta.import, true) : null,
        institucio: mostraInstitucio ? { nom: alerta.diputacio.nom, color: alerta.diputacio.colorPrimari } : null,
      }}
      actions={
        potEditar ? (
          <>
            {alerta.estat !== "DESTACADA" && <button type="button" className={btn} disabled={actualitza.isPending} onClick={() => canvia("DESTACADA")}><Star size={12} aria-hidden /> Destaca</button>}
            {alerta.estat !== "REVISADA" && <button type="button" className={btn} disabled={actualitza.isPending} onClick={() => canvia("REVISADA")}><Check size={12} aria-hidden /> Revisada</button>}
            {alerta.estat !== "DESCARTADA" && <button type="button" className={btn} disabled={actualitza.isPending} onClick={() => canvia("DESCARTADA")}><X size={12} aria-hidden /> Descarta</button>}
            {alerta.estat !== "NOVA" && <button type="button" className={btn} disabled={actualitza.isPending} onClick={() => canvia("NOVA")}><RotateCcw size={12} aria-hidden /> Torna a pendent</button>}
          </>
        ) : undefined
      }
    >
      <DetallAlerta alerta={alerta} potEditar={potEditar} />
    </AlertCard>
  );
}

/** Feed d'alertes amb filtres (per a totes les institucions o només una). */
export function AlertesFeed({ institucio, potEditar, idInicial }: { institucio?: string; potEditar: boolean; idInicial?: string | null }) {
  const [severitat, setSeveritat] = useState("");
  const [regla, setRegla] = useState("");
  const [estat, setEstat] = useState("");
  const [q, setQ] = useState("");
  const [qDeb, setQDeb] = useState("");
  const [ordre, setOrdre] = useState("data");
  const [obert, setObert] = useState<string | null>(idInicial ?? null);
  useEffect(() => {
    const t = setTimeout(() => setQDeb(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const qs = useMemo(() => {
    const p = new URLSearchParams();
    if (institucio) p.set("institucio", institucio);
    if (severitat) p.set("severitat", severitat);
    if (regla) p.set("regla", regla);
    if (estat) p.set("estat", estat);
    if (qDeb) p.set("q", qDeb);
    p.set("ordre", ordre);
    return p.toString();
  }, [institucio, severitat, regla, estat, qDeb, ordre]);
  const { data: d, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useAlertes(qs);
  const items = d?.pages.flatMap((p) => p.items) ?? [];
  const facetes = d?.pages[0]?.facetes;
  const total = d?.pages[0]?.total ?? 0;

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-center gap-8">
        <SegmentedControl className="max-w-full overflow-x-auto hide-scrollbar" label="Estat de les alertes" value={estat} onChange={setEstat} options={ESTATS.map((e) => ({ value: e.id, label: e.label }))} />
        <span className="hidden sm:block h-[20px] w-px bg-border" aria-hidden />
        <div className="flex flex-wrap items-center gap-6" role="group" aria-label="Severitat">
          {(["ALTA", "MITJANA", "BAIXA"] as Severitat[]).map((sv) => {
            const S = SEVERITATS[sv];
            return (
              <FilterChip key={sv} active={severitat === sv} onClick={() => setSeveritat(severitat === sv ? "" : sv)}>
                <span className={`w-[7px] h-[7px] rounded-full ${S.bar}`} aria-hidden />
                {S.label}
                {facetes?.severitat?.[sv] !== undefined && <span className="tabular-nums text-text-tertiary">{facetes.severitat[sv]}</span>}
              </FilterChip>
            );
          })}
        </div>
      </div>
      <FilterBar>
        <SearchInput wrapperClassName="flex-1 min-w-[220px]" placeholder="Cerca a les alertes (empresa, títol…)" aria-label="Cerca a les alertes" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect label="Regla" value={regla} onChange={setRegla} active={!!regla}>
          <option value="">Totes les regles</option>
          {Object.entries(LABEL_REGLA).map(([k, v]) => (
            <option key={k} value={k}>{v}{facetes?.regla?.[k] !== undefined ? ` (${facetes.regla[k]})` : ""}</option>
          ))}
        </FilterSelect>
        <FilterSelect label="Ordena" value={ordre} onChange={setOrdre}>
          <option value="data">Més recents</option>
          <option value="import">Més import</option>
          <option value="creacio">Detectades darrer</option>
        </FilterSelect>
      </FilterBar>
      <p className="text-[12px] text-text-secondary" aria-live="polite">
        <span className="font-semibold text-text-primary tabular-nums">{total.toLocaleString("ca-ES")}</span> alertes · indicis automàtics per revisar, no conclusions.
      </p>
      {isLoading ? (
        <SkeletonRows rows={4} avatar={false} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck size={18} />}
          title="Cap alerta amb aquests filtres"
          text="Les alertes es generen en sincronitzar (Configuració → «Sincronitza ara» o «Recalcula alertes»)."
          action={
            (severitat || regla || estat || q) ? (
              <ActionButton size="sm" variant="secondary" onClick={() => { setSeveritat(""); setRegla(""); setEstat(""); setQ(""); }}>Neteja els filtres</ActionButton>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-10">
          {items.map((a) => (
            <AlertaItem key={a.id} alerta={a} potEditar={potEditar} obert={obert === a.id} onToggle={() => setObert(obert === a.id ? null : a.id)} mostraInstitucio={!institucio} />
          ))}
          {hasNextPage && (
            <ActionButton variant="secondary" className="w-full" loading={isFetchingNextPage} onClick={() => fetchNextPage()}>
              {!isFetchingNextPage && <ChevronDown size={13} aria-hidden />} Carrega&apos;n més
            </ActionButton>
          )}
        </div>
      )}
    </div>
  );
}
