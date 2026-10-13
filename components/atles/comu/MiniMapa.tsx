"use client";

/**
 * MiniMapa — SVG estàtic retallat a un àmbit (vegueria, comarca/demarcació, municipi,
 * Barcelona amb districtes o barris). Per a les fitxes i informes.
 *
 *   <MiniMapa ambitId="D24" capa="estat" />                 // Osona, acolorida per estat
 *   <MiniMapa ambitId="V07" onSelecciona={(id) => …} />     // clic a un municipi
 *   <MiniMapa ambitId="DBCN" capa="cap" />                  // Barcelona per barris
 *
 * Els municipis de fora de l'àmbit es pinten atenuats com a context. Per defecte, en
 * fer clic a un municipi es navega a la seva fitxa (/atles/ambit/M…).
 */

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Map as MapIcon } from "lucide-react";
import type { AtlesMapaFila } from "@/lib/atles-contracte";
import type { Bbox } from "@/lib/atles-geo";
import { COLOR_BASE, COLOR_FORA, contextDeMapa, defCapa, NEUTRE, type CapaId } from "./capes";
import { useGeometria, useGeometriaBarcelona, useMapaDades } from "./consultes";
import { ampliaBbox, INE_BARCELONA, type GeoMunicipi } from "./geometria";
import { fillClasse, PatronsSvg } from "./PatronsSvg";
import { Skeleton } from "@/components/ui/Skeleton";

export interface MiniMapaProps {
  /** Àmbit a centrar: "CAT", "V07", "D24", "DBCN", "M08298", "M08019-D01", "M08019-B07" */
  ambitId: string;
  /** Capa per acolorir els municipis de l'àmbit (per defecte, color uniforme) */
  capa?: CapaId;
  /** Barcelona: districtes o barris (per defecte, barris si l'àmbit és un barri o DBCN) */
  vistaBcn?: "districtes" | "barris";
  /** Clic a una unitat. Si no s'indica, navega a la fitxa. `false` = no interactiu */
  onSelecciona?: ((ambitId: string) => void) | false;
  /** Àmbits ressaltats (contorn fosc) */
  ressalta?: string[];
  /** Classe d'alçada (Tailwind). Per defecte h-[220px] */
  className?: string;
  /** Mostra l'enllaç "Obre al mapa" */
  enllacMapa?: boolean;
  /** Nom accessible */
  etiqueta?: string;
}

interface Unitat {
  id: string;
  clau: string;
  nom: string;
  d: string;
  dins: boolean;
}

export function MiniMapa({ ambitId, capa = "base", vistaBcn, onSelecciona, ressalta, className = "h-[220px]", enllacMapa, etiqueta }: MiniMapaProps) {
  const router = useRouter();
  const { data: geo, index, isError, refetch } = useGeometria();
  const esBcn = ambitId === "DBCN" || ambitId.startsWith(`M${INE_BARCELONA}`);
  const bcnQ = useGeometriaBarcelona(esBcn);
  const mapa = useMapaDades();
  const [hover, setHover] = useState<string | null>(null);
  const def = defCapa(capa);
  const ctx = useMemo(() => contextDeMapa(mapa.data), [mapa.data]);
  const files = useMemo(() => {
    const m = new Map<string, AtlesMapaFila>();
    for (const f of mapa.data?.files ?? []) m.set(f[0], f);
    return m;
  }, [mapa.data]);
  const classes = useMemo(() => def.classes(ctx), [def, ctx]);

  const model = useMemo(() => {
    if (!geo || !index) return null;
    const bcn = bcnQ.data;
    // Barcelona: districtes o barris dins el contorn del municipi
    if (esBcn && bcn) {
      const f = bcn.factor;
      const vista = vistaBcn ?? (/-D\d{2}$/.test(ambitId) ? "districtes" : "barris");
      const llista = vista === "districtes" ? bcn.districtes : bcn.barris;
      const focusCodi = ambitId.match(/-[DB](\d{2})$/)?.[1] ?? null;
      const esDistricte = /-D\d{2}$/.test(ambitId);
      const unitats: Unitat[] = llista.map((u) => {
        const id = vista === "districtes" ? `M${INE_BARCELONA}-D${u.codi}` : `M${INE_BARCELONA}-B${u.codi}`;
        const districte = "districte" in u ? (u as { districte: string }).districte : u.codi;
        const dins = !focusCodi || (esDistricte ? districte === focusCodi : u.codi === focusCodi);
        return { id, clau: id.slice(1), nom: u.nom, d: u.d, dins };
      });
      let bb: Bbox;
      const sel = focusCodi ? llista.filter((u) => (esDistricte ? ("districte" in u ? (u as { districte: string }).districte : u.codi) === focusCodi : u.codi === focusCodi)) : llista;
      bb = sel.reduce<Bbox>((a, u) => [Math.min(a[0], u.bb[0]), Math.min(a[1], u.bb[1]), Math.max(a[2], u.bb[2]), Math.max(a[3], u.bb[3])], [Infinity, Infinity, -Infinity, -Infinity]);
      if (!Number.isFinite(bb[0])) bb = index.municipi.get(INE_BARCELONA)!.bb.map((v) => v * f) as Bbox;
      return { bcn: true as const, unitats, vb: ampliaBbox(bb, 0.1, 200), malla: vista === "districtes" ? bcn.malles.districtes : bcn.malles.barris };
    }
    // Municipis de l'àmbit
    let dins: (m: GeoMunicipi) => boolean;
    let bb: Bbox | null = null;
    let m: RegExpMatchArray | null;
    if (ambitId === "CAT") {
      dins = () => true;
      bb = [geo.viewBox[0], geo.viewBox[1], geo.viewBox[2], geo.viewBox[3]];
    } else if ((m = ambitId.match(/^V(\d{2})$/))) {
      const codi = m[1];
      dins = (x) => x.vegueria === codi;
      bb = index.vegueria.get(codi)?.bb ?? null;
    } else if ((m = ambitId.match(/^D(\d{2})$/))) {
      const codi = m[1];
      dins = (x) => x.comarca === codi && !(codi === "13" && x.ine === INE_BARCELONA);
      bb = index.comarca.get(codi)?.bb ?? null;
    } else if ((m = ambitId.match(/^M(\d{5})$/))) {
      const ine = m[1];
      dins = (x) => x.ine === ine;
      const mb = index.municipi.get(ine)?.bb;
      bb = mb ? ampliaBbox(mb, 2.2, 60) : null;
    } else {
      dins = () => false;
    }
    if (!bb) return null;
    const vb = ampliaBbox(bb, 0.08, 40);
    const unitats: Unitat[] = [];
    for (const x of geo.municipis) {
      if (x.bb[2] < vb[0] || x.bb[0] > vb[2] || x.bb[3] < vb[1] || x.bb[1] > vb[3]) continue;
      unitats.push({ id: `M${x.ine}`, clau: x.ine, nom: x.nom, d: x.d, dins: dins(x) });
    }
    return { bcn: false as const, unitats, vb, malla: geo.malles.comarques };
  }, [geo, index, bcnQ.data, esBcn, ambitId, vistaBcn]);

  if (isError)
    return (
      <div className={`${className} rounded-card border border-border bg-background flex flex-col items-center justify-center gap-6 text-[12px] text-text-secondary`}>
        No s&apos;ha pogut carregar el mapa.
        <button type="button" className="font-semibold text-brand underline min-h-[32px]" onClick={() => refetch()}>
          Torna-ho a provar
        </button>
      </div>
    );
  if (!model) return <Skeleton className={`${className} w-full rounded-card motion-reduce:animate-none`} />;

  const prefix = `mm-${ambitId}-${capa}`;
  const [x0, y0, x1, y1] = model.vb;
  const interactiu = onSelecciona !== false;
  const ressaltats = new Set(ressalta ?? []);
  const fillDe = (u: Unitat) => {
    if (!u.dins) return COLOR_FORA;
    if (capa === "base") return COLOR_BASE;
    const f = files.get(u.clau);
    if (!f) return NEUTRE;
    if (f[20] === 1) return COLOR_FORA;
    const i = def.classifica(f, ctx);
    return fillClasse(prefix, classes[i], NEUTRE);
  };
  const nomHover = hover ? model.unitats.find((u) => u.id === hover)?.nom : null;

  return (
    <div className={`relative ${className} rounded-card border border-border bg-background overflow-hidden`}>
      <svg
        viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`}
        className="w-full h-full"
        role="img"
        aria-label={etiqueta ?? `Mapa de situació${capa !== "base" ? ` (${def.nom})` : ""}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <PatronsSvg prefix={prefix} classes={classes} mida={(x1 - x0) / 60} />
        <g
          onPointerLeave={() => setHover(null)}
          onClick={(e) => {
            if (!interactiu) return;
            const id = (e.target as Element).getAttribute?.("data-id");
            if (!id) return;
            if (onSelecciona) onSelecciona(id);
            else router.push(`/atles/ambit/${encodeURIComponent(id)}`);
          }}
        >
          {model.unitats.map((u) => (
            <path
              key={u.id}
              d={u.d}
              data-id={u.dins ? u.id : undefined}
              fill={fillDe(u)}
              fillRule="evenodd"
              stroke="#FFFFFF"
              strokeWidth={0.6}
              vectorEffect="non-scaling-stroke"
              className={u.dins && interactiu ? "cursor-pointer hover:opacity-80" : undefined}
              onPointerEnter={u.dins ? () => setHover(u.id) : undefined}
            >
              <title>{u.nom}</title>
            </path>
          ))}
        </g>
        <path d={model.malla} fill="none" stroke="#6B7A8D" strokeOpacity={0.55} strokeWidth={0.8} vectorEffect="non-scaling-stroke" pointerEvents="none" />
        {model.unitats
          .filter((u) => ressaltats.has(u.id) || u.id === hover)
          .map((u) => (
            <path key={`r-${u.id}`} d={u.d} fill="none" stroke="#0D1B2A" strokeWidth={1.6} vectorEffect="non-scaling-stroke" pointerEvents="none" />
          ))}
      </svg>
      {nomHover && (
        <div className="pointer-events-none absolute left-8 top-8 rounded-small bg-surface/95 shadow-card-md px-8 py-4 text-[12px] font-semibold text-text-primary">{nomHover}</div>
      )}
      {enllacMapa && (
        <Link
          href={`/atles?sel=${encodeURIComponent(ambitId === "CAT" ? "" : ambitId)}${capa !== "base" ? `&capa=${capa}` : ""}`}
          className="absolute right-8 bottom-8 inline-flex items-center gap-4 rounded-small bg-surface/95 border border-border px-8 py-4 text-[12px] font-semibold text-brand hover:bg-brand-light min-h-[32px]"
        >
          <MapIcon size={12} aria-hidden="true" /> Obre al mapa
        </Link>
      )}
    </div>
  );
}
