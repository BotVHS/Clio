/**
 * Informes PDF (v2) — peces de composició reutilitzables.
 *
 * Capçalera i peu corrents amb context dinàmic (secció o punt de la pàgina),
 * capçaleres de part i de secció, índex amb números de pàgina, xips de to i de
 * grup, requadres («Què dir», «Què preguntar», «Riscos»...), rails de color,
 * taules amb zebra i xifres alineades, rajoles de KPI i indicadors de nivell.
 *
 * Paginació en dues passades: el render fa una primera passada que registra a
 * quina pàgina cau cada `Marcador` i una segona que ja pot escriure els números
 * de pàgina a l'índex i a les capçaleres. Vegeu `renderAmbPaginacio`.
 */

import type { ReactElement, ReactNode } from "react";
import { Link, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { AMPLE, C, MX, TONS, ZEBRA, v2, type Estil, type NomTo, type To } from "./estils";
import { Icona, type NomIcona } from "./icones";

// ─── Paginació en dues passades ──────────────────────────────────────────────

/** Mapa clau → pàgina. A la primera passada és buit i es va omplint. */
export interface Paginacio {
  pagina: (clau: string) => number | undefined;
  registra: (clau: string, pagina: number) => void;
  /** Darrer marcador (d'una llista ordenada) que comença en o abans de `pagina` */
  actiu: (claus: string[], pagina: number) => string | undefined;
}

export function novaPaginacio(mapa: Map<string, number>, registrant: boolean): Paginacio {
  return {
    pagina: (k) => mapa.get(k),
    registra: (k, p) => {
      if (registrant) mapa.set(k, p);
    },
    actiu: (claus, p) => {
      let millor: string | undefined;
      for (const k of claus) {
        const pk = mapa.get(k);
        if (pk != null && pk <= p) millor = k;
      }
      return millor;
    },
  };
}

/**
 * Renderitza dues vegades: la primera només per saber la pàgina de cada
 * marcador; la segona ja amb l'índex i les capçaleres complets. L'arbre és
 * idèntic a les dues passades (els números de pàgina tenen amplada fixa), de
 * manera que la paginació no canvia entre l'una i l'altra.
 */
export async function renderAmbPaginacio(doc: (p: Paginacio) => ReactElement): Promise<Buffer> {
  const mapa = new Map<string, number>();
  await renderToBuffer(doc(novaPaginacio(mapa, true)));
  return renderToBuffer(doc(novaPaginacio(mapa, false)));
}

/** Registra la pàgina on cau. Posa'l DINS d'un bloc que no es parteix (wrap={false}). */
export function Marcador({ clau, p }: { clau: string; p: Paginacio }) {
  return (
    <Text
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        fontSize: 1,
        color: C.blanc,
      }}
      render={({ pageNumber }) => {
        p.registra(clau, pageNumber);
        return " ";
      }}
    />
  );
}

/**
 * Germà buit d'alçada 0. react-pdf només avança a la pàgina següent un bloc
 * que no es pot partir (wrap={false}) si té algun germà al davant; sense això,
 * el primer bloc d'un contenidor que no hi cap es comprimeix i se superposa.
 */
export function Avanc({ presencia }: { presencia?: number } = {}) {
  return <View style={{ height: 0 }} minPresenceAhead={presencia} />;
}

// ─── Capçalera i peu corrents ────────────────────────────────────────────────

/**
 * Capçalera i peu fixos de les pàgines interiors.
 *   Dalt: «CLIO | {document}» · {context de la pàgina}, sobre un filet amb una pestanya blava.
 *   Baix: {peu} · Confidencial · ús intern · «Pàgina n de N».
 * `context` rep el número de pàgina (p. ex. per dir en quin punt de l'ordre del dia som).
 */
export function CapcaleraPeuV2({ document, context, peu }: { document: string; context: (pagina: number) => string; peu: string }) {
  const lbl: Estil = {
    fontFamily: "Sans",
    fontSize: 6.6,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: C.gris,
  };
  return (
    <>
      <View style={{ position: "absolute", top: 30, left: MX, right: MX }} fixed>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "flex-end",
            paddingBottom: 6,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              maxWidth: AMPLE * 0.36,
            }}
          >
            <Text
              style={{
                fontFamily: "Sans",
                fontWeight: 600,
                fontSize: 7.4,
                letterSpacing: 2.6,
                color: C.blau,
              }}
            >
              CLIO
            </Text>
            <View
              style={{
                width: 0.6,
                height: 8,
                backgroundColor: C.filet,
                marginHorizontal: 8,
                marginBottom: 0.5,
              }}
            />
            <Text style={lbl}>{document}</Text>
          </View>
          <Text
            style={[
              lbl,
              {
                color: C.tinta2,
                fontWeight: 500,
                maxWidth: AMPLE * 0.62,
                textAlign: "right",
              },
            ]}
            render={({ pageNumber }) => context(pageNumber)}
          />
        </View>
        <View style={{ height: 0.5, backgroundColor: C.filet }} />
        <View
          style={{
            position: "absolute",
            left: 0,
            bottom: 0,
            width: 26,
            height: 1.6,
            backgroundColor: C.blau,
          }}
        />
      </View>
      <View
        style={{
          position: "absolute",
          bottom: 28,
          left: MX,
          right: MX,
          borderTopWidth: 0.5,
          borderTopColor: C.filet2,
          paddingTop: 6,
        }}
        fixed
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Text
            style={{
              fontFamily: "Sans",
              fontSize: 6.8,
              color: C.gris,
              maxWidth: AMPLE * 0.52,
            }}
          >
            {peu}
          </Text>
          <Text
            style={{
              fontFamily: "Sans",
              fontWeight: 600,
              fontSize: 6.2,
              letterSpacing: 1.3,
              textTransform: "uppercase",
              color: C.blau,
            }}
          >
            Confidencial · Ús intern
          </Text>
          <Text
            style={{
              fontFamily: "Sans",
              fontSize: 7,
              color: C.tinta2,
              width: 70,
              textAlign: "right",
            }}
            render={({ pageNumber, totalPages }) => `Pàgina ${pageNumber} de ${totalPages}`}
          />
        </View>
      </View>
    </>
  );
}

// ─── Capçaleres de part i de secció ──────────────────────────────────────────

/** Obertura de part (a dalt de pàgina): número romà gran, títol i entradeta. */
export function CapPart({ num, titol, entradeta, id, marcador }: { num: string; titol: string; entradeta?: string; id?: string; marcador?: ReactNode }) {
  return (
    <View id={id} wrap={false} style={{ marginBottom: 22 }}>
      {marcador}
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <Text style={{ fontFamily: "Serif", fontWeight: 300, fontSize: 44, lineHeight: 0.9, color: C.blauMig, minWidth: 52, marginRight: 14 }}>{num}</Text>
        <View style={{ flex: 1, paddingTop: 2 }}>
          <Text style={v2.kicker}>Part {num}</Text>
          <Text style={[v2.h1, { marginTop: 3 }]}>{titol}</Text>
          {entradeta ? <Text style={[v2.entradeta, { marginTop: 8, maxWidth: 380 }]}>{entradeta}</Text> : null}
        </View>
      </View>
      <View style={{ height: 1.2, backgroundColor: C.tinta, marginTop: 12 }} />
    </View>
  );
}

/** Capçalera de secció dins d'una part. Arrossega contingut a la mateixa pàgina. */
export function CapSeccio({
  titol,
  nota,
  icona,
  id,
  marcador,
  primera = false,
}: {
  titol: string;
  nota?: string;
  icona?: NomIcona;
  id?: string;
  marcador?: ReactNode;
  primera?: boolean;
}) {
  return (
    <View id={id} wrap={false} minPresenceAhead={110} style={{ marginTop: primera ? 0 : 26, marginBottom: 12 }}>
      {marcador}
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {icona ? (
          <View
            style={{
              width: 20,
              height: 20,
              borderRadius: 10,
              backgroundColor: TONS.marca.fons,
              alignItems: "center",
              justifyContent: "center",
              marginRight: 8,
            }}
          >
            <Icona nom={icona} mida={10.5} color={C.blau} />
          </View>
        ) : null}
        <Text style={[v2.h2, { fontSize: 15.5, flex: 1 }]}>{titol}</Text>
        {nota ? <Text style={[v2.meta, { marginLeft: 8 }]}>{nota}</Text> : null}
      </View>
      <View style={{ height: 0.6, backgroundColor: C.filet, marginTop: 7 }} />
    </View>
  );
}

/** Subtítol petit en versaleta (dins de fitxes i seccions) */
export function Sub({ text, nota, to, icona, style }: { text: string; nota?: string; to?: To; icona?: NomIcona; style?: Estil }) {
  return (
    <>
      <Avanc />
      <View
        style={[
          {
            flexDirection: "row",
            alignItems: "center",
            marginTop: 12,
            marginBottom: 5,
          },
          style ?? {},
        ]}
        minPresenceAhead={70}
        wrap={false}
      >
        {icona ? (
          <View style={{ marginRight: 4 }}>
            <Icona nom={icona} mida={8} color={to?.text ?? C.gris} gruix={2.4} />
          </View>
        ) : null}
        <Text style={[v2.etiqueta, { color: to?.text ?? C.gris }]}>{text}</Text>
        {nota ? <Text style={[v2.meta, { marginLeft: 6, fontSize: 6.8 }]}>{nota}</Text> : null}
      </View>
    </>
  );
}

// ─── Índex ───────────────────────────────────────────────────────────────────

export interface EntradaIndex {
  clau: string;
  titol: string;
  nivell: 0 | 1 | 2;
  /** Prefix (número de part, de punt...) */
  num?: string;
  /** Text petit a la dreta del títol (p. ex. el vot recomanat) */
  nota?: string;
  notaColor?: string;
}

/** Índex amb punts de guia i números de pàgina enllaçats a cada secció */
export function Index({ entrades, p }: { entrades: EntradaIndex[]; p: Paginacio }) {
  return (
    <View>
      {entrades.map((e) => {
        const pag = p.pagina(e.clau);
        const n0 = e.nivell === 0;
        return (
          <Link key={e.clau} src={`#${e.clau}`} style={{ textDecoration: "none", color: C.tinta }}>
            <View
              wrap={false}
              style={{
                flexDirection: "row",
                alignItems: "flex-end",
                marginTop: n0 ? 8 : 1.6,
                paddingLeft: e.nivell === 2 ? 50 : e.nivell === 1 ? 28 : 0,
              }}
            >
              {e.num ? (
                <Text
                  style={{
                    fontFamily: "Sans",
                    fontWeight: n0 ? 600 : 500,
                    fontSize: n0 ? 8 : 7,
                    color: n0 ? C.blau : C.gris,
                    width: n0 ? 28 : 22,
                  }}
                >
                  {e.num}
                </Text>
              ) : null}
              <Text
                style={
                  n0
                    ? {
                        fontFamily: "Serif",
                        fontWeight: 600,
                        fontSize: 11.5,
                        color: C.tinta,
                      }
                    : {
                        fontFamily: "Serif",
                        fontSize: 9,
                        color: C.tinta2,
                        maxWidth: 330,
                      }
                }
              >
                {e.titol}
              </Text>
              {e.nota ? (
                <Text
                  style={{
                    fontFamily: "Sans",
                    fontWeight: 600,
                    fontSize: 6.2,
                    letterSpacing: 0.8,
                    textTransform: "uppercase",
                    color: e.notaColor ?? C.gris,
                    marginLeft: 6,
                    marginBottom: 1,
                  }}
                >
                  {e.nota}
                </Text>
              ) : null}
              <View
                style={{
                  flex: 1,
                  borderBottomWidth: 0.7,
                  borderBottomColor: C.filet,
                  borderBottomStyle: "dotted",
                  marginHorizontal: 5,
                  marginBottom: 2.5,
                }}
              />
              <Text
                style={{
                  fontFamily: "Sans",
                  fontWeight: n0 ? 600 : 400,
                  fontSize: n0 ? 8.4 : 7.6,
                  color: n0 ? C.tinta : C.gris,
                  width: 18,
                  textAlign: "right",
                }}
              >
                {pag ?? ""}
              </Text>
            </View>
          </Link>
        );
      })}
    </View>
  );
}

// ─── Xips ────────────────────────────────────────────────────────────────────

export function Xip({
  to,
  text,
  icona,
  mida = "sm",
  ple = false,
  style,
}: {
  to: NomTo | To;
  text: string;
  icona?: NomIcona;
  mida?: "xs" | "sm" | "md";
  ple?: boolean;
  style?: Estil;
}) {
  const c = typeof to === "string" ? TONS[to] : to;
  const fs = mida === "xs" ? 6 : mida === "md" ? 7.6 : 6.6;
  const im = mida === "xs" ? 6.5 : mida === "md" ? 8.5 : 7.2;
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          alignSelf: "flex-start",
          backgroundColor: ple ? c.solid : c.fons,
          borderWidth: 0.6,
          borderColor: ple ? c.solid : c.filet,
          borderRadius: 8,
          paddingHorizontal: mida === "md" ? 7 : 5,
          paddingVertical: mida === "md" ? 2.6 : 1.6,
        },
        style ?? {},
      ]}
    >
      {icona ? (
        <View style={{ marginRight: 3 }}>
          <Icona nom={icona} mida={im} color={ple ? C.blanc : c.text} gruix={2.4} />
        </View>
      ) : null}
      <Text
        style={{
          fontFamily: "Sans",
          fontWeight: 600,
          fontSize: fs,
          letterSpacing: 0.5,
          textTransform: "uppercase",
          color: ple ? C.blanc : c.text,
        }}
      >
        {text}
      </Text>
    </View>
  );
}

/** Xip de grup municipal: quadradet del color del grup + sigles o nom */
export function XipGrup({
  color,
  text,
  propi = false,
  govern = false,
  mida = "sm",
}: {
  color: string;
  text: string;
  propi?: boolean;
  govern?: boolean;
  mida?: "xs" | "sm" | "md";
}) {
  const fs = mida === "xs" ? 6.4 : mida === "md" ? 8 : 7;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        backgroundColor: C.blanc,
        borderWidth: propi ? 0.9 : 0.6,
        borderColor: propi ? C.blau : C.filet,
        borderRadius: 8,
        paddingLeft: 3,
        paddingRight: 6,
        paddingVertical: mida === "md" ? 2.4 : 1.6,
      }}
    >
      <View
        style={{
          width: fs,
          height: fs,
          borderRadius: fs / 2,
          backgroundColor: color,
          marginRight: 4,
        }}
      />
      <Text
        style={{
          fontFamily: "Sans",
          fontWeight: 600,
          fontSize: fs,
          color: C.tinta,
        }}
      >
        {text}
      </Text>
      {govern ? (
        <Text
          style={{
            fontFamily: "Sans",
            fontSize: fs - 1,
            color: C.gris,
            marginLeft: 4,
          }}
        >
          govern
        </Text>
      ) : null}
    </View>
  );
}

/** Fila de xips amb salt de línia */
export function Xips({ children, style }: { children: ReactNode; style?: Estil }) {
  return (
    <View
      style={[
        {
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 4,
          alignItems: "center",
        },
        style ?? {},
      ]}
    >
      {children}
    </View>
  );
}

// ─── Requadres ───────────────────────────────────────────────────────────────

/**
 * Requadre de lectura ràpida amb icona i etiqueta: fons suau del to, filet
 * gruixut a l'esquerra. Pot partir-se entre pàgines si és llarg.
 */
export function Requadre({
  to,
  icona,
  titol,
  nota,
  children,
  style,
  wrap = true,
  presencia = 120,
}: {
  to: NomTo;
  icona: NomIcona;
  titol: string;
  nota?: string;
  children: ReactNode;
  style?: Estil;
  wrap?: boolean;
  /** Alçada mínima que ha de cabre a la pàgina per començar-hi (si no, salta sencer) */
  presencia?: number;
}) {
  const c = TONS[to];
  return (
    <>
      <Avanc presencia={presencia} />
      <View
        wrap={wrap}
        style={[
          {
            backgroundColor: c.fons,
            borderLeftWidth: 2.4,
            borderLeftColor: c.solid,
            borderRadius: 3,
            paddingTop: 9,
            paddingBottom: 6,
            paddingHorizontal: 11,
            marginTop: 10,
          },
          style ?? {},
        ]}
      >
        <Avanc />
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            marginBottom: 5,
          }}
          wrap={false}
          minPresenceAhead={30}
        >
          <Icona nom={icona} mida={9} color={c.text} gruix={2.2} />
          <Text style={[v2.etiqueta, { color: c.text, marginLeft: 5, fontSize: 6.8 }]}>{titol}</Text>
          {nota ? <Text style={[v2.meta, { marginLeft: 6, color: c.text, fontSize: 6.8 }]}>{nota}</Text> : null}
        </View>
        {children}
      </View>
    </>
  );
}

/** Contenidor amb rail de color a l'esquerra (fitxes de punts, mocions...) */
export function Rail({
  color,
  children,
  style,
  wrap = true,
  presencia = 200,
}: {
  color: string;
  children: ReactNode;
  style?: Estil;
  wrap?: boolean;
  presencia?: number;
}) {
  return (
    <>
      <Avanc presencia={presencia} />
      <View wrap={wrap} style={[{ borderLeftWidth: 3, borderLeftColor: color, paddingLeft: 13 }, style ?? {}]}>
        <Avanc />
        {children}
      </View>
    </>
  );
}

/** Targeta amb filet (no es parteix si és curta) */
export function Targeta({ children, style, wrap = false, presencia = 110 }: { children: ReactNode; style?: Estil; wrap?: boolean; presencia?: number }) {
  return (
    <>
      <Avanc presencia={presencia} />
      <View
        wrap={wrap}
        style={[
          // Partible: sense filet ni marge inferiors (el farciment de sota podria saltar sol a una pàgina nova)
          wrap
            ? {
                borderTopWidth: 0.6,
                borderTopColor: C.filet,
                borderLeftWidth: 0.6,
                borderLeftColor: C.filet2,
                paddingTop: 10,
                paddingLeft: 12,
                paddingRight: 4,
                paddingBottom: 2,
                marginTop: 12,
              }
            : { borderWidth: 0.6, borderColor: C.filet2, borderRadius: 4, padding: 10, marginTop: 8 },
          style ?? {},
        ]}
      >
        <Avanc />
        {children}
      </View>
    </>
  );
}

/** Cita o text literal (esmenes, preguntes, textos llestos per usar) */
export function TextLiteral({ text, mida = 9.4, style }: { text: string; mida?: number; style?: Estil }) {
  return (
    <View
      style={[
        {
          borderLeftWidth: 1.2,
          borderLeftColor: C.blauMig,
          paddingLeft: 8,
          marginTop: 4,
        },
        style ?? {},
      ]}
    >
      <Text
        style={{
          fontFamily: "Serif",
          fontStyle: "italic",
          fontSize: mida,
          lineHeight: 1.45,
          color: C.tinta2,
        }}
      >
        {text}
      </Text>
    </View>
  );
}

// ─── Llistes i parells ───────────────────────────────────────────────────────

export function Vinyetes({ items, color = C.blau, estil, gap = 3 }: { items: string[]; color?: string; estil?: Estil; gap?: number }) {
  if (!items.length) return null;
  return (
    <View>
      {items.map((x, i) => (
        <View key={i} style={{ flexDirection: "row", marginTop: i ? gap : 0 }} wrap={false}>
          <View
            style={{
              width: 3.4,
              height: 3.4,
              backgroundColor: color,
              marginTop: 5,
              marginRight: 7,
            }}
          />
          <Text style={[v2.cos, { flex: 1 }, estil ?? {}]}>{x}</Text>
        </View>
      ))}
    </View>
  );
}

export function Numerada({ items, color = C.blau, estil }: { items: string[]; color?: string; estil?: Estil }) {
  if (!items.length) return null;
  return (
    <View>
      {items.map((x, i) => (
        <View key={i} style={{ flexDirection: "row", marginTop: i ? 3.5 : 0 }} wrap={false}>
          <Text
            style={{
              fontFamily: "Sans",
              fontWeight: 600,
              fontSize: 7.6,
              color,
              width: 16,
              marginTop: 1.4,
            }}
          >
            {i + 1}.
          </Text>
          <Text style={[v2.cos, { flex: 1 }, estil ?? {}]}>{x}</Text>
        </View>
      ))}
    </View>
  );
}

/** «ETIQUETA» + paràgraf */
export function Paragraf({ etiqueta, text, style, to }: { etiqueta?: string; text: string | null | undefined; style?: Estil; to?: To }) {
  if (!text?.trim()) return null;
  return (
    <View style={[{ marginTop: 7 }, style ?? {}]}>
      {etiqueta ? <Text style={[v2.etiqueta, { marginBottom: 2.5, color: to?.text ?? C.gris }]}>{etiqueta}</Text> : null}
      <Text style={v2.cos}>{text}</Text>
    </View>
  );
}

/** Columnes de la mateixa amplada */
export function Columnes({ children, gap = 14, style }: { children: ReactNode[]; gap?: number; style?: Estil }) {
  const fills = children.filter(Boolean);
  return (
    <View style={[{ flexDirection: "row" }, style ?? {}]}>
      {fills.map((c, i) => (
        <View key={i} style={{ flex: 1, marginLeft: i ? gap : 0 }}>
          {c}
        </View>
      ))}
    </View>
  );
}

// ─── Indicadors ──────────────────────────────────────────────────────────────

/** Nivell 1-3 en tres barretes (risc, gravetat, intensitat) */
export function Nivell({ nivell, to = "rose", etiqueta }: { nivell: number; to?: NomTo; etiqueta?: string }) {
  const c = TONS[to];
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {[1, 2, 3].map((k) => (
        <View
          key={k}
          style={{
            width: 7,
            height: 4.2,
            marginRight: 1.6,
            borderRadius: 1,
            backgroundColor: k <= nivell ? c.solid : C.filet2,
          }}
        />
      ))}
      {etiqueta ? (
        <Text
          style={{
            fontFamily: "Sans",
            fontWeight: 600,
            fontSize: 7,
            color: c.text,
            marginLeft: 4,
          }}
        >
          {etiqueta}
        </Text>
      ) : null}
    </View>
  );
}

/** Barra de confiança/probabilitat 0-1 amb el percentatge */
export function Barra({ valor, amplada = 46, color = C.blau, etiqueta }: { valor: number; amplada?: number; color?: string; etiqueta?: string }) {
  const v = Math.max(0, Math.min(1, valor));
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {etiqueta ? <Text style={[v2.meta, { marginRight: 4 }]}>{etiqueta}</Text> : null}
      <View
        style={{
          width: amplada,
          height: 3.2,
          backgroundColor: C.filet2,
          borderRadius: 1.6,
        }}
      >
        <View
          style={{
            width: amplada * v,
            height: 3.2,
            backgroundColor: color,
            borderRadius: 1.6,
          }}
        />
      </View>
      <Text
        style={{
          fontFamily: "Sans",
          fontWeight: 500,
          fontSize: 7,
          color: C.tinta2,
          marginLeft: 4,
          width: 22,
        }}
      >{`${Math.round(v * 100)} %`}</Text>
    </View>
  );
}

/** Rajola de xifra destacada */
export function Kpi({ valor, etiqueta, nota, to = "marca", style }: { valor: string; etiqueta: string; nota?: string | null; to?: NomTo; style?: Estil }) {
  const c = TONS[to];
  return (
    <View
      wrap={false}
      style={[
        {
          borderTopWidth: 2,
          borderTopColor: c.solid,
          backgroundColor: ZEBRA,
          paddingHorizontal: 9,
          paddingTop: 7,
          paddingBottom: 8,
        },
        style ?? {},
      ]}
    >
      <Text
        style={{
          fontFamily: "Sans",
          fontWeight: 500,
          fontSize: 15,
          color: C.tinta,
          lineHeight: 1.1,
        }}
      >
        {valor}
      </Text>
      <Text style={[v2.etiqueta, { marginTop: 4, fontSize: 6.1 }]}>{etiqueta}</Text>
      {nota ? <Text style={[v2.meta, { marginTop: 3, fontSize: 6.9 }]}>{nota}</Text> : null}
    </View>
  );
}

/** Graella de rajoles (n per fila) */
export function GraellaKpi({ children, perFila = 3 }: { children: ReactElement[]; perFila?: number }) {
  const files: ReactElement[][] = [];
  children.forEach((c, i) => {
    if (i % perFila === 0) files.push([]);
    files[files.length - 1].push(c);
  });
  return (
    <View>
      {files.map((f, i) => (
        <View key={i} style={{ flexDirection: "row", marginTop: i ? 6 : 0 }} wrap={false}>
          {Array.from({ length: perFila }, (_, j) => (
            <View key={j} style={{ flex: 1, marginLeft: j ? 6 : 0 }}>
              {f[j] ?? null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Casella de verificació dibuixada (llistes de tasques) */
export function Casella({ feta, mida = 8 }: { feta: boolean; mida?: number }) {
  return <Icona nom={feta ? "squareCheck" : "square"} mida={mida} color={feta ? TONS.emerald.text : C.gris} gruix={2} />;
}

// ─── Taules ──────────────────────────────────────────────────────────────────

export interface Columna {
  titol: string;
  /** Amplada fixa en pt, o flex si és < 10 */
  w: number;
  alinea?: "left" | "right" | "center";
}

/**
 * Taula amb capçalera, files alternes (zebra) i xifres alineades a la dreta.
 * Cada cel·la pot ser text o qualsevol node. Les files no es parteixen.
 */
export function Taula({
  columnes,
  files,
  peu,
  zebra = true,
  mida = 8.2,
}: {
  columnes: Columna[];
  files: ReactNode[][];
  peu?: ReactNode[];
  zebra?: boolean;
  mida?: number;
}) {
  const amp = (c: Columna): Estil => (c.w < 10 ? { flex: c.w } : { width: c.w });
  const cel = (x: ReactNode, c: Columna, fort = false) =>
    typeof x === "string" || typeof x === "number" ? (
      <Text
        style={{
          fontFamily: c.alinea === "right" ? "Sans" : "Serif",
          fontWeight: fort ? 600 : c.alinea === "right" ? 500 : 400,
          fontSize: c.alinea === "right" ? mida - 0.6 : mida,
          lineHeight: 1.35,
          color: C.tinta,
          textAlign: c.alinea ?? "left",
        }}
      >
        {String(x)}
      </Text>
    ) : (
      <View style={c.alinea === "right" ? { alignItems: "flex-end" } : c.alinea === "center" ? { alignItems: "center" } : {}}>{x}</View>
    );
  return (
    <View>
      <View style={v2.taulaCap} wrap={false} minPresenceAhead={48}>
        {columnes.map((c, i) => (
          <View key={i} style={[amp(c), { paddingRight: 6 }]}>
            <Text style={[v2.taulaCapText, { textAlign: c.alinea ?? "left" }]}>{c.titol}</Text>
          </View>
        ))}
      </View>
      {files.map((f, i) => (
        <View
          key={i}
          style={[
            v2.taulaFila,
            { backgroundColor: zebra && i % 2 === 1 ? ZEBRA : C.blanc },
            i === files.length - 1 && !peu ? { borderBottomWidth: 0.6, borderBottomColor: C.filet } : {},
          ]}
          wrap={false}
        >
          {columnes.map((c, j) => (
            <View key={j} style={[amp(c), { paddingRight: 6 }]}>
              {cel(f[j] ?? "", c)}
            </View>
          ))}
        </View>
      ))}
      {peu ? (
        <View style={v2.taulaPeu} wrap={false}>
          {columnes.map((c, j) => (
            <View key={j} style={[amp(c), { paddingRight: 6 }]}>
              {cel(peu[j] ?? "", c, true)}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
