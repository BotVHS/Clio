"use client";

/**
 * Contingut del panell del mapa:
 *  - ResumAmbit: municipi, districte o barri seleccionat (dades del mapa a l'instant +
 *    fitxa de l'API) amb accions ràpides: obrir la fitxa i canviar l'estat (amb revisió).
 *  - ResumGrup: comarca o vegueria (agregat calculat al client).
 *  - ResumFiltre: sense selecció, el resum del filtre actual.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, ChevronRight, Crosshair, ExternalLink, Filter, Pencil, Upload, Table2, Users, Vote } from "lucide-react";
import type { AtlesFitxaAmbit, AtlesMapaFila, AtlesPermisos } from "@/lib/atles-contracte";
import { Skeleton } from "@/components/ui/Skeleton";
import { textComptador, type ContextCapa } from "../comu/capes";
import { useFitxaAmbit } from "../comu/consultes";
import { CanviEstatDialeg } from "../comu/CanviEstatDialeg";
import type { CanviEstatUrl } from "../comu/useEstatUrl";
import { FILTRES_BUITS, type VistaBcn } from "../comu/filtres";
import { dies, habitants, nombre, percentatge, plural, tempsRelatiu } from "../comu/format";
import { INE_BARCELONA, nomVegueria, type GeoBarcelona, type IndexGeo, type Seleccio } from "../comu/geometria";
import { EstatCandidaturaBadge, EstatImplantacioBadge, PRIORITAT_DE_NUM, PrioritatBadge, PuntColor, SalutOrganBadge, SeveritatBadge } from "../comu/insignies";
import { BarraProgres, EstatBuit, EstatError, Etiqueta } from "../comu/ui";
import type { ModelMapa } from "./model";

export interface PropsPanell {
  index: IndexGeo;
  bcn: GeoBarcelona | null;
  files: ReadonlyMap<string, AtlesMapaFila>;
  ctx: ContextCapa;
  model: ModelMapa;
  permisos: AtlesPermisos | null;
  /** Hi ha dades de l'API (si no, només geometria) */
  dadesOk: boolean;
  carregantDades: boolean;
  onSelecciona: (ambitId: string | null, opts?: { vola?: boolean }) => void;
  onEstat: (c: CanviEstatUrl) => void;
  vistaBcn: VistaBcn | null;
}

const btnPrimari = "inline-flex items-center justify-center gap-6 h-36 px-14 rounded-small bg-brand text-white text-[13px] font-medium hover:bg-brand-hover transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const btnSecundari = "inline-flex items-center justify-center gap-6 h-36 px-12 rounded-small border border-border bg-surface text-text-primary text-[13px] font-medium hover:bg-background transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand";

// ─── Títol comú ─────────────────────────────────────────────────────────────

export function TitolSeleccio({ nom, sub, tipus }: { nom: string; sub: string; tipus: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">{tipus}</p>
      <h2 className="text-[18px] font-bold text-text-primary leading-tight truncate">{nom}</h2>
      <p className="text-[12px] text-text-secondary truncate">{sub}</p>
    </div>
  );
}

/** Dades bàsiques d'una selecció a partir de la geometria (per al títol i el full en mode «peek»). */
export function infoSeleccio(sel: Seleccio, index: IndexGeo, bcn: GeoBarcelona | null): { nom: string; sub: string; tipus: string } {
  if (sel.tipus === "municipi") {
    const m = index.municipi.get(sel.codi);
    if (!m) return { nom: sel.codi, sub: "", tipus: "Municipi" };
    return { nom: m.nom, sub: `${index.comarca.get(m.comarca)?.nom ?? ""} · ${nomVegueria(index.vegueria.get(m.vegueria)?.nom ?? "")} · ${habitants(m.pob)}`, tipus: "Municipi" };
  }
  if (sel.tipus === "comarca") {
    const c = index.comarca.get(sel.codi);
    return { nom: c?.nom ?? sel.codi, sub: c ? `Capital: ${c.capital} · ${plural(c.nMunicipis, "municipi", "municipis")} · ${habitants(c.pob)}` : "", tipus: "Comarca" };
  }
  if (sel.tipus === "vegueria") {
    const v = index.vegueria.get(sel.codi);
    return { nom: nomVegueria(v?.nom ?? sel.codi), sub: v ? `${plural(v.nMunicipis, "municipi", "municipis")} · ${habitants(v.pob)}` : "", tipus: "Vegueria" };
  }
  const codi = sel.codi.slice(-2);
  if (sel.tipus === "districte") return { nom: bcn?.districtes.find((d) => d.codi === codi)?.nom ?? `Districte ${codi}`, sub: "Barcelona", tipus: "Districte" };
  const b = bcn?.barris.find((x) => x.codi === codi);
  return { nom: b?.nom ?? `Barri ${codi}`, sub: `Barcelona · ${bcn?.districtes.find((d) => d.codi === b?.districte)?.nom ?? ""}`, tipus: "Barri" };
}

// ─── Àmbit (municipi, districte, barri) ──────────────────────────────────────

export function ResumAmbit({ sel, ...p }: PropsPanell & { sel: Seleccio }) {
  const info = infoSeleccio(sel, p.index, p.bcn);
  const f = p.files.get(sel.codi);
  const fitxa = useFitxaAmbit(sel.ambitId);
  const [editant, setEditant] = useState(false);
  const estat = f && f[1] >= 0 ? p.ctx.estats[f[1]] : null;
  const fora = f?.[20] === 1;
  const m = sel.tipus === "municipi" ? p.index.municipi.get(sel.codi) : null;
  const potEditar = !!fitxa.data?.potEditar && p.permisos?.atles === "EDIT";

  return (
    <div className="flex flex-col">
      <header className="px-16 pt-14 pb-12 pr-48 border-b border-border">
        <TitolSeleccio {...info} />
        <div className="mt-8 flex flex-wrap items-center gap-6">
          {f && !fora && <EstatImplantacioBadge estat={estat} manual={f[2] === 1} />}
          {f && <PrioritatBadge prioritat={PRIORITAT_DE_NUM[f[3]]} />}
          {f && f[14] > 0 && <SeveritatBadge severitat={f[15] === 3 ? "CRITICA" : f[15] === 2 ? "AVIS" : "INFO"}>{plural(f[14], "alerta", "alertes")}</SeveritatBadge>}
          {!f && p.dadesOk && <span className="text-[12px] text-text-tertiary">Sense dades d&apos;implantació</span>}
        </div>
        {fitxa.data?.implantacio?.actualitzat && <p className="mt-6 text-[11px] text-text-tertiary">Actualitzat {tempsRelatiu(fitxa.data.implantacio.actualitzat)}</p>}
        <div className="mt-12 flex flex-wrap gap-8">
          <Link href={`/atles/ambit/${encodeURIComponent(sel.ambitId)}`} className={btnPrimari}>
            Obre la fitxa <ArrowRight size={14} aria-hidden="true" />
          </Link>
          {potEditar && (
            <button type="button" onClick={() => setEditant(true)} className={btnSecundari}>
              <Pencil size={14} aria-hidden="true" /> Canvia l&apos;estat
            </button>
          )}
          <button type="button" onClick={() => p.onSelecciona(sel.ambitId, { vola: true })} className={`${btnSecundari} px-10`} aria-label="Centra al mapa" title="Centra al mapa">
            <Crosshair size={14} aria-hidden="true" />
          </button>
        </div>
        {m?.ine === INE_BARCELONA && (
          <div className="mt-10 flex flex-wrap gap-6" role="group" aria-label="Subvista de Barcelona">
            <button type="button" onClick={() => p.onEstat({ bcn: "districtes" })} aria-pressed={p.vistaBcn === "districtes"} className={`${btnSecundari} h-32 text-[12px]`}>
              Districtes
            </button>
            <button type="button" onClick={() => p.onEstat({ bcn: "barris" })} aria-pressed={p.vistaBcn === "barris"} className={`${btnSecundari} h-32 text-[12px]`}>
              Barris
            </button>
          </div>
        )}
      </header>

      {fora ? (
        <p className="px-16 py-14 text-[13px] text-text-secondary">Aquest àmbit és fora del teu abast territorial.</p>
      ) : (
        <>
          {/* Xifres instantànies (payload del mapa) */}
          {f && (
            <dl className="grid grid-cols-3 gap-px bg-border border-b border-border">
              <Xifra etiqueta="Regidors" valor={nombre(f[10])} sub={f[11] === 2 ? "Alcaldia" : f[11] === 1 ? "Al govern" : undefined} />
              <Xifra etiqueta="Joves" valor={f[12] === -1 ? "—" : textComptador(f[12])} />
              <Xifra etiqueta="Activitat" valor={f[16] < 0 ? "Mai" : f[16] === 0 ? "Avui" : `${f[16]} d`} sub={f[16] > 90 ? "Fa temps" : undefined} />
            </dl>
          )}
          <DetallFitxa fitxa={fitxa.data} carregant={fitxa.isLoading} error={fitxa.isError ? fitxa.error : null} onReintenta={() => fitxa.refetch()} fila={f} />
          {m && (
            <nav aria-label="Àmbits superiors" className="px-16 py-12 border-t border-border flex flex-col gap-2">
              <EnllacPare text={`Comarca: ${p.index.comarca.get(m.comarca)?.nom ?? ""}`} onClick={() => p.onSelecciona(`D${m.comarca}`, { vola: true })} />
              <EnllacPare text={`Vegueria: ${nomVegueria(p.index.vegueria.get(m.vegueria)?.nom ?? "")}`} onClick={() => p.onSelecciona(`V${m.vegueria}`, { vola: true })} />
            </nav>
          )}
          {(sel.tipus === "barri" || sel.tipus === "districte") && (
            <nav aria-label="Àmbits superiors" className="px-16 py-12 border-t border-border">
              <EnllacPare text="Barcelona (municipi)" onClick={() => p.onSelecciona(`M${INE_BARCELONA}`, { vola: true })} />
            </nav>
          )}
        </>
      )}
      {editant && <CanviEstatDialeg obert={editant} onTanca={() => setEditant(false)} ambitId={sel.ambitId} nom={info.nom} estats={p.ctx.estats} />}
    </div>
  );
}

function EnllacPare({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center justify-between gap-8 min-h-[32px] text-[13px] text-text-primary hover:text-brand text-left">
      {text} <ChevronRight size={14} className="text-text-tertiary" aria-hidden="true" />
    </button>
  );
}

function Xifra({ etiqueta, valor, sub }: { etiqueta: string; valor: string; sub?: string }) {
  return (
    <div className="bg-surface px-12 py-10">
      <dt className="text-[10px] font-bold uppercase tracking-[1.2px] text-text-tertiary">{etiqueta}</dt>
      <dd className="text-[16px] font-bold text-text-primary tabular-nums leading-tight mt-2">{valor}</dd>
      {sub && <dd className="text-[11px] text-text-secondary">{sub}</dd>}
    </div>
  );
}

function Seccio({ titol, icona: Icona, children }: { titol: string; icona: typeof Users; children: React.ReactNode }) {
  return (
    <section className="px-16 py-12 border-b border-border last:border-b-0">
      <Etiqueta as="h3" className="flex items-center gap-6 mb-8 text-[10px]">
        <Icona size={12} aria-hidden="true" className="text-text-tertiary" /> {titol}
      </Etiqueta>
      {children}
    </section>
  );
}

function DetallFitxa({ fitxa, carregant, error, onReintenta, fila }: { fitxa: AtlesFitxaAmbit | undefined; carregant: boolean; error: unknown; onReintenta: () => void; fila: AtlesMapaFila | undefined }) {
  if (carregant)
    return (
      <div className="px-16 py-14 flex flex-col gap-10" aria-busy="true" aria-label="Carregant la fitxa">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-6">
            <Skeleton className="h-[10px] w-[100px] motion-reduce:animate-none" />
            <Skeleton className="h-[14px] w-full motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    );
  if (error)
    return (
      <div className="px-16 py-12">
        <EstatError compacte titol="No s'ha pogut carregar el detall" error={error} onReintenta={onReintenta} />
      </div>
    );
  if (!fitxa) return null;
  const c = fitxa.candidatura;
  const organ = fitxa.organs[0] ?? null;
  const alertes = fitxa.alertes.filter((a) => !a.oculta);
  return (
    <div>
      {fitxa.implantacio?.resum && <p className="px-16 pt-12 text-[13px] text-text-primary">{fitxa.implantacio.resum}</p>}
      <Seccio titol="Candidatura" icona={Vote}>
        {c ? (
          <div className="flex flex-col gap-6">
            <p className="text-[13px] text-text-primary">
              {c.capDeLlista?.nom ? (
                <>
                  <span className="font-semibold">{c.capDeLlista.nom}</span>
                  <span className="text-text-secondary"> · cap de llista{c.capConfirmat ? " confirmat/da" : " per confirmar"}</span>
                </>
              ) : c.capDeLlista ? (
                <span className="text-text-secondary">Cap de llista designat (nom reservat)</span>
              ) : (
                <span className="text-text-secondary">Encara no hi ha cap de llista.</span>
              )}
            </p>
            <div className="flex items-center gap-8">
              <EstatCandidaturaBadge estat={c.estat} petita />
              {!c.paritatOk && c.titulars > 0 && <span className="text-[11px] font-semibold text-amber-800">Paritat pendent</span>}
            </div>
            <div className="flex items-center gap-8">
              <BarraProgres valor={c.titulars} max={Math.max(1, c.ple)} etiqueta="Completesa de la llista" textValor={`${c.titulars} de ${c.ple} titulars`} color={c.completa ? "bg-emerald-600" : "bg-brand"} />
              <span className="text-[11px] text-text-secondary tabular-nums whitespace-nowrap">
                {c.titulars}/{c.ple}
              </span>
            </div>
          </div>
        ) : (
          <p className="text-[13px] text-text-secondary">{fila && fila[4] > 0 ? "Cap de llista designat." : "Sense candidatura per a l'elecció activa."}</p>
        )}
      </Seccio>
      <Seccio titol="Organització" icona={Users}>
        {organ ? (
          <div className="flex flex-col gap-6">
            <p className="text-[13px] font-medium text-text-primary">{organ.nom}</p>
            <div className="flex flex-wrap items-center gap-6">
              <SalutOrganBadge salut={organ.salut} petita />
              <span className="text-[11px] text-text-secondary">{plural(organ.membres, "membre", "membres")}</span>
            </div>
            <BarraProgres valor={organ.pctObligatoris} etiqueta="Càrrecs obligatoris coberts" textValor={`${organ.pctObligatoris} % dels càrrecs obligatoris`} color="bg-teal-600" />
            {organ.vacantsObligatoris.length > 0 && <p className="text-[12px] text-amber-800">Vacants: {organ.vacantsObligatoris.join(", ")}</p>}
            {organ.mandatCaducat ? (
              <p className="text-[12px] text-red-800">Mandat caducat</p>
            ) : organ.diesFiMandat !== null && organ.diesFiMandat < 90 ? (
              <p className="text-[12px] text-amber-800">El mandat acaba d&apos;aquí a {dies(organ.diesFiMandat)}</p>
            ) : null}
          </div>
        ) : (
          <p className="text-[13px] text-text-secondary">Encara no hi ha comitè local.</p>
        )}
      </Seccio>
      {(fitxa.regidors.length > 0 || fitxa.espaiMunicipal) && (
        <Seccio titol="Institucional" icona={Building2}>
          {fitxa.regidors.length > 0 && (
            <ul className="text-[13px] text-text-primary flex flex-col gap-2">
              {fitxa.regidors.slice(0, 5).map((r) => (
                <li key={r.id}>
                  {r.nom}
                  <span className="text-text-secondary text-[12px]">
                    {" "}
                    · {r.tipusCarrec?.nom ?? "Regidor/a"}
                    {r.govern ? " · govern" : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {fitxa.espaiMunicipal && (
            <Link href={`/municipi/${fitxa.espaiMunicipal.slug}`} className="mt-6 inline-flex items-center gap-4 text-[12px] font-semibold text-brand hover:underline min-h-[28px]">
              Obre l&apos;espai municipal <ExternalLink size={12} aria-hidden="true" />
            </Link>
          )}
        </Seccio>
      )}
      {alertes.length > 0 && (
        <Seccio titol={`Alertes (${alertes.length})`} icona={Filter}>
          <ul className="flex flex-col gap-6">
            {alertes.slice(0, 4).map((a) => (
              <li key={a.clau} className="flex items-start gap-6">
                <SeveritatBadge severitat={a.severitat} petita />
                <span className="text-[12px] text-text-primary">{a.titol}</span>
              </li>
            ))}
          </ul>
          {alertes.length > 4 && <p className="mt-6 text-[11px] text-text-secondary">i {alertes.length - 4} més a la fitxa</p>}
        </Seccio>
      )}
    </div>
  );
}

// ─── Comarca o vegueria ─────────────────────────────────────────────────────

function estadistiques(ines: string[], p: Pick<PropsPanell, "files" | "ctx" | "index">) {
  let presencia = 0,
    caps = 0,
    comites = 0,
    regidors = 0,
    joves = 0,
    jovesEmm = 0,
    alertes = 0,
    ambDades = 0;
  const perEstat = new Map<number, number>();
  for (const ine of ines) {
    const f = p.files.get(ine);
    if (!f || f[20] === 1) continue;
    ambDades++;
    if (f[1] >= 0 && p.ctx.estats[f[1]]?.presencia) presencia++;
    perEstat.set(f[1], (perEstat.get(f[1]) ?? 0) + 1);
    if (f[4] > 0) caps++;
    if (f[8] >= 2) comites++;
    regidors += Math.max(0, f[10]);
    if (f[12] > 0) joves += f[12];
    if (f[12] === -2) jovesEmm++;
    alertes += f[14];
  }
  return { presencia, caps, comites, regidors, joves, jovesEmm, alertes, ambDades, perEstat };
}

function DistribucioEstats({ perEstat, total, ctx }: { perEstat: Map<number, number>; total: number; ctx: ContextCapa }) {
  if (!ctx.estats.length || total === 0) return null;
  const files = ctx.estats.map((e, i) => ({ e, n: perEstat.get(i) ?? 0 })).filter((x) => x.n > 0);
  return (
    <div>
      <div className="flex h-[10px] rounded-pill overflow-hidden bg-border" role="img" aria-label={`Distribució per estat: ${files.map((x) => `${x.e.nom} ${x.n}`).join(", ")}`}>
        {files.map((x) => (
          <span key={x.e.clau} style={{ width: `${(x.n / total) * 100}%`, backgroundColor: x.e.color }} className="h-full border-r border-surface last:border-r-0" />
        ))}
      </div>
      <ul className="mt-8 grid grid-cols-1 gap-2">
        {files
          .slice()
          .reverse()
          .map((x) => (
            <li key={x.e.clau} className="flex items-center gap-6 text-[12px] text-text-primary">
              <PuntColor color={x.e.color} />
              <span className="flex-1 truncate">{x.e.nom}</span>
              <span className="tabular-nums text-text-secondary">{nombre(x.n)}</span>
            </li>
          ))}
      </ul>
    </div>
  );
}

export function ResumGrup({ sel, ...p }: PropsPanell & { sel: Seleccio }) {
  const info = infoSeleccio(sel, p.index, p.bcn);
  const ines = useMemo(() => (sel.tipus === "comarca" ? p.index.perComarca.get(sel.codi) : p.index.perVegueria.get(sel.codi)) ?? [], [sel, p.index]);
  const s = estadistiques(ines, p);
  const top = useMemo(
    () =>
      ines
        .map((ine) => ({ ine, f: p.files.get(ine), m: p.index.municipi.get(ine)! }))
        .filter((x) => x.f && x.f[20] !== 1)
        .sort((a, b) => b.f![1] - a.f![1] || (b.m.pob ?? 0) - (a.m.pob ?? 0))
        .slice(0, 8),
    [ines, p.files, p.index]
  );
  const n = ines.length;
  return (
    <div className="flex flex-col">
      <header className="px-16 pt-14 pb-12 pr-48 border-b border-border">
        <TitolSeleccio {...info} />
        <div className="mt-12 flex flex-wrap gap-8">
          <Link href={`/atles/ambit/${sel.ambitId}`} className={btnPrimari}>
            Obre la fitxa <ArrowRight size={14} aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={() => p.onEstat({ nivell: "municipi", sel: null, filtres: sel.tipus === "comarca" ? { com: sel.codi, veg: null } : { veg: sel.codi, com: null } })}
            className={btnSecundari}
          >
            <Filter size={14} aria-hidden="true" /> Filtra el mapa
          </button>
        </div>
      </header>
      {!p.dadesOk ? (
        <p className="px-16 py-14 text-[13px] text-text-secondary">{p.carregantDades ? "Carregant les dades…" : "Les dades d'implantació no estan disponibles ara mateix."}</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-px bg-border border-b border-border">
            <Xifra etiqueta="Amb presència" valor={`${nombre(s.presencia)} / ${nombre(n)}`} sub={percentatge(n ? (s.presencia / n) * 100 : 0)} />
            <Xifra etiqueta="Caps de llista" valor={nombre(s.caps)} />
            <Xifra etiqueta="Comitès" valor={nombre(s.comites)} />
            <Xifra etiqueta="Regidors" valor={nombre(s.regidors)} />
            <Xifra etiqueta="Militants joves" valor={s.jovesEmm ? `≥ ${nombre(s.joves)}` : nombre(s.joves)} sub={s.jovesEmm ? `${s.jovesEmm} municipis emmascarats` : undefined} />
            <Xifra etiqueta="Alertes" valor={nombre(s.alertes)} />
          </dl>
          <section className="px-16 py-12 border-b border-border">
            <Etiqueta as="h3" className="mb-8 text-[10px]">
              Municipis per estat
            </Etiqueta>
            <DistribucioEstats perEstat={s.perEstat} total={s.ambDades} ctx={p.ctx} />
          </section>
          <section className="px-16 py-12">
            <Etiqueta as="h3" className="mb-6 text-[10px]">
              Més avançats
            </Etiqueta>
            <LlistaMunicipis items={top.map((x) => ({ ine: x.ine, nom: x.m.nom, f: x.f! }))} ctx={p.ctx} onSelecciona={p.onSelecciona} />
          </section>
        </>
      )}
    </div>
  );
}

function LlistaMunicipis({ items, ctx, onSelecciona, extra, buit = "Cap municipi." }: { items: Array<{ ine: string; nom: string; f: AtlesMapaFila; detall?: string }>; ctx: ContextCapa; onSelecciona: PropsPanell["onSelecciona"]; extra?: (f: AtlesMapaFila) => string; buit?: string }) {
  if (!items.length) return <p className="text-[12px] text-text-secondary">{buit}</p>;
  return (
    <ul className="flex flex-col">
      {items.map(({ ine, nom, f, detall }) => {
        const e = f[1] >= 0 ? ctx.estats[f[1]] : null;
        return (
          <li key={ine}>
            <button type="button" onClick={() => onSelecciona(`M${ine}`, { vola: true })} className="w-full flex items-center gap-8 min-h-[34px] py-4 text-left hover:bg-background rounded-small -mx-4 px-4">
              <PuntColor color={e?.color ?? "#E8EDF3"} />
              <span className="flex-1 min-w-0">
                <span className="block text-[13px] text-text-primary truncate">{nom}</span>
                {(detall || extra) && <span className="block text-[11px] text-text-secondary truncate">{detall ?? extra?.(f)}</span>}
              </span>
              <span className="text-[11px] text-text-secondary truncate max-w-[120px]">{e?.nom ?? "Sense dades"}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ─── Sense selecció: resum del filtre ────────────────────────────────────────

export function ResumFiltre({ nFiltres, ...p }: PropsPanell & { nFiltres: number }) {
  const ines = useMemo(() => Array.from(p.model.clausVisibles), [p.model]);
  const s = estadistiques(ines, p);
  const comarques = useMemo(() => {
    const per = new Map<string, { n: number; pres: number }>();
    for (const ine of ines) {
      const m = p.index.municipi.get(ine);
      const f = p.files.get(ine);
      if (!m || !f || f[20] === 1) continue;
      const x = per.get(m.comarca) ?? { n: 0, pres: 0 };
      x.n++;
      if (f[1] >= 0 && p.ctx.estats[f[1]]?.presencia) x.pres++;
      per.set(m.comarca, x);
    }
    return Array.from(per.entries())
      .map(([codi, x]) => ({ codi, nom: p.index.comarca.get(codi)?.nom ?? codi, ...x, pct: x.n ? (x.pres / x.n) * 100 : 0 }))
      .filter((x) => x.pres > 0)
      .sort((a, b) => b.pct - a.pct || b.pres - a.pres)
      .slice(0, 6);
  }, [ines, p.files, p.index, p.ctx]);
  const forats = useMemo(
    () =>
      ines
        .map((ine) => ({ ine, f: p.files.get(ine), m: p.index.municipi.get(ine)! }))
        .filter((x) => x.f && x.f[20] !== 1 && x.f[3] === 1 && x.f[4] === 0)
        .sort((a, b) => (b.m.pob ?? 0) - (a.m.pob ?? 0))
        .slice(0, 5),
    [ines, p.files, p.index]
  );
  const radar = useMemo(
    () =>
      ines
        .map((ine) => ({ ine, f: p.files.get(ine), m: p.index.municipi.get(ine)! }))
        .filter((x) => x.f && x.f[20] !== 1 && !(x.f[1] >= 0 && p.ctx.estats[x.f[1]]?.presencia) && x.f[18] > 0)
        .sort((a, b) => b.f![18] - a.f![18])
        .slice(0, 5),
    [ines, p.files, p.index, p.ctx]
  );
  const total = p.model.total;

  return (
    <div className="flex flex-col">
      <header className="px-16 pt-14 pb-12 border-b border-border">
        <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">{nFiltres ? "Resum del filtre" : "Resum"}</p>
        <h2 className="text-[16px] font-bold text-text-primary">
          Mostrant {nombre(p.model.visibles)} de {nombre(total)} municipis
        </h2>
        <p className="text-[12px] text-text-secondary mt-2">Fes clic a un municipi del mapa per veure&apos;n el detall.</p>
      </header>
      {p.model.visibles === 0 ? (
        <EstatBuit
          icona={Filter}
          titol="Cap municipi coincideix amb els filtres"
          accio={
            <button type="button" onClick={() => p.onEstat({ filtres: FILTRES_BUITS, iso: null })} className={btnSecundari}>
              Neteja els filtres
            </button>
          }
        />
      ) : !p.dadesOk ? (
        <p className="px-16 py-14 text-[13px] text-text-secondary">{p.carregantDades ? "Carregant les dades d'implantació…" : "Les dades d'implantació no estan disponibles ara mateix. El mapa i el cercador continuen funcionant."}</p>
      ) : s.presencia === 0 && s.caps === 0 && s.comites === 0 && nFiltres === 0 ? (
        <EstatBuit
          icona={Upload}
          titol="Encara no hi ha dades d'implantació"
          text="Importa un fitxer amb els estats, els contactes o els recomptes, o obre la fitxa d'un municipi per començar."
          accio={
            <div className="flex flex-wrap justify-center gap-8">
              {p.permisos?.importar && (
                <Link href="/atles/importacio" className={btnPrimari}>
                  <Upload size={14} aria-hidden="true" /> Importa un fitxer
                </Link>
              )}
              <Link href="/atles/taula" className={btnSecundari}>
                <Table2 size={14} aria-hidden="true" /> Obre la taula
              </Link>
            </div>
          }
        />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-px bg-border border-b border-border">
            <Xifra etiqueta="Amb presència" valor={nombre(s.presencia)} sub={percentatge(ines.length ? (s.presencia / ines.length) * 100 : 0)} />
            <Xifra etiqueta="Caps de llista" valor={nombre(s.caps)} />
            <Xifra etiqueta="Comitès" valor={nombre(s.comites)} />
            <Xifra etiqueta="Alertes" valor={nombre(s.alertes)} />
          </dl>
          <section className="px-16 py-12 border-b border-border">
            <Etiqueta as="h3" className="mb-8 text-[10px]">
              Municipis per estat
            </Etiqueta>
            <DistribucioEstats perEstat={s.perEstat} total={s.ambDades} ctx={p.ctx} />
          </section>
          {comarques.length > 0 && (
            <section className="px-16 py-12 border-b border-border">
              <Etiqueta as="h3" className="mb-8 text-[10px]">
                Comarques amb més presència
              </Etiqueta>
              <ul className="flex flex-col gap-6">
                {comarques.map((c) => (
                  <li key={c.codi}>
                    <button type="button" onClick={() => p.onSelecciona(`D${c.codi}`, { vola: true })} className="w-full text-left group">
                      <span className="flex items-baseline justify-between gap-8 text-[12px]">
                        <span className="text-text-primary group-hover:text-brand truncate">{c.nom}</span>
                        <span className="text-text-secondary tabular-nums">
                          {c.pres}/{c.n}
                        </span>
                      </span>
                      <BarraProgres valor={c.pct} etiqueta={`Presència a ${c.nom}`} textValor={`${c.pres} de ${c.n} municipis`} alcada="h-[4px]" className="mt-2" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="px-16 py-12 border-b border-border">
            <Etiqueta as="h3" className="mb-6 text-[10px]">
              Prioritaris sense cap de llista
            </Etiqueta>
            <LlistaMunicipis items={forats.map((x) => ({ ine: x.ine, nom: x.m.nom, f: x.f!, detall: habitants(x.m.pob) }))} ctx={p.ctx} onSelecciona={p.onSelecciona} buit="Cap municipi de prioritat alta sense cap de llista." />
          </section>
          {radar.length > 0 && (
            <section className="px-16 py-12">
              <Etiqueta as="h3" className="mb-6 text-[10px]">
                Radar d&apos;oportunitat
              </Etiqueta>
              <LlistaMunicipis items={radar.map((x) => ({ ine: x.ine, nom: x.m.nom, f: x.f!, detall: `Puntuació ${Math.round(x.f![18])}/100 · ${habitants(x.m.pob)}` }))} ctx={p.ctx} onSelecciona={p.onSelecciona} />
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** Resum curt (una línia) per al full inferior plegat. */
export function ResumCurt({ sel, ...p }: PropsPanell & { sel: Seleccio | null }) {
  if (!sel)
    return (
      <div>
        <p className="text-[14px] font-semibold text-text-primary">
          Mostrant {nombre(p.model.visibles)} de {nombre(p.model.total)} municipis
        </p>
        <p className="text-[12px] text-text-secondary">Toca un municipi o llisca amunt per veure el resum.</p>
      </div>
    );
  const info = infoSeleccio(sel, p.index, p.bcn);
  const f = p.files.get(sel.codi);
  const estat = f && f[1] >= 0 ? p.ctx.estats[f[1]] : null;
  return (
    <div className="flex items-center gap-10">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-bold text-text-primary truncate">{info.nom}</p>
        <p className="text-[12px] text-text-secondary truncate">{info.sub}</p>
      </div>
      {f && (sel.tipus === "municipi" || sel.tipus === "barri" || sel.tipus === "districte") && <EstatImplantacioBadge estat={estat} petita />}
    </div>
  );
}
