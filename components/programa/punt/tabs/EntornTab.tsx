"use client";

/**
 * Pestanya "Entorn i context": notícies, posicions dels rivals, material de
 * Clio vinculat i suggeriments de material relacionat.
 */

import { useMemo, useState } from "react";
import {
  BookOpen, Check, ExternalLink, FileText, Folder, Gavel, Handshake, Landmark, Lightbulb, Link2, MessageSquareQuote, Mic,
  Newspaper, Plus, RefreshCw, ScrollText, Search, Share2, Swords, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useSuggerimentsPunt, type SuggerimentMaterial } from "@/lib/hooks-programa";
import { RELLEVANCIES, TIPUS_FONT_RIVAL } from "@/lib/programa/tipus";
import { VINCLE_TIPUS_LABEL, urlVincle, type VincleTipusT } from "@/lib/programa/constants";
import type { ElementDTO } from "@/lib/programa/types";
import { CHIP, EmptyState, EstatElementChip, OrigenBadge, formatData } from "../../ui";
import { INPUT } from "../../ElementForm";
import { BlocHeader, ElementAccions, ErrorBox, IABoto, ListSkeleton, ds, labelOpcio, useElementEditor } from "../shared";
import { missatgeError, usePuntCtx } from "../PuntContext";

const RELL_COLOR: Record<string, string> = {
  SUPORT: "text-green-700 bg-green-50 border-green-200",
  CONTRA: "text-red-700 bg-red-50 border-red-200",
  CONTEXT: "text-text-secondary bg-background border-border",
};

/** Icona i color de cada tipus de contingut vinculable. */
const VINCLE_META: Record<VincleTipusT, { icon: LucideIcon; color: string }> = {
  municipi_ple: { icon: Mic, color: "text-sky-700 bg-sky-50 border-sky-200" },
  municipi_decret: { icon: ScrollText, color: "text-amber-800 bg-amber-50 border-amber-200" },
  municipi_junta: { icon: Gavel, color: "text-violet-700 bg-violet-50 border-violet-200" },
  municipi_compromis: { icon: Handshake, color: "text-emerald-700 bg-emerald-50 border-emerald-200" },
  noticia: { icon: Newspaper, color: "text-text-secondary bg-background border-border" },
  intervencio: { icon: MessageSquareQuote, color: "text-text-secondary bg-background border-border" },
  proposta_resolucio: { icon: FileText, color: "text-text-secondary bg-background border-border" },
  document_coneixement: { icon: BookOpen, color: "text-text-secondary bg-background border-border" },
  post_social: { icon: Share2, color: "text-text-secondary bg-background border-border" },
  drive_node: { icon: Folder, color: "text-text-secondary bg-background border-border" },
};

/** Ordre dels grups: primer el contingut de l'espai municipal. */
const ORDRE_VINCLE: string[] = [
  "municipi_ple", "municipi_decret", "municipi_junta", "municipi_compromis",
  "intervencio", "proposta_resolucio", "document_coneixement", "noticia", "post_social", "drive_node",
];
const ordreVincle = (t: string) => { const i = ORDRE_VINCLE.indexOf(t); return i < 0 ? 99 : i; };
const esMunicipal = (t: string | null | undefined) => !!t && t.startsWith("municipi_");

function IconaVincle({ tipus, size = 11 }: { tipus: string; size?: number }) {
  const I = VINCLE_META[tipus as VincleTipusT]?.icon ?? Link2;
  return <I size={size} aria-hidden />;
}

function TipusVincleChip({ tipus }: { tipus: string }) {
  const meta = VINCLE_META[tipus as VincleTipusT];
  return (
    <span className={`${CHIP} ${meta?.color ?? "text-text-secondary bg-background border-border"}`}>
      <IconaVincle tipus={tipus} size={10} />
      {VINCLE_TIPUS_LABEL[tipus as VincleTipusT] ?? tipus}
    </span>
  );
}

/**
 * Enllaç a un contingut vinculat. Els comptes exclusius de municipi no poden
 * obrir contingut de Clio de fora de l'espai (intervencions, coneixement...).
 */
function useHrefVincle() {
  const { basePath, clioUser } = useMunicipi();
  return (tipus: string | null | undefined, id: string | null | undefined, url?: string | null): string | null => {
    const href = url || urlVincle(tipus, id, basePath);
    if (!href) return null;
    if (!clioUser && !esMunicipal(tipus) && !/^https?:/.test(href)) return null;
    return href;
  };
}

function host(url: string): string | null {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; }
}

function Noticies() {
  const { elementsDe, potCrear } = usePuntCtx();
  const { clioUser } = useMunicipi();
  const editor = useElementEditor();
  const [url, setUrl] = useState("");
  const noticies = elementsDe("NOTICIA").filter((n) => n.estat !== "DESCARTAT").slice()
    .sort((a, b) => (b.data ?? ds(b, "dataPublicacio") ?? b.createdAt).localeCompare(a.data ?? ds(a, "dataPublicacio") ?? a.createdAt));

  const afegeixUrl = () => {
    const u = url.trim();
    if (!u) return;
    editor.obrir("NOTICIA", { dades: { url: u, mitja: host(u) ?? undefined, rellevancia: "CONTEXT" } } as Partial<ElementDTO>, undefined, "Afegir notícia");
    setUrl("");
  };

  return (
    <Card>
      <BlocHeader icon={Newspaper} title="Notícies" count={noticies.length}>
        {potCrear("NOTICIA") && <Button size="sm" variant="ghost" onClick={() => editor.obrir("NOTICIA")}><Plus size={12} aria-hidden />Manual</Button>}
      </BlocHeader>
      {potCrear("NOTICIA") && (
        <form className="flex items-center gap-8 mb-12" onSubmit={(e) => { e.preventDefault(); afegeixUrl(); }}>
          <input type="url" className={INPUT} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Enganxa l'URL d'una notícia i prem Enter" aria-label="URL de la notícia" />
          <Button size="sm" variant="secondary" type="submit" disabled={!url.trim()}><Plus size={12} aria-hidden />Afegir</Button>
        </form>
      )}
      {noticies.length === 0 ? (
        <EmptyState icon={Newspaper} title="Cap notícia vinculada">
          Vincula notícies que ens donen suport, que ens qüestionen o que donen context.
          {clioUser ? " Mira també els suggeriments del monitor de premsa més avall." : ""}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
          {noticies.map((n) => {
            const u = ds(n, "url");
            const rel = ds(n, "rellevancia");
            const data = n.data ?? ds(n, "dataPublicacio");
            return (
              <article key={n.id} className="group border border-border rounded-card p-12 bg-surface hover:shadow-card-hover transition-shadow">
                <div className="flex items-center gap-6 text-[11px] text-text-tertiary flex-wrap">
                  {ds(n, "mitja") && <span className="font-semibold text-text-secondary">{ds(n, "mitja")}</span>}
                  {data && <span>· {formatData(data)}</span>}
                  {rel && <span className={`${CHIP} ${RELL_COLOR[rel] ?? RELL_COLOR.CONTEXT}`}>{labelOpcio(RELLEVANCIES, rel)}</span>}
                  <OrigenBadge origen={n.origen} />
                  <span className="flex-1" />
                  <ElementAccions el={n} onEdit={() => editor.obrir("NOTICIA", n)} />
                </div>
                {u ? (
                  <a href={u} target="_blank" rel="noopener noreferrer" className="block text-[13px] font-semibold text-text-primary hover:text-brand mt-4 leading-snug">
                    {n.titol} <ExternalLink size={10} className="inline text-text-tertiary" aria-hidden />
                  </a>
                ) : <p className="text-[13px] font-semibold text-text-primary mt-4 leading-snug">{n.titol}</p>}
                {ds(n, "resum") && <p className="text-[12px] text-text-secondary mt-4 line-clamp-3">{ds(n, "resum")}</p>}
                {n.contingut && (
                  <p className="text-[12px] text-text-primary mt-6 bg-background border border-border rounded-small px-8 py-6">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-2">Per què és rellevant</span>
                    {n.contingut}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
      {editor.modal}
    </Card>
  );
}

function Rivals() {
  const { elementsDe, potCrear } = usePuntCtx();
  const editor = useElementEditor();
  const posicions = elementsDe("POSICIO_RIVAL").filter((p) => p.estat !== "DESCARTAT");
  const perPartit = useMemo(() => {
    const m = new Map<string, ElementDTO[]>();
    for (const p of posicions) {
      const k = ds(p, "partit") ?? "Sense partit";
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [posicions]);

  return (
    <Card>
      <BlocHeader icon={Swords} title="Posicions dels rivals" count={posicions.length}>
        <IABoto operacio="posicions_rivals" label="Cercar posicions" variant="ghost" />
        {potCrear("POSICIO_RIVAL") && <Button size="sm" variant="secondary" onClick={() => editor.obrir("POSICIO_RIVAL")}><Plus size={12} aria-hidden />Afegir posició</Button>}
      </BlocHeader>
      {posicions.length === 0 ? (
        <EmptyState icon={Swords} title="Sense posicions registrades">
          Què defensen els altres partits sobre aquest tema? Registra-ho amb la font i prepara la nostra contraposició.
        </EmptyState>
      ) : (
        <div className="space-y-12">
          {perPartit.map(([partit, items]) => (
            <div key={partit}>
              <p className="text-[12px] font-bold text-text-primary mb-6 flex items-center gap-6">
                <span className="font-mono text-[11px] px-6 py-[1px] rounded bg-slate-100 text-slate-700 border border-slate-200">{partit}</span>
                <span className="text-[10px] font-normal text-text-tertiary">{items.length}</span>
              </p>
              <div className="border border-border rounded-card overflow-hidden divide-y divide-border">
                {items.map((p) => {
                  const font = labelOpcio(TIPUS_FONT_RIVAL, ds(p, "tipusFont"));
                  const url = ds(p, "fontUrl");
                  return (
                    <div key={p.id} className="grid grid-cols-1 md:grid-cols-2 gap-10 px-12 py-10 bg-surface">
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-text-primary">{p.titol}</p>
                        {p.contingut && <p className="text-[12px] text-text-secondary mt-2 line-clamp-3">{p.contingut}</p>}
                        <div className="flex items-center gap-6 mt-4 text-[11px] text-text-tertiary flex-wrap">
                          {font && (url ? <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-3 hover:text-brand">{font}<ExternalLink size={9} aria-hidden /></a> : <span>{font}</span>)}
                          {p.data && <span>· {formatData(p.data)}</span>}
                          {p.estat !== "ACCEPTAT" && <EstatElementChip tipus="POSICIO_RIVAL" estat={p.estat} />}
                          <OrigenBadge origen={p.origen} />
                        </div>
                      </div>
                      <div className="flex items-start gap-6 min-w-0">
                        <div className={`flex-1 text-[12px] rounded-small px-10 py-6 ${ds(p, "contraposicio") ? "bg-brand-light text-text-primary" : "text-text-tertiary italic border border-dashed border-border"}`}>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-brand block mb-2">La nostra contraposició</span>
                          {ds(p, "contraposicio") ?? "Pendent de preparar"}
                        </div>
                        <ElementAccions el={p} onEdit={() => editor.obrir("POSICIO_RIVAL", p)} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      {editor.modal}
    </Card>
  );
}

function Material() {
  const { elementsDe } = usePuntCtx();
  const { clioUser } = useMunicipi();
  const hrefVincle = useHrefVincle();
  const vincles = elementsDe("VINCLE").filter((v) => v.estat !== "DESCARTAT");
  const grups = useMemo(() => {
    const m = new Map<string, ElementDTO[]>();
    for (const v of vincles) {
      const k = v.vincleTipus ?? "altre";
      m.set(k, [...(m.get(k) ?? []), v]);
    }
    return Array.from(m.entries()).sort((a, b) => ordreVincle(a[0]) - ordreVincle(b[0]));
  }, [vincles]);
  return (
    <Card>
      <BlocHeader icon={Link2} title="Material vinculat" count={vincles.length}>
        <IABoto operacio="cercar_material" label={clioUser ? "Cercar material a Clio" : "Cercar material"} variant="ghost" />
      </BlocHeader>
      {vincles.length === 0 ? (
        <EmptyState icon={Link2} title="Cap material vinculat">
          {clioUser
            ? "Vincula plens, decrets, acords de la Junta de Govern i compromisos del govern municipal, o intervencions, propostes de resolució i documents de la Base de Coneixement que fonamentin el punt."
            : "Vincula plens, decrets, acords de la Junta de Govern i compromisos del govern municipal que fonamentin el punt."}
        </EmptyState>
      ) : (
        <div className="space-y-12">
          {grups.map(([tipus, items]) => (
            <div key={tipus}>
              <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-6 flex items-center gap-6">
                <IconaVincle tipus={tipus} />
                {VINCLE_TIPUS_LABEL[tipus as VincleTipusT] ?? "Altres"} · {items.length}
              </p>
              <ul className="space-y-6">
                {items.map((v) => {
                  const snap = (v.dades.snapshot ?? {}) as { titol?: string; extracte?: string; data?: string; url?: string };
                  const href = hrefVincle(v.vincleTipus, v.vincleId) ?? (snap.url && /^https?:/.test(snap.url) ? snap.url : null);
                  const externa = !!href && /^https?:/.test(href);
                  return (
                    <li key={v.id} className="group flex items-start gap-8 border border-border rounded-small px-10 py-8 bg-surface">
                      <div className="min-w-0 flex-1">
                        {href ? (
                          externa
                            ? <a href={href} target="_blank" rel="noopener noreferrer" className="text-[13px] font-semibold text-text-primary hover:text-brand">{snap.titol ?? v.titol} <ExternalLink size={10} className="inline" aria-hidden /></a>
                            : <Link href={href} className="text-[13px] font-semibold text-text-primary hover:text-brand">{snap.titol ?? v.titol}</Link>
                        ) : <p className="text-[13px] font-semibold text-text-primary">{snap.titol ?? v.titol}</p>}
                        {snap.extracte && <p className="text-[12px] text-text-secondary mt-2 line-clamp-2">{snap.extracte}</p>}
                        <p className="text-[11px] text-text-tertiary mt-2">{snap.data ? formatData(snap.data) : ""}{v.contingut ? ` · ${v.contingut}` : ""}</p>
                      </div>
                      <ElementAccions el={v} />
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function Suggeriments() {
  const { puntId, elements, mut, potEditar } = usePuntCtx();
  const { clioUser } = useMunicipi();
  const hrefVincle = useHrefVincle();
  const { success, error } = useToast();
  const q = useSuggerimentsPunt(puntId);
  const [vinculant, setVinculant] = useState<string | null>(null);
  const jaVinculats = useMemo(() => new Set(elements.map((e) => e.vincleId).filter(Boolean) as string[]), [elements]);
  const items = (q.data?.items ?? []).filter((s) => !jaVinculats.has(s.id) && (clioUser || esMunicipal(s.tipus)));
  // Primer el contingut de l'espai municipal (plens, decrets, junta, compromisos); després la resta de Clio
  const grups: { titol: string; municipal: boolean; items: SuggerimentMaterial[] }[] = [
    { titol: "De l'espai municipal", municipal: true, items: items.filter((s) => esMunicipal(s.tipus)) },
    { titol: "De Clio", municipal: false, items: items.filter((s) => !esMunicipal(s.tipus)) },
  ].filter((g) => g.items.length > 0);

  const vincula = async (s: SuggerimentMaterial) => {
    setVinculant(s.id);
    try {
      await mut.crear.mutateAsync({ tipus: s.tipus === "noticia" ? "NOTICIA" : "VINCLE", puntId, titol: s.titol.slice(0, 300), vincle: { tipus: s.tipus, id: s.id } });
      success("Material vinculat al punt");
    } catch (e) {
      error(missatgeError(e, "No s'ha pogut vincular"));
    } finally {
      setVinculant(null);
    }
  };

  return (
    <Card className="bg-background/50">
      <BlocHeader icon={Lightbulb} title="Suggeriments" count={items.length} hint={<span className="text-[11px] text-text-tertiary hidden sm:inline">Material relacionat que encara no està vinculat</span>}>
        <Button size="sm" variant="ghost" onClick={() => q.refetch()} disabled={q.isFetching} aria-label="Actualitzar suggeriments"><RefreshCw size={12} className={q.isFetching ? "animate-spin" : ""} aria-hidden /></Button>
      </BlocHeader>
      {q.isLoading ? <ListSkeleton rows={3} /> : q.isError ? <ErrorBox onRetry={() => q.refetch()} /> : items.length === 0 ? (
        <EmptyState icon={Search} title="Cap suggeriment ara mateix" action={<IABoto operacio="cercar_material" label="Cercar més a fons amb IA" />}>
          Afegeix més context al punt (diagnosi, àmbits, mesures) per trobar plens, decrets, acords i altre material relacionat.
        </EmptyState>
      ) : (
        <div className="space-y-14">
          {grups.map((g) => (
            <section key={g.titol}>
              {grups.length > 1 && (
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-6 flex items-center gap-6">
                  {g.municipal ? <Landmark size={11} aria-hidden /> : <Link2 size={11} aria-hidden />}
                  {g.titol} · {g.items.length}
                </p>
              )}
              <ul className="space-y-6">
                {g.items.map((s) => {
                  const href = hrefVincle(s.tipus, s.id, s.url);
                  const externa = !!href && /^https?:/.test(href);
                  return (
                    <li key={`${s.tipus}-${s.id}`} className="flex items-start gap-10 bg-surface border border-border rounded-small px-10 py-8">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-6 text-[10px] text-text-tertiary flex-wrap">
                          <TipusVincleChip tipus={s.tipus} />
                          {s.data && <span>{formatData(s.data)}</span>}
                          <span className="tabular-nums" title="Rellevància">· {Math.round(s.score * 100)}%</span>
                        </div>
                        {href ? (
                          externa ? (
                            <a href={href} target="_blank" rel="noopener noreferrer" className="block mt-3 text-[13px] font-medium text-text-primary hover:text-brand leading-snug">
                              {s.titol} <ExternalLink size={10} className="inline text-text-tertiary" aria-hidden />
                            </a>
                          ) : (
                            <Link href={href} className="block mt-3 text-[13px] font-medium text-text-primary hover:text-brand leading-snug">{s.titol}</Link>
                          )
                        ) : <p className="mt-3 text-[13px] font-medium text-text-primary leading-snug">{s.titol}</p>}
                        {s.extracte && <p className="text-[11px] text-text-secondary mt-2 line-clamp-2">{s.extracte}</p>}
                      </div>
                      {potEditar && (
                        <Button size="sm" variant="secondary" onClick={() => vincula(s)} loading={vinculant === s.id} disabled={!!vinculant && vinculant !== s.id}>
                          {vinculant === s.id ? null : <Check size={12} aria-hidden />}Vincular
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Card>
  );
}

export function EntornTab() {
  const { elementsLoading, elementsError, refetchElements } = usePuntCtx();
  if (elementsLoading) return <ListSkeleton rows={5} />;
  if (elementsError) return <ErrorBox onRetry={refetchElements} />;
  return (
    <div className="space-y-16">
      <Noticies />
      <Rivals />
      <Material />
      <Suggeriments />
    </div>
  );
}
