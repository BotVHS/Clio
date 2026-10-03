/**
 * Fitxa del regidor/a en PDF — peces pròpies (xifres, referències als plens,
 * notes buides, avís de l'IA). La resta ve de l'informe del ple.
 */

import type { ReactNode } from "react";
import { Link, Text, View } from "@react-pdf/renderer";
import type { RefMoment } from "../municipi-regidor-fitxa";
import { enllacVideo } from "../informe-ple/dades";
import { C, s, type Estil } from "../informe-ple/estils";
import { Fila, SubTitol } from "../informe-ple/peces";
import { marca, type Resolutor } from "../informe-ple/util";
import { dataPle, refsUniques, type InformeRegidorDades, type InformeRegidorPle } from "./dades";

/** Context compartit per totes les seccions */
export interface Ctx {
  d: InformeRegidorDades;
  r: Resolutor;
  ple: (id: string | null | undefined) => InformeRegidorPle | undefined;
}

export interface PropsSeccio {
  c: Ctx;
  num: string;
  primera?: boolean;
}

export function crearCtx(d: InformeRegidorDades, r: Resolutor): Ctx {
  const plens = new Map(d.plens.map((p) => [p.id, p]));
  return { d, r, ple: (id) => (id ? plens.get(id) : undefined) };
}

// ─── Xifres ──────────────────────────────────────────────────────────────────

export interface Xifra {
  valor: string;
  etiqueta: string;
  detall?: string;
  /** Destaca el valor (p. ex. trencaments de disciplina > 0) */
  alerta?: boolean;
}

/** Rajoles de xifres (4 per fila) amb filet superior, com «la sessió en xifres» */
export function Xifres({ items, columnes = 4, style }: { items: Xifra[]; columnes?: number; style?: Estil }) {
  const files: Xifra[][] = [];
  for (let i = 0; i < items.length; i += columnes) files.push(items.slice(i, i + columnes));
  return (
    <View style={style ?? {}} wrap={false}>
      {files.map((fila, fi) => (
        <View key={fi} style={{ flexDirection: "row", marginTop: fi ? 10 : 0 }}>
          {Array.from({ length: columnes }, (_, i) => fila[i]).map((x, i) => (
            <View key={i} style={{ flex: 1, marginLeft: i ? 12 : 0, borderTopWidth: x ? 0.8 : 0, borderTopColor: x?.alerta ? C.blau : C.tinta, paddingTop: 6 }}>
              {x ? (
                <>
                  <Text style={{ fontFamily: "Serif", fontWeight: 300, fontSize: 21, lineHeight: 1.1, color: C.blau }}>{x.valor}</Text>
                  <Text style={[s.etiqueta, { marginTop: 3, lineHeight: 1.3 }]}>{x.etiqueta}</Text>
                  {x.detall ? <Text style={{ fontFamily: "Serif", fontStyle: "italic", fontSize: 8, lineHeight: 1.3, color: C.gris, marginTop: 1 }}>{x.detall}</Text> : null}
                </>
              ) : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

// ─── Referències als plens ───────────────────────────────────────────────────

/** «28/10/2024 · 0:38:49» enllaçat al moment del vídeo */
export function RefPle({ c, refm, mida = 6.8, ambData = true }: { c: Ctx; refm: RefMoment; mida?: number; ambData?: boolean }) {
  const p = c.ple(refm.pleId);
  if (!p) return null;
  const text = [ambData ? dataPle(p) : null, refm.inici != null ? marca(refm.inici) : null].filter(Boolean).join(" · ");
  return (
    <Link src={enllacVideo(p.videoUrl, refm.inici)} style={{ fontFamily: "Sans", fontWeight: 500, fontSize: mida, color: C.blau, textDecoration: "none", letterSpacing: 0.2 }}>
      {text}
    </Link>
  );
}

/** Llista en línia de referències: «Evidències: 28/10/2024 · 0:38:49   3/2/2025 · 1:02:11» */
export function Refs({ c, refs, etiqueta = "Evidències", max = 4, style }: { c: Ctx; refs: RefMoment[]; etiqueta?: string; max?: number; style?: Estil }) {
  const u = refsUniques(
    refs.filter((x) => c.ple(x.pleId)),
    max,
  );
  if (!u.length) return null;
  return (
    <View style={[{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginTop: 3 }, style ?? {}]}>
      {etiqueta ? <Text style={[s.etiqueta, { fontSize: 5.8, marginRight: 6 }]}>{etiqueta}</Text> : null}
      {u.map((x, i) => (
        <View key={i} style={{ marginRight: 9 }}>
          <RefPle c={c} refm={x} />
        </View>
      ))}
    </View>
  );
}

/** Marca del marge per a un element d'un ple concret: data a sobre i hora a sota */
export function MargePle({ c, refm }: { c: Ctx; refm: RefMoment }) {
  const p = c.ple(refm.pleId);
  if (!p) return null;
  return (
    <View>
      <Text style={[s.meta, { fontSize: 6.8, lineHeight: 1.25, color: C.gris }]}>{dataPle(p)}</Text>
      {refm.inici != null ? (
        <Text style={[s.temps, { lineHeight: 1.25 }]}>
          <Link src={enllacVideo(p.videoUrl, refm.inici)} style={s.temps}>
            {marca(refm.inici)}
          </Link>
        </Text>
      ) : null}
    </View>
  );
}

// ─── Llistes amb capçalera ───────────────────────────────────────────────────

/**
 * Subtítol (i capçalera de taula opcional) enganxat al primer element perquè
 * mai quedi sol al peu d'una pàgina; la resta d'elements flueixen.
 */
export function Llistat<T>({
  titol,
  nota,
  cap,
  items,
  render,
}: {
  titol: string;
  nota?: string;
  cap?: ReactNode;
  items: T[];
  render: (x: T, i: number) => ReactNode;
}) {
  if (!items.length) return null;
  return (
    <View>
      <View wrap={false}>
        <SubTitol text={titol} nota={nota} />
        {cap}
        {render(items[0], 0)}
      </View>
      {items.slice(1).map((x, i) => render(x, i + 1))}
    </View>
  );
}

// ─── Notes ───────────────────────────────────────────────────────────────────

/** Nota d'una línia quan no hi ha dades */
export function Buit({ text, columna = true }: { text: string; columna?: boolean }) {
  const t = <Text style={[s.cosPetit, { fontStyle: "italic", color: C.gris }]}>{text}</Text>;
  return columna ? <Fila>{t}</Fila> : t;
}

/** Avís destacat (fons paper i filet blau al marge esquerre) */
export function Avis({ titol, children, style }: { titol?: string; children: ReactNode; style?: Estil }) {
  return (
    <View style={[{ backgroundColor: C.paper, borderLeftWidth: 2, borderLeftColor: C.blau, paddingVertical: 8, paddingHorizontal: 11 }, style ?? {}]} wrap={false}>
      {titol ? <Text style={[s.etiquetaBlau, { marginBottom: 3 }]}>{titol}</Text> : null}
      {children}
    </View>
  );
}

/** «i 12 més» al peu d'una llista retallada */
export function IMes({ total, mostrats, que }: { total: number; mostrats: number; que: string }) {
  if (total <= mostrats) return null;
  return (
    <Fila style={{ marginTop: 6 }}>
      <Text style={[s.meta, { fontStyle: "italic" }]}>{`I ${total - mostrats} ${que} més. La llista completa és a la fitxa del regidor a Clio.`}</Text>
    </Fila>
  );
}

/** Etiqueta a dues línies per al marge */
export function EtiquetaMarge({ linies, blau = false }: { linies: string[]; blau?: boolean }) {
  return (
    <View>
      {linies.map((l) => (
        <Text key={l} style={blau ? s.etiquetaBlau : s.etiqueta}>
          {l}
        </Text>
      ))}
    </View>
  );
}
