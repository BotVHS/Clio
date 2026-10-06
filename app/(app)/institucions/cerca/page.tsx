"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, ExternalLink, Bookmark, Trash2, X, SlidersHorizontal, Sparkles, Database } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { PaginaInstitucions } from "@/components/institucions/PaginaInstitucions";
import { useCercaInstitucions, useCerquesGuardades, useDesaCerca, useEsborraCerca, useInstitucions } from "@/lib/institucions-hooks";
import { COLOR_TIPUS_DOC, LABEL_TIPUS_DOC, LABEL_TIPUS_INSTITUCIO, data, euro } from "@/components/institucions/format";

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
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-6">{titol}</p>
        <div className="space-y-2">
          {vals.map(([v, n]) => {
            const actiu = actius.includes(v);
            return (
              <button
                key={v}
                onClick={() => (FILTRES_TEXT.includes(camp as (typeof FILTRES_TEXT)[number]) ? navega({ [camp]: actiu ? null : v }) : commuta(filtreCamp, v))}
                className={`w-full flex items-center justify-between gap-6 text-left text-[12px] px-6 py-[3px] rounded ${actiu ? "bg-brand-light text-brand font-semibold" : "text-text-secondary hover:bg-slate-50"}`}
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
        <Button size="sm" variant="secondary" onClick={desaCerca} disabled={!teConsulta}>
          <Bookmark size={12} /> Desa la cerca
        </Button>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); navega({ q: text.trim() || null }); }} className="flex items-center gap-8">
        <div className="flex-1 flex items-center gap-10 rounded-card border border-border bg-surface px-14 py-9 focus-within:border-brand">
          <Search size={16} className="text-text-tertiary" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Empresa, NIF, persona, tema, expedient…" className="flex-1 bg-transparent outline-none text-[14px]" autoFocus />
          {text && <button type="button" onClick={() => { setText(""); navega({ q: null }); }}><X size={14} className="text-text-tertiary" /></button>}
        </div>
        <Button type="submit">Cerca</Button>
        <Button type="button" variant="secondary" className="lg:hidden" onClick={() => setObertFiltres(!obertFiltres)}><SlidersHorizontal size={13} /></Button>
      </form>

      <div className="flex items-center gap-8 flex-wrap text-[12px]">
        <select value={sp.get("mode") ?? "hibrid"} onChange={(e) => navega({ mode: e.target.value })} className="h-[30px] rounded-card border border-border bg-surface px-8">
          <option value="hibrid">Híbrida (text + semàntica)</option>
          <option value="text">Només text exacte</option>
          <option value="semantic">Només semàntica</option>
        </select>
        <select value={sp.get("ordre") ?? (sp.get("q") ? "rellevancia" : "data")} onChange={(e) => navega({ ordre: e.target.value })} className="h-[30px] rounded-card border border-border bg-surface px-8">
          <option value="rellevancia">Rellevància</option>
          <option value="data">Més recents</option>
          <option value="import">Import més alt</option>
        </select>
        {filtresActius.map((f) => (
          <button key={`${f.k}-${f.v}`} onClick={() => (f.k === "tipus" || f.k === "institucio" || f.k === "any" ? commuta(f.k, f.v) : navega({ [f.k]: null }))} className="inline-flex items-center gap-4 px-8 py-[3px] rounded-pill bg-slate-100 text-text-secondary hover:bg-slate-200">
            {f.label} <X size={11} />
          </button>
        ))}
        {res && (
          <span className="ml-auto text-text-tertiary flex items-center gap-4">
            {res.motor === "meilisearch" ? <Sparkles size={11} /> : <Database size={11} />}
            {res.total.toLocaleString("ca-ES")} resultats · {res.ms} ms{res.hibrida ? " · híbrida" : ""}
          </span>
        )}
      </div>
      {res?.avis && <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-card px-10 py-6">{res.avis}</p>}

      <div className="grid lg:grid-cols-[240px_1fr] gap-16">
        <aside className={`${obertFiltres ? "block" : "hidden"} lg:block space-y-16`}>
          <Faceta camp="tipus" titol="Tipus" etiqueta={(v) => LABEL_TIPUS_DOC[v] ?? v} max={10} />
          <Faceta camp="institucio" titol="Institució" etiqueta={(v) => instPerSlug.get(v)?.nom ?? v} max={12} />
          <Faceta camp="tipusInstitucio" titol="Tipus d'institució" etiqueta={(v) => LABEL_TIPUS_INSTITUCIO[v] ?? v} />
          <Faceta camp="any" titol="Any" max={12} />
          <Faceta camp="entitat" titol="Empresa / beneficiari" max={10} />
          <Faceta camp="persona" titol="Persona" max={10} />
          <Faceta camp="procediment" titol="Procediment" max={8} />
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-6">Dates i imports</p>
            <form
              className="space-y-6 text-[12px]"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                navega({ desDe: String(f.get("desDe") || ""), finsA: String(f.get("finsA") || ""), importMin: String(f.get("importMin") || ""), importMax: String(f.get("importMax") || "") });
              }}
            >
              <label className="block">Des de <input type="date" name="desDe" defaultValue={sp.get("desDe") ?? ""} className="w-full h-[30px] rounded border border-border px-6 bg-surface" /></label>
              <label className="block">Fins a <input type="date" name="finsA" defaultValue={sp.get("finsA") ?? ""} className="w-full h-[30px] rounded border border-border px-6 bg-surface" /></label>
              <div className="flex gap-6">
                <input type="number" name="importMin" placeholder="€ mín" defaultValue={sp.get("importMin") ?? ""} className="w-1/2 h-[30px] rounded border border-border px-6 bg-surface" />
                <input type="number" name="importMax" placeholder="€ màx" defaultValue={sp.get("importMax") ?? ""} className="w-1/2 h-[30px] rounded border border-border px-6 bg-surface" />
              </div>
              <Button size="sm" variant="secondary" type="submit" className="w-full">Aplica</Button>
            </form>
          </div>
          {!!guardades?.items.length && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-6">Cerques desades</p>
              <div className="space-y-2">
                {guardades.items.map((g) => (
                  <div key={g.id} className="flex items-center gap-4 text-[12px]">
                    <Link href={`/institucions/cerca?${new URLSearchParams([...(g.q ? [["q", g.q]] : []), ...Array.from(new URLSearchParams(g.filtres?.qs ?? "").entries())]).toString()}`} className="flex-1 truncate text-text-secondary hover:text-text-primary">
                      <Bookmark size={10} className="inline mr-4" />{g.nom}
                    </Link>
                    <button onClick={() => esborra.mutate(g.id)} className="text-text-tertiary hover:text-red-600"><Trash2 size={11} /></button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        <div className="space-y-8 min-w-0">
          {error && <Card className="!border-red-200 text-[12px] text-red-700">{(error as Error).message}</Card>}
          {!res && isFetching && <Card>Cercant…</Card>}
          {res && res.resultats.length === 0 && (
            <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">
              Cap resultat. Prova la cerca semàntica, treu filtres o comprova a la Configuració que les fonts estiguin sincronitzades i indexades.
            </div>
          )}
          {res?.resultats.map((r) => (
            <Card key={r.id} className={isFetching ? "opacity-60" : ""}>
              <div className="flex items-center gap-6 flex-wrap">
                <Badge label={LABEL_TIPUS_DOC[r.tipus] ?? r.tipus} size="sm" color={COLOR_TIPUS_DOC[r.tipus]} />
                <button onClick={() => commuta("institucio", r.institucio)} className="text-[11px] text-text-tertiary hover:text-text-primary">{r.institucioNom}</button>
                {r.categoria && <span className="text-[11px] text-text-tertiary">· {r.categoria}</span>}
                {r.fragment ? <span className="text-[11px] text-text-tertiary">· fragment {r.fragment}</span> : null}
                <span className="text-[11px] text-text-tertiary ml-auto">{r.data ? data(r.data) : ""}</span>
              </div>
              <Link href={r.ruta} className="block mt-6 text-[13px] font-semibold text-text-primary hover:underline leading-snug">
                {r.ressaltat.titol ? <Ressaltat text={r.ressaltat.titol} /> : r.titol}
              </Link>
              <p className="text-[12px] text-text-secondary mt-4 leading-relaxed line-clamp-3">
                {r.ressaltat.text ? <Ressaltat text={r.ressaltat.text} /> : r.text.slice(0, 320)}
              </p>
              <div className="flex items-center gap-8 mt-8 flex-wrap text-[11px]">
                {r.entitat && <button onClick={() => navega({ entitat: r.entitat })} className="px-6 py-[2px] rounded-pill bg-slate-100 hover:bg-slate-200 text-text-secondary truncate max-w-[280px]">{r.entitat}</button>}
                {r.persona && <button onClick={() => navega({ persona: r.persona })} className="px-6 py-[2px] rounded-pill bg-slate-100 hover:bg-slate-200 text-text-secondary">{r.persona}</button>}
                {r.nif && <span className="font-mono text-text-tertiary">{r.nif}</span>}
                {r.import !== null && <span className="ml-auto text-[13px] font-bold tabular-nums text-text-primary">{euro(r.import)}</span>}
                {r.urlFont && <a href={r.urlFont} target="_blank" rel="noopener noreferrer" className="text-text-tertiary hover:text-text-primary inline-flex items-center gap-2"><ExternalLink size={11} /> font</a>}
              </div>
            </Card>
          ))}
          {res && res.total > PER_PAGINA && (
            <div className="flex items-center justify-between pt-8">
              <Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => navega({ offset: String(Math.max(0, offset - PER_PAGINA)) }, false)}>← Anteriors</Button>
              <span className="text-[12px] text-text-tertiary">{offset + 1}–{Math.min(offset + PER_PAGINA, res.total)} de {res.total.toLocaleString("ca-ES")}</span>
              <Button size="sm" variant="secondary" disabled={offset + PER_PAGINA >= res.total} onClick={() => navega({ offset: String(offset + PER_PAGINA) }, false)}>Següents →</Button>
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
