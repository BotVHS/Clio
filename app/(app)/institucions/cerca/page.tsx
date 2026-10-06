"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, ExternalLink, Bookmark, Trash2, X, SlidersHorizontal, Sparkles, Database } from "lucide-react";
import { ActionButton, EmptyState, ErrorState, FilterSelect, IconButton, InstitucioLogo, SkeletonRows, controlCls, tipusResultat } from "@/components/institucions/ui";
import { useToast } from "@/components/ui/Toast";
import { PaginaInstitucions } from "@/components/institucions/PaginaInstitucions";
import { useCercaInstitucions, useCerquesGuardades, useDesaCerca, useEsborraCerca, useInstitucions } from "@/lib/institucions-hooks";
import { LABEL_TIPUS_DOC, LABEL_TIPUS_INSTITUCIO, data, euro } from "@/components/institucions/format";

const PER_PAGINA = 30;
const FILTRES_TEXT = ["entitat", "persona", "procediment", "categoria"] as const;

/** Text amb <mark> de Meilisearch → React (sense HTML arbitrari). */
function Ressaltat({ text }: { text: string }) {
  const parts = text.split(/(<mark>[\s\S]*?<\/mark>)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("<mark>") ? (
          <mark key={i} className="bg-amber-100 text-text-primary rounded-[2px] px-[1px]">{p.slice(6, -7)}</mark>
        ) : (
          <span key={i}>{p.replace(/<\/?mark>/g, "")}</span>
        )
      )}
    </>
  );
}

function CercaInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const [text, setText] = useState(sp.get("q") ?? "");
  const [obertFiltres, setObertFiltres] = useState(false);
  const { data: inst } = useInstitucions();
  const { data: guardades } = useCerquesGuardades();
  const desa = useDesaCerca();
  const esborra = useEsborraCerca();

  useEffect(() => setText(sp.get("q") ?? ""), [sp]);

  const qs = sp.toString();
  const teConsulta = !!(sp.get("q") || sp.get("tipus") || sp.get("institucio") || sp.get("entitat") || sp.get("persona") || sp.get("desDe") || sp.get("importMin"));
  const { data: res, isFetching, error } = useCercaInstitucions(qs || "ordre=data", true);

  const navega = (canvis: Record<string, string | string[] | null>, resetOffset = true) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(canvis)) {
      p.delete(k);
      if (Array.isArray(v)) v.forEach((x) => p.append(k, x));
      else if (v !== null && v !== "") p.set(k, v);
    }
    if (resetOffset) p.delete("offset");
    router.push(`/institucions/cerca?${p.toString()}`);
  };
  const llista = (k: string) => sp.getAll(k).flatMap((v) => v.split(",")).filter(Boolean);
  const commuta = (k: string, v: string) => {
    const act = llista(k);
    navega({ [k]: act.includes(v) ? act.filter((x) => x !== v) : [...act, v] });
  };

  const offset = Number(sp.get("offset")) || 0;
  const facetes = res?.facetes ?? {};
  const instPerSlug = useMemo(() => new Map((inst?.items ?? []).map((i) => [i.slug, i])), [inst]);
  const filtresActius = [
    ...llista("tipus").map((v) => ({ k: "tipus", v, label: LABEL_TIPUS_DOC[v] ?? v })),
    ...llista("institucio").map((v) => ({ k: "institucio", v, label: instPerSlug.get(v)?.nom ?? v })),
    ...llista("any").map((v) => ({ k: "any", v, label: v })),
    ...FILTRES_TEXT.filter((k) => sp.get(k)).map((k) => ({ k, v: sp.get(k)!, label: `${k}: ${sp.get(k)}` })),
    ...(["desDe", "finsA", "importMin", "importMax"] as const).filter((k) => sp.get(k)).map((k) => ({ k, v: sp.get(k)!, label: `${k}: ${sp.get(k)}` })),
  ];

  const desaCerca = () => {
    const nom = window.prompt("Nom de la cerca desada:", sp.get("q") || "Cerca");
    if (!nom) return;
    const p = new URLSearchParams(sp.toString());
    p.delete("q");
    p.delete("offset");
    desa.mutate({ nom, q: sp.get("q") ?? "", filtres: p.toString() }, { onSuccess: () => toast.success("Cerca desada"), onError: (e) => toast.error(e instanceof Error ? e.message : "Error") });
  };

  const Faceta = ({ camp, titol, etiqueta, max = 8 }: { camp: string; titol: string; etiqueta?: (v: string) => string; max?: number }) => {
    const vals = Object.entries(facetes[camp] ?? {}).sort((a, b) => b[1] - a[1]).slice(0, max);
    if (!vals.length) return null;
    const filtreCamp = camp === "institucio" ? "institucio" : camp;
    const actius = FILTRES_TEXT.includes(camp as (typeof FILTRES_TEXT)[number]) ? [sp.get(camp) ?? ""] : llista(filtreCamp);
    return (
      <div role="group" aria-label={titol}>
        <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mb-6">{titol}</p>
        <div className="space-y-1">
          {vals.map(([v, n]) => {
            const actiu = actius.includes(v);
            return (
              <button
                key={v}
                onClick={() => (FILTRES_TEXT.includes(camp as (typeof FILTRES_TEXT)[number]) ? navega({ [camp]: actiu ? null : v }) : commuta(filtreCamp, v))}
                aria-pressed={actiu}
                className={`w-full flex items-center justify-between gap-6 text-left text-[12.5px] min-h-[30px] px-8 rounded-small transition-colors ${actiu ? "bg-brand-light text-brand font-semibold" : "text-text-secondary hover:bg-surface hover:text-text-primary"}`}
              >
                <span className="truncate">{etiqueta ? etiqueta(v) : v}</span>
                <span className="text-text-tertiary tabular-nums">{n.toLocaleString("ca-ES")}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <PaginaInstitucions
      ample
      titol="Cerca universal"
      descripcio="Actes, contractes, subvencions, convenis, pressupostos, retribucions, agenda, composició i alertes de totes les institucions. Cerca híbrida (text + semàntica) amb filtres."
      accions={
        <ActionButton size="bar" variant="secondary" onClick={desaCerca} disabled={!teConsulta}>
          <Bookmark size={13} aria-hidden /> Desa la cerca
        </ActionButton>
      }
    >
      <form role="search" onSubmit={(e) => { e.preventDefault(); navega({ q: text.trim() || null }); }} className="flex items-center gap-8">
        <label className="flex-1 min-w-0 flex items-center gap-10 rounded-card border border-border bg-surface px-14 h-[46px] shadow-card transition-[border-color,box-shadow] focus-within:border-brand/60 focus-within:ring-[3px] focus-within:ring-brand/15">
          <Search size={16} className="text-text-tertiary shrink-0" aria-hidden />
          <span className="sr-only">Cerca</span>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Empresa, NIF, persona, tema, expedient…" className="flex-1 min-w-0 bg-transparent outline-none text-[14px] text-text-primary placeholder:text-text-tertiary" autoFocus />
          {text && <IconButton label="Esborra la cerca" size={28} onClick={() => { setText(""); navega({ q: null }); }}><X size={14} /></IconButton>}
        </label>
        <ActionButton type="submit" className="!h-[46px] !px-16">Cerca</ActionButton>
        <button
          type="button"
          aria-expanded={obertFiltres}
          aria-label="Filtres"
          className="lg:hidden inline-flex items-center justify-center gap-6 h-[46px] px-12 rounded-small border border-border bg-surface text-text-secondary hover:text-text-primary shadow-sm"
          onClick={() => setObertFiltres(!obertFiltres)}
        >
          <SlidersHorizontal size={14} aria-hidden />
          {filtresActius.length > 0 && <span className="min-w-[18px] h-[18px] px-4 rounded-pill bg-brand text-white text-[10px] font-bold inline-flex items-center justify-center">{filtresActius.length}</span>}
        </button>
      </form>

      <div className="flex items-center gap-8 flex-wrap text-[12px]">
        <FilterSelect label="Mode de cerca" value={sp.get("mode") ?? "hibrid"} onChange={(v) => navega({ mode: v })} active={(sp.get("mode") ?? "hibrid") !== "hibrid"}>
          <option value="hibrid">Híbrida (text + semàntica)</option>
          <option value="text">Només text exacte</option>
          <option value="semantic">Només semàntica</option>
        </FilterSelect>
        <FilterSelect label="Ordena" value={sp.get("ordre") ?? (sp.get("q") ? "rellevancia" : "data")} onChange={(v) => navega({ ordre: v })}>
          <option value="rellevancia">Rellevància</option>
          <option value="data">Més recents</option>
          <option value="import">Import més alt</option>
        </FilterSelect>
        {filtresActius.map((f) => (
          <button
            key={`${f.k}-${f.v}`}
            type="button"
            aria-label={`Treu el filtre ${f.label}`}
            onClick={() => (f.k === "tipus" || f.k === "institucio" || f.k === "any" ? commuta(f.k, f.v) : navega({ [f.k]: null }))}
            className="inline-flex items-center gap-4 h-[28px] pl-10 pr-7 rounded-pill bg-brand-light border border-brand/20 text-[11.5px] font-medium text-brand hover:bg-brand/10 transition-colors"
          >
            {f.label} <X size={12} aria-hidden />
          </button>
        ))}
        {res && (
          <span className="ml-auto text-text-secondary flex items-center gap-5 tabular-nums" aria-live="polite">
            {res.motor === "meilisearch" ? <Sparkles size={12} className="text-violet-600" aria-hidden /> : <Database size={12} aria-hidden />}
            <b className="text-text-primary">{res.total.toLocaleString("ca-ES")}</b> resultats · {res.ms} ms{res.hibrida ? " · híbrida" : ""}
          </span>
        )}
      </div>
      {res?.avis && <p className="text-[12px] text-amber-900 bg-amber-50 border border-amber-200 rounded-small px-12 py-8">{res.avis}</p>}

      <div className="grid lg:grid-cols-[240px_1fr] gap-16">
        <aside aria-label="Filtres de la cerca" className={`${obertFiltres ? "block" : "hidden"} lg:block space-y-18 lg:sticky lg:top-[112px] lg:self-start rounded-card lg:rounded-none border lg:border-0 border-border bg-surface lg:bg-transparent p-14 lg:p-0`}>
          <Faceta camp="tipus" titol="Tipus" etiqueta={(v) => LABEL_TIPUS_DOC[v] ?? v} max={10} />
          <Faceta camp="institucio" titol="Institució" etiqueta={(v) => instPerSlug.get(v)?.nom ?? v} max={12} />
          <Faceta camp="tipusInstitucio" titol="Tipus d'institució" etiqueta={(v) => LABEL_TIPUS_INSTITUCIO[v] ?? v} />
          <Faceta camp="any" titol="Any" max={12} />
          <Faceta camp="entitat" titol="Empresa / beneficiari" max={10} />
          <Faceta camp="persona" titol="Persona" max={10} />
          <Faceta camp="procediment" titol="Procediment" max={8} />
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mb-6">Dates i imports</p>
            <form
              className="space-y-8 text-[12px] text-text-secondary"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                navega({ desDe: String(f.get("desDe") || ""), finsA: String(f.get("finsA") || ""), importMin: String(f.get("importMin") || ""), importMax: String(f.get("importMax") || "") });
              }}
            >
              <label className="block">Des de <input type="date" name="desDe" defaultValue={sp.get("desDe") ?? ""} className={`${controlCls} !h-[32px] mt-3`} /></label>
              <label className="block">Fins a <input type="date" name="finsA" defaultValue={sp.get("finsA") ?? ""} className={`${controlCls} !h-[32px] mt-3`} /></label>
              <div className="flex gap-6">
                <input type="number" name="importMin" placeholder="€ mín" defaultValue={sp.get("importMin") ?? ""} className={`${controlCls} !h-[32px] !w-1/2 tabular-nums`} />
                <input type="number" name="importMax" placeholder="€ màx" defaultValue={sp.get("importMax") ?? ""} className={`${controlCls} !h-[32px] !w-1/2 tabular-nums`} />
              </div>
              <ActionButton size="sm" variant="secondary" type="submit" className="w-full">Aplica</ActionButton>
            </form>
          </div>
          {!!guardades?.items.length && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mb-6">Cerques desades</p>
              <div className="space-y-2">
                {guardades.items.map((g) => (
                  <div key={g.id} className="flex items-center gap-4 text-[12px]">
                    <Link href={`/institucions/cerca?${new URLSearchParams([...(g.q ? [["q", g.q]] : []), ...Array.from(new URLSearchParams(g.filtres?.qs ?? "").entries())]).toString()}`} className="flex-1 truncate text-text-secondary hover:text-text-primary">
                      <Bookmark size={10} className="inline mr-4" />{g.nom}
                    </Link>
                    <IconButton label={`Esborra la cerca desada «${g.nom}»`} tone="danger" size={26} onClick={() => esborra.mutate(g.id)}><Trash2 size={12} /></IconButton>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        <div className="space-y-8 min-w-0">
          {error && <ErrorState title="La cerca ha fallat" message={(error as Error).message} onRetry={() => router.refresh()} />}
          {!res && isFetching && <SkeletonRows rows={5} avatar={false} />}
          {res && res.resultats.length === 0 && (
            <EmptyState
              icon={<Search size={18} />}
              title="Cap resultat"
              text="Prova la cerca semàntica, treu filtres o comprova a la Configuració que les fonts estiguin sincronitzades i indexades."
              action={filtresActius.length ? <ActionButton size="sm" variant="secondary" onClick={() => router.push(`/institucions/cerca${sp.get("q") ? `?q=${encodeURIComponent(sp.get("q")!)}` : ""}`)}>Treu tots els filtres</ActionButton> : undefined}
            />
          )}
          {!!res?.resultats.length && (
            <ol aria-label="Resultats de la cerca" className={`rounded-card border border-border bg-surface shadow-card divide-y divide-border overflow-hidden transition-opacity ${isFetching ? "opacity-60" : ""}`} aria-busy={isFetching || undefined}>
              {res.resultats.map((r) => {
                const t = tipusResultat(r.tipus);
                const Icon = t.icon;
                return (
                  <li key={r.id} className="flex items-start gap-12 px-14 sm:px-16 py-12 min-w-0 hover:bg-background/50 transition-colors">
                    <span className={`hidden sm:flex w-[32px] h-[32px] rounded-small items-center justify-center shrink-0 ${t.cls}`} aria-hidden><Icon size={15} /></span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-x-8 gap-y-2 flex-wrap text-[11px] text-text-secondary">
                        <span className="text-[10px] font-bold uppercase tracking-[0.8px]">{LABEL_TIPUS_DOC[r.tipus] ?? r.tipus}</span>
                        <button type="button" onClick={() => commuta("institucio", r.institucio)} className="inline-flex items-center gap-4 hover:text-text-primary min-w-0" title={`Filtra per ${r.institucioNom}`}>
                          <InstitucioLogo nom={r.institucioNom} color={instPerSlug.get(r.institucio)?.colorPrimari} size={14} />
                          <span className="truncate max-w-[200px]">{r.institucioNom}</span>
                        </button>
                        {r.categoria && <span className="text-text-tertiary">· {r.categoria}</span>}
                        {r.fragment ? <span className="text-text-tertiary">· fragment {r.fragment}</span> : null}
                        <span className="text-text-tertiary ml-auto tabular-nums">{r.data ? data(r.data) : ""}</span>
                      </div>
                      <Link href={r.ruta} className="block mt-4 text-[13.5px] font-semibold text-text-primary hover:text-brand leading-snug">
                        {r.ressaltat.titol ? <Ressaltat text={r.ressaltat.titol} /> : r.titol}
                      </Link>
                      <p className="text-[12.5px] text-text-secondary mt-4 leading-relaxed line-clamp-3">
                        {r.ressaltat.text ? <Ressaltat text={r.ressaltat.text} /> : r.text.slice(0, 320)}
                      </p>
                      <div className="flex items-center gap-6 mt-8 flex-wrap text-[11px]">
                        {r.entitat && <button type="button" onClick={() => navega({ entitat: r.entitat })} className="inline-flex items-center h-[22px] px-8 rounded-pill border border-border bg-surface hover:border-slate-300 text-text-secondary hover:text-text-primary truncate max-w-[280px]" title={`Filtra per ${r.entitat}`}>{r.entitat}</button>}
                        {r.persona && <button type="button" onClick={() => navega({ persona: r.persona })} className="inline-flex items-center h-[22px] px-8 rounded-pill border border-border bg-surface hover:border-slate-300 text-text-secondary hover:text-text-primary" title={`Filtra per ${r.persona}`}>{r.persona}</button>}
                        {r.nif && <span className="inline-flex items-center h-[20px] px-6 rounded-[5px] bg-slate-100 font-mono text-[10.5px] text-slate-700">{r.nif}</span>}
                        {r.urlFont && <a href={r.urlFont} target="_blank" rel="noopener noreferrer" className="text-text-tertiary hover:text-text-primary inline-flex items-center gap-3"><ExternalLink size={11} aria-hidden /> Font original</a>}
                      </div>
                    </div>
                    {r.import !== null && <span className="text-[13px] font-semibold tabular-nums text-text-primary whitespace-nowrap shrink-0">{euro(r.import)}</span>}
                  </li>
                );
              })}
            </ol>
          )}
          {res && res.total > PER_PAGINA && (
            <div className="flex items-center justify-between pt-8">
              <ActionButton size="sm" variant="secondary" disabled={offset === 0} onClick={() => navega({ offset: String(Math.max(0, offset - PER_PAGINA)) }, false)}>← Anteriors</ActionButton>
              <span className="text-[12px] text-text-secondary tabular-nums">{offset + 1}–{Math.min(offset + PER_PAGINA, res.total)} de {res.total.toLocaleString("ca-ES")}</span>
              <ActionButton size="sm" variant="secondary" disabled={offset + PER_PAGINA >= res.total} onClick={() => navega({ offset: String(offset + PER_PAGINA) }, false)}>Següents →</ActionButton>
            </div>
          )}
        </div>
      </div>
    </PaginaInstitucions>
  );
}

export default function InstitucionsCercaPage() {
  return (
    <Suspense fallback={null}>
      <CercaInner />
    </Suspense>
  );
}
