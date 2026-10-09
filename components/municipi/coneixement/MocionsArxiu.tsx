"use client";

/**
 * Arxiu de mocions: cerca, filtres amb facetes de l'API (presentant, grup,
 * tema, tipus, resultat, origen i dates) i llista de targetes amb el
 * resultat i una mini barra de votació per grups.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, Filter, Gavel, Plus, Sparkles, Upload, X } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState, SearchInput, ToolButton, controlCls } from "@/components/municipi/tauler/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { dataCurta } from "@/components/municipi/preparacio/ui";
import {
  ORIGENS_MOCIO,
  ORIGEN_MOCIO_LABEL,
  RESULTATS_MOCIO,
  RESULTAT_MOCIO_LABEL,
  TIPUS_MOCIO,
  TIPUS_MOCIO_LABEL,
  type GrupMunicipi,
  type MocioArxiu,
} from "@/lib/municipi-coneixement-api";
import { useMocionsArxiu, type FiltresMocions } from "./useConeixement";
import { BarraVotacio, ComplimentXip, ErrorCarrega, Etiquetes, OrigenXip, ResultatXip, nomGrup } from "./ui";
import { useParamsUrl } from "./useParamsUrl";

const CLAUS: Array<keyof FiltresMocions> = ["q", "grupId", "presentant", "tema", "tipus", "resultat", "origen", "desde", "fins"];

export function MocionsArxiu() {
  const { basePath, can } = useMunicipi();
  const potEditar = can("coneixement", "EDIT");
  const { params, set } = useParamsUrl();
  const filtres = useMemo(() => {
    const f: FiltresMocions = {};
    for (const k of CLAUS) {
      const v = params.get(k);
      if (v) f[k] = v;
    }
    return f;
  }, [params]);

  // Cerca amb retard per no llançar una consulta a cada tecla
  const [q, setQ] = useState(filtres.q ?? "");
  useEffect(() => setQ(filtres.q ?? ""), [filtres.q]);
  useEffect(() => {
    if ((filtres.q ?? "") === q) return;
    const t = window.setTimeout(() => set({ q: q.trim() || null }), 300);
    return () => window.clearTimeout(t);
  }, [q, filtres.q, set]);

  const consulta = useMocionsArxiu(filtres);
  const dades = consulta.data;
  const nFiltres = CLAUS.filter((k) => k !== "q" && filtres[k]).length;
  const [veureFiltres, setVeureFiltres] = useState(nFiltres > 0);
  const senseFiltres = nFiltres === 0 && !filtres.q;

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-center gap-8">
        <SearchInput
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cerca per títol, text, presentant…"
          aria-label="Cerca a l'arxiu de mocions"
          wrapperClassName="flex-1 min-w-[200px]"
          className="h-[36px]"
        />
        <ToolButton active={veureFiltres || nFiltres > 0} onClick={() => setVeureFiltres((v) => !v)} aria-expanded={veureFiltres} className="h-[36px]">
          <Filter size={13} aria-hidden /> Filtres{nFiltres ? ` (${nFiltres})` : ""}
        </ToolButton>
        {potEditar && (
          <Link
            href={`${basePath}/coneixement/mocions/nova`}
            className="inline-flex items-center justify-center gap-6 h-[36px] px-14 rounded-small bg-brand text-white text-[13px] font-semibold shadow-sm hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 w-full sm:w-auto"
          >
            <Plus size={14} aria-hidden /> Afegeix una moció
          </Link>
        )}
      </div>

      {veureFiltres && dades && (
        <Filtres
          filtres={filtres}
          facetes={dades.facetes}
          grups={dades.grups}
          onChange={(c) => set(c)}
          onNeteja={() => set(Object.fromEntries(CLAUS.filter((k) => k !== "q").map((k) => [k, null])))}
        />
      )}

      {consulta.isLoading ? (
        <ul className="space-y-8" aria-busy="true" aria-label="Carregant les mocions">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="rounded-card border border-border bg-surface shadow-card p-14 space-y-8">
              <div className="flex gap-6">
                <Skeleton className="w-[80px] h-[18px] rounded-pill" />
                <Skeleton className="w-[60px] h-[18px] rounded-pill" />
              </div>
              <Skeleton className="w-3/4 h-[18px]" />
              <Skeleton className="w-1/3 h-[14px]" />
            </li>
          ))}
        </ul>
      ) : consulta.isError ? (
        <ErrorCarrega text="No s'ha pogut carregar l'arxiu de mocions" error={consulta.error} onRetry={() => consulta.refetch()} />
      ) : !dades || dades.items.length === 0 ? (
        senseFiltres ? (
          <ArxiuBuit potEditar={potEditar} />
        ) : (
          <div className="rounded-card border border-border bg-surface shadow-card">
            <EmptyState
              compact
              icon={<Gavel size={18} />}
              title="Cap moció coincideix amb la cerca"
              text="Prova amb altres paraules o treu algun filtre."
              action={
                <ActionButton variant="secondary" size="sm" onClick={() => set(Object.fromEntries(CLAUS.map((k) => [k, null])))}>
                  <X size={12} aria-hidden /> Treu la cerca i els filtres
                </ActionButton>
              }
            />
          </div>
        )
      ) : (
        <>
          <p className="text-[12px] text-text-secondary" aria-live="polite">
            {dades.items.length.toLocaleString("ca-ES")} {dades.items.length === 1 ? "moció" : "mocions"}
            {consulta.isFetching && <span className="text-text-tertiary"> · actualitzant…</span>}
          </p>
          <ul className={`space-y-8 transition-opacity ${consulta.isFetching ? "opacity-70" : ""}`}>
            {dades.items.map((m) => (
              <li key={m.id}>
                <TargetaMocio m={m} grups={dades.grups} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Filtres({
  filtres,
  facetes,
  grups,
  onChange,
  onNeteja,
}: {
  filtres: FiltresMocions;
  facetes: NonNullable<ReturnType<typeof useMocionsArxiu>["data"]>["facetes"];
  grups: GrupMunicipi[];
  onChange: (c: Record<string, string | null>) => void;
  onNeteja: () => void;
}) {
  const sel = (k: keyof FiltresMocions) => ({
    value: filtres[k] ?? "",
    onChange: (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => onChange({ [k]: e.target.value || null }),
  });
  const cls = `${controlCls} h-[34px] text-[12px]`;
  return (
    <div className="rounded-card border border-border bg-surface shadow-card p-12 space-y-10">
      <div className="grid gap-8 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <label className="min-w-0">
          <span className="sr-only">Resultat</span>
          <select {...sel("resultat")} className={cls}>
            <option value="">Tots els resultats</option>
            {RESULTATS_MOCIO.map((r) => (
              <option key={r} value={r}>
                {RESULTAT_MOCIO_LABEL[r]}
                {facetes.perResultat[r] ? ` (${facetes.perResultat[r]})` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0">
          <span className="sr-only">Origen</span>
          <select {...sel("origen")} className={cls}>
            <option value="">Tots els orígens</option>
            {ORIGENS_MOCIO.map((o) => (
              <option key={o} value={o}>
                {ORIGEN_MOCIO_LABEL[o]}
                {facetes.perOrigen[o] ? ` (${facetes.perOrigen[o]})` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0">
          <span className="sr-only">Tipus</span>
          <select {...sel("tipus")} className={cls}>
            <option value="">Tots els tipus</option>
            {TIPUS_MOCIO.map((t) => (
              <option key={t} value={t}>
                {TIPUS_MOCIO_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0">
          <span className="sr-only">Tema</span>
          <select {...sel("tema")} className={cls}>
            <option value="">Tots els temes</option>
            {facetes.temes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            {filtres.tema && !facetes.temes.includes(filtres.tema) && <option value={filtres.tema}>{filtres.tema}</option>}
          </select>
        </label>
        {grups.length > 0 && (
          <label className="min-w-0">
            <span className="sr-only">Grup del municipi</span>
            <select {...sel("grupId")} className={cls}>
              <option value="">Tots els grups del municipi</option>
              {grups.map((g) => (
                <option key={g.id} value={g.id}>
                  {nomGrup(g)}
                  {g.propi ? " (nostre)" : ""}
                  {!g.actiu ? " (antic)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="min-w-0">
          <span className="sr-only">Presentant</span>
          <select {...sel("presentant")} className={cls}>
            <option value="">Tots els presentants</option>
            {facetes.presentants.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 flex items-center gap-6">
          <span className="text-[12px] text-text-secondary whitespace-nowrap">Des de</span>
          <input type="date" {...sel("desde")} className={cls} />
        </label>
        <label className="min-w-0 flex items-center gap-6">
          <span className="text-[12px] text-text-secondary whitespace-nowrap">Fins a</span>
          <input type="date" {...sel("fins")} className={cls} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-6">
        {facetes.anys.length > 0 && (
          <>
            <span className="text-[11px] text-text-tertiary">Any:</span>
            {facetes.anys.map((a) => {
              const on = filtres.desde === `${a}-01-01` && filtres.fins === `${a}-12-31`;
              return (
                <button
                  key={a}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange(on ? { desde: null, fins: null } : { desde: `${a}-01-01`, fins: `${a}-12-31` })}
                  className={`min-h-[28px] px-10 rounded-pill border text-[12px] tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                    on ? "bg-brand-light border-brand/30 text-brand font-semibold" : "bg-surface border-border text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {a}
                </button>
              );
            })}
          </>
        )}
        <span className="flex-1" />
        <ActionButton variant="ghost" size="sm" onClick={onNeteja}>
          <X size={12} aria-hidden /> Neteja els filtres
        </ActionButton>
      </div>
    </div>
  );
}

function TargetaMocio({ m, grups }: { m: MocioArxiu; grups: GrupMunicipi[] }) {
  const { basePath } = useMunicipi();
  const grup = m.grupId ? grups.find((g) => g.id === m.grupId) : undefined;
  const data = m.dataPle ?? m.dataPresentacio;
  return (
    <Link
      href={`${basePath}/coneixement/mocions/${encodeURIComponent(m.id)}`}
      className="group block rounded-card border border-border bg-surface shadow-card px-14 py-12 transition-shadow hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
    >
      <div className="flex flex-col md:flex-row md:items-start gap-10">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-5">
            <ResultatXip resultat={m.resultat} />
            <OrigenXip origen={m.origen} municipi={m.municipiOrigen} />
            {m.tipus !== "ORDINARIA" && (
              <span className="text-[10px] font-semibold text-text-secondary px-6 py-[1px] rounded-pill border border-border bg-background">{TIPUS_MOCIO_LABEL[m.tipus]}</span>
            )}
            <ComplimentXip compliment={m.compliment} />
          </div>
          <h3 className="mt-6 text-[15px] font-semibold text-text-primary leading-snug group-hover:text-brand break-words">{m.titol}</h3>
          <p className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-2 text-[12px] text-text-secondary">
            <span className="inline-flex items-center gap-5 font-medium text-text-primary">
              <span className="w-[9px] h-[9px] rounded-[2px] border border-black/5" style={{ backgroundColor: grup?.color ?? "#94a3b8" }} aria-hidden />
              {m.presentant}
              {m.adherits.length > 0 && <span className="font-normal text-text-secondary">+ {m.adherits.join(", ")}</span>}
            </span>
            {data && (
              <span className="inline-flex items-center gap-4">
                <CalendarDays size={12} className="text-text-tertiary" aria-hidden />
                {m.dataPle ? "Ple del" : "Presentada el"} {dataCurta(data)}
              </span>
            )}
            {m.tema && <span>· {m.tema}</span>}
            {m.acords.length > 0 && (
              <span className="text-text-tertiary">
                · {m.acords.length} {m.acords.length === 1 ? "acord" : "acords"}
              </span>
            )}
          </p>
          {m.resum && <p className="mt-6 text-[12px] text-text-secondary leading-relaxed line-clamp-2">{m.resum}</p>}
          {m.etiquetes.length > 0 && (
            <div className="mt-6">
              <Etiquetes items={m.etiquetes} max={5} />
            </div>
          )}
        </div>
        {m.votacio.length > 0 && (
          <div className="md:w-[220px] md:shrink-0 md:pt-2">
            <BarraVotacio votacio={m.votacio} grups={grups} className="w-full" />
          </div>
        )}
      </div>
    </Link>
  );
}

function ArxiuBuit({ potEditar }: { potEditar: boolean }) {
  const { basePath } = useMunicipi();
  const usos = [
    { icon: Upload, titol: "Puja les mocions", text: "Les nostres, les dels altres grups, plantilles del partit o mocions d'altres municipis. En PDF, Word o text enganxat." },
    { icon: Sparkles, titol: "La IA omple la fitxa", text: "Extreu el títol, el presentant, els acords i el resultat. Tu només revises i completes la votació." },
    { icon: Gavel, titol: "Reaprofita-les", text: "El preparador de mocions les fa servir com a context i com a punt de partida per redactar-ne de noves." },
  ];
  return (
    <div className="rounded-card border border-border bg-surface shadow-card">
      <EmptyState
        icon={<Gavel size={20} />}
        title="L'arxiu de mocions és buit"
        text="Guarda-hi les mocions que es presenten al ple i les que t'interessen d'altres llocs: et servirà per saber què s'ha votat, com ha votat cada grup i per redactar-ne de millors."
        action={
          potEditar ? (
            <Link
              href={`${basePath}/coneixement/mocions/nova`}
              className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-semibold shadow-sm hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <Plus size={14} aria-hidden /> Afegeix la primera moció
            </Link>
          ) : (
            <p className="text-[12px] text-text-tertiary">El teu rol només permet consultar la Base de Coneixement.</p>
          )
        }
      />
      <ol className="grid gap-12 sm:grid-cols-3 border-t border-border p-16">
        {usos.map(({ icon: Icon, titol, text }, i) => (
          <li key={titol} className="flex gap-10">
            <span className="w-[28px] h-[28px] shrink-0 rounded-full bg-brand-light text-brand text-[12px] font-bold flex items-center justify-center" aria-hidden>
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-text-primary flex items-center gap-6">
                <Icon size={13} className="text-text-tertiary" aria-hidden /> {titol}
              </p>
              <p className="text-[12px] text-text-secondary leading-relaxed mt-2">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
