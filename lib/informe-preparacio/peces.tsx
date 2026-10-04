/**
 * Informe PDF de la preparació — peces pròpies: vots, grups, fonts,
 * posicionament, previsió de vots, esmenes, intervenció («Què dir»), encaix i
 * dades clau. Es comparteixen entre punts, mocions i la resta de seccions.
 */

import type { ReactNode } from "react";
import { Link, Text, View } from "@react-pdf/renderer";
import {
  COHERENCIA_LABEL,
  COLOR_COHERENCIA,
  COLOR_ORIGEN_POSICIO,
  COLOR_PREVISIO_VOT,
  COLOR_RECOMANACIO_VOT,
  EIX_PRIORITAT_LABEL,
  ORIGEN_POSICIO_LABEL,
  PREVISIO_VOT_LABEL,
  RECOMANACIO_VOT_LABEL,
  TIPUS_ESMENA_LABEL,
  type DadaClau,
  type EixPrioritat,
  type Esmena,
  type IntervencioSuggerida,
  type Posicionament,
  type PrevisioVot,
  type PrevisioVotGrup,
  type RecomanacioVot,
  type RefFont,
} from "../municipi-preparacio";
import { C, TONS, v2, type Estil, type NomTo } from "../informe-comu/estils";
import { Icona, type NomIcona } from "../informe-comu/icones";
import {
  Barra,
  GraellaKpi,
  Kpi,
  Numerada,
  Paragraf,
  Requadre,
  Sub,
  Taula,
  TextLiteral,
  Vinyetes,
  Xip,
  XipGrup,
  Xips,
  type Paginacio,
} from "../informe-comu/peces";
import { t } from "../informe-ple/util";
import { VOT_CURT, fontsUniques, resolFont, siglesGrup, trobaGrup, type InformePreparacioDades, type NivellRisc } from "./dades";

export interface Ctx {
  d: InformePreparacioDades;
  p: Paginacio;
}

// ─── Formats ─────────────────────────────────────────────────────────────────

/** 15681.6 → «15.681,60 €» */
export function euros(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const dec = Math.abs(n % 1) > 0.001;
  const s = Math.abs(n).toFixed(dec ? 2 : 0);
  const [ent, frac] = s.split(".");
  const amb = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${n < 0 ? "-" : ""}${amb}${frac ? `,${frac}` : ""} €`;
}

export function pctText(v: number | null | undefined): string {
  return v == null ? "" : `${Math.round(v * 100)} %`;
}

// ─── Vots ────────────────────────────────────────────────────────────────────

export const ICONA_VOT: Record<RecomanacioVot, NomIcona> = {
  A_FAVOR: "thumbsUp",
  EN_CONTRA: "thumbsDown",
  ABSTENCIO: "circleMinus",
  VOT_SEPARAT: "split",
  LLIBERTAT: "scale",
  PENDENT: "dubte",
};

export const ICONA_PREVISIO: Record<PrevisioVot, NomIcona> = {
  A_FAVOR: "circleCheck",
  EN_CONTRA: "circleX",
  ABSTENCIO: "circleMinus",
  DIVIDIT: "split",
  DESCONEGUT: "dubte",
};

export const toVot = (v: RecomanacioVot): NomTo => COLOR_RECOMANACIO_VOT[v];

export function XipVot({
  vot,
  mida = "sm",
  ple = false,
  curt = false,
}: {
  vot: RecomanacioVot | null;
  mida?: "xs" | "sm" | "md";
  ple?: boolean;
  curt?: boolean;
}) {
  if (!vot) return <Xip to="slate" text="Sense votació" icona="clipboardList" mida={mida} />;
  return <Xip to={toVot(vot)} text={curt ? VOT_CURT[vot] : RECOMANACIO_VOT_LABEL[vot]} icona={ICONA_VOT[vot]} mida={mida} ple={ple} />;
}

export function XipPrevisio({ vot }: { vot: PrevisioVot }) {
  return <Xip to={COLOR_PREVISIO_VOT[vot]} text={PREVISIO_VOT_LABEL[vot]} icona={ICONA_PREVISIO[vot]} mida="xs" />;
}

const RISC_LABEL: Record<NivellRisc, string> = {
  1: "Baix",
  2: "Mitjà",
  3: "Alt",
};
const RISC_TO: Record<NivellRisc, NomTo> = {
  1: "slate",
  2: "amber",
  3: "rose",
};

// ─── Grups ───────────────────────────────────────────────────────────────────

/** Xip del grup (per id o pel nom que dona la IA); text pla si no es reconeix */
export function GrupXip({
  c,
  id,
  nom,
  llarg = false,
  mida = "sm",
}: {
  c: Ctx;
  id?: string | null;
  nom?: string | null;
  llarg?: boolean;
  mida?: "xs" | "sm" | "md";
}) {
  const g = trobaGrup(c.d.grups, id, nom);
  if (!g) return nom ? <XipGrup color={C.filet} text={t(nom)} mida={mida} /> : null;
  return <XipGrup color={g.color} text={llarg ? g.nom : siglesGrup(g)} propi={g.propi} mida={mida} />;
}

// ─── Fonts ───────────────────────────────────────────────────────────────────

/** Línia compacta de fonts: «Fonts  DECRET Decret 2026/1234 · MOCIÓ Moció d'ERC…» (enllaçades si es pot) */
export function LiniaFonts({ c, fonts, style }: { c: Ctx; fonts: RefFont[] | undefined; style?: Estil }) {
  const uniques = fontsUniques(fonts ?? []).slice(0, 10);
  if (!uniques.length) return null;
  const resoltes = uniques.map((f) => resolFont(c.d, f));
  return (
    <View style={[{ flexDirection: "row", marginTop: 6 }, style ?? {}]} wrap={false}>
      <View style={{ marginTop: 1.2, marginRight: 4 }}>
        <Icona nom="link" mida={7} color={C.gris2} gruix={2.4} />
      </View>
      <Text
        style={{
          flex: 1,
          fontFamily: "Sans",
          fontSize: 6.9,
          lineHeight: 1.45,
          color: C.gris,
        }}
      >
        {resoltes.map((r, i) => (
          <Text key={i}>
            {i ? "  ·  " : ""}
            <Text
              style={{
                fontWeight: 600,
                fontSize: 5.9,
                letterSpacing: 0.5,
                color: C.gris2,
              }}
            >{`${r.tipusLabel.toUpperCase()} `}</Text>
            {r.url ? (
              <Link src={r.url} style={{ color: C.blau, textDecoration: "none" }}>
                {t(r.text)}
              </Link>
            ) : (
              <Text style={{ color: C.tinta2 }}>{t(r.text)}</Text>
            )}
          </Text>
        ))}
        {(fonts?.length ?? 0) > uniques.length ? `  ·  +${(fonts?.length ?? 0) - uniques.length}` : ""}
      </Text>
    </View>
  );
}

// ─── Fitxa d'un cop d'ull ────────────────────────────────────────────────────

export interface CelaVeredicte {
  etiqueta: string;
  contingut: ReactNode;
  flex?: number;
  to?: NomTo;
}

/** Graella de veredicte (posició · resultat · risc · argument): no es parteix */
export function Veredicte({ celes }: { celes: CelaVeredicte[] }) {
  return (
    <View
      wrap={false}
      style={{
        flexDirection: "row",
        marginTop: 10,
        borderWidth: 0.6,
        borderColor: C.filet2,
        borderRadius: 4,
      }}
    >
      {celes.map((x, i) => {
        const to = x.to ? TONS[x.to] : null;
        return (
          <View
            key={i}
            style={{
              flex: x.flex ?? 1,
              paddingHorizontal: 9,
              paddingVertical: 8,
              borderLeftWidth: i ? 0.6 : 0,
              borderLeftColor: C.filet2,
              backgroundColor: to ? to.fons : C.blanc,
              borderTopLeftRadius: i === 0 ? 4 : 0,
              borderBottomLeftRadius: i === 0 ? 4 : 0,
            }}
          >
            <Text
              style={[
                v2.etiqueta,
                {
                  fontSize: 5.9,
                  marginBottom: 4,
                  color: to ? to.text : C.gris,
                },
              ]}
            >
              {x.etiqueta}
            </Text>
            {x.contingut}
          </View>
        );
      })}
    </View>
  );
}

/** Contingut de la cel·la «La nostra posició» */
export function PosicioCela({ vot, confianca }: { vot: RecomanacioVot | null; confianca: number | null }) {
  if (!vot) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Icona nom="clipboardList" mida={12} color={TONS.slate.text} gruix={2.2} />
        <Text
          style={{
            fontFamily: "Sans",
            fontWeight: 600,
            fontSize: 11,
            color: TONS.slate.text,
            marginLeft: 5,
            flex: 1,
          }}
        >
          Sense votació
        </Text>
      </View>
    );
  }
  const to = TONS[toVot(vot)];
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Icona nom={ICONA_VOT[vot]} mida={12} color={to.text} gruix={2.2} />
        <Text
          style={{
            fontFamily: "Sans",
            fontWeight: 600,
            fontSize: 11,
            color: to.text,
            marginLeft: 5,
            flex: 1,
          }}
        >
          {RECOMANACIO_VOT_LABEL[vot]}
        </Text>
      </View>
      {confianca != null ? (
        <View style={{ marginTop: 5 }}>
          <Barra valor={confianca} amplada={40} color={to.solid} />
        </View>
      ) : null}
    </View>
  );
}

/** Contingut de la cel·la «Risc» */
export function RiscCela({ nivell, n }: { nivell: NivellRisc | null; n: number }) {
  if (nivell == null && !n) return <Text style={[v2.meta, { color: C.gris2 }]}>Cap identificat</Text>;
  return (
    <View>
      {nivell != null ? <NivellRiscTag nivell={nivell} /> : <Text style={[v2.metaFort, { fontSize: 8 }]}>Per valorar</Text>}
      {n ? <Text style={[v2.meta, { marginTop: 3 }]}>{n === 1 ? "1 risc identificat" : `${n} riscos identificats`}</Text> : null}
    </View>
  );
}

export function NivellRiscTag({ nivell }: { nivell: NivellRisc }) {
  const to = RISC_TO[nivell];
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {[1, 2, 3].map((k) => (
        <View
          key={k}
          style={{
            width: 8,
            height: 5,
            marginRight: 1.6,
            borderRadius: 1,
            backgroundColor: k <= nivell ? TONS[to].solid : C.filet2,
          }}
        />
      ))}
      <Text
        style={{
          fontFamily: "Sans",
          fontWeight: 600,
          fontSize: 9,
          color: TONS[to].text,
          marginLeft: 4,
        }}
      >
        {RISC_LABEL[nivell]}
      </Text>
    </View>
  );
}

export function TextCela({ text, buit = "Sense previsió", mida = 8.6 }: { text: string | null | undefined; buit?: string; mida?: number }) {
  if (!text?.trim()) return <Text style={[v2.meta, { color: C.gris2 }]}>{buit}</Text>;
  return (
    <Text
      style={{
        fontFamily: "Serif",
        fontSize: mida,
        lineHeight: 1.38,
        color: C.tinta,
      }}
    >
      {t(text)}
    </Text>
  );
}

// ─── Blocs de detall ─────────────────────────────────────────────────────────

/** Encaix amb les prioritats del partit */
export function BlocEncaix({ c, encaix }: { c: Ctx; encaix: { eixos: EixPrioritat[]; explicacio?: string; fonts: RefFont[] } | undefined }) {
  if (!encaix || (!encaix.eixos.length && !encaix.explicacio)) return null;
  return (
    <View>
      <Sub text="Encaix amb les nostres prioritats" icona="target" />
      {encaix.eixos.length ? (
        <Xips>
          {encaix.eixos.map((e) => (
            <Xip key={e} to="marca" text={EIX_PRIORITAT_LABEL[e]} mida="xs" />
          ))}
        </Xips>
      ) : null}
      {encaix.explicacio ? <Text style={[v2.cos, { marginTop: 5 }]}>{t(encaix.explicacio)}</Text> : null}
      <LiniaFonts c={c} fonts={encaix.fonts} />
    </View>
  );
}

/** Posicionament del partit: origen, coherència, confiança, precedents */
export function BlocPosicionament({ c, pos }: { c: Ctx; pos: Posicionament | undefined }) {
  if (!pos) return null;
  return (
    <View>
      <Sub text="Posició del partit" icona="bookOpen" />
      <View style={{ backgroundColor: C.paper, borderRadius: 3, padding: 9 }}>
        <Xips style={{ marginBottom: 5 }}>
          <Xip to={COLOR_ORIGEN_POSICIO[pos.origen]} text={ORIGEN_POSICIO_LABEL[pos.origen]} mida="xs" />
          {pos.coherencia ? <Xip to={COLOR_COHERENCIA[pos.coherencia]} text={COHERENCIA_LABEL[pos.coherencia]} mida="xs" /> : null}
          {pos.confianca != null ? (
            <View style={{ marginLeft: 4 }}>
              <Barra valor={pos.confianca} etiqueta="Confiança" amplada={36} />
            </View>
          ) : null}
        </Xips>
        <Text style={v2.cos}>{t(pos.resum)}</Text>
        {pos.precedents.length ? (
          <View style={{ marginTop: 5 }}>
            <Text style={[v2.etiqueta, { marginBottom: 2.5, fontSize: 6 }]}>Precedents</Text>
            <Vinyetes items={pos.precedents.map(t)} color={C.gris2} estil={{ fontSize: 8.8 }} />
          </View>
        ) : null}
        <LiniaFonts c={c} fonts={pos.fonts} />
      </View>
    </View>
  );
}

/** Taula de previsió de vot dels altres grups */
export function TaulaPrevisio({ c, files }: { c: Ctx; files: PrevisioVotGrup[] }) {
  if (!files.length) return null;
  return (
    <View>
      <Sub text="Previsió de vot dels altres grups" icona="users" />
      <Taula
        columnes={[
          { titol: "Grup", w: 92 },
          { titol: "Vot previst", w: 74 },
          { titol: "Prob.", w: 34, alinea: "right" },
          { titol: "En què es basa", w: 1 },
        ]}
        files={files.map((f) => [
          <GrupXip key="g" c={c} id={f.grupId} nom={f.nom} mida="xs" />,
          <XipPrevisio key="v" vot={f.vot} />,
          f.probabilitat != null ? pctText(f.probabilitat) : "—",
          f.basatEn ? t(f.basatEn) : "",
        ])}
      />
    </View>
  );
}

/** Vot per parts */
export function TaulaVotSeparat({ files }: { files: { part: string; vot: RecomanacioVot }[] }) {
  if (!files.length) return null;
  return (
    <View>
      <Sub text="Vot per parts" icona="split" />
      <Taula
        columnes={[
          { titol: "Part o acord", w: 1 },
          { titol: "Vot", w: 92 },
        ]}
        files={files.map((f) => [t(f.part), <XipVot key="v" vot={f.vot} mida="xs" />])}
      />
    </View>
  );
}

/** Esmenes proposades, llestes per registrar */
export function BlocEsmenes({ esmenes }: { esmenes: Esmena[] }) {
  if (!esmenes.length) return null;
  return (
    <View>
      <Sub text={esmenes.length === 1 ? "Esmena proposada" : `Esmenes proposades (${esmenes.length})`} icona="fileText" />
      {esmenes.map((e, i) => (
        <View key={i} style={{ marginTop: i ? 9 : 0 }} wrap={false}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text
              style={{
                fontFamily: "Sans",
                fontWeight: 600,
                fontSize: 8,
                color: C.blau,
                marginRight: 6,
              }}
            >{`E${i + 1}`}</Text>
            <Xip to="violet" text={TIPUS_ESMENA_LABEL[e.tipus]} mida="xs" />
            {e.aQuin ? <Text style={[v2.meta, { marginLeft: 6, flex: 1 }]}>{t(e.aQuin)}</Text> : <View style={{ flex: 1 }} />}
            {e.probabilitatAcceptacio != null ? <Barra valor={e.probabilitatAcceptacio} etiqueta="Acceptació" amplada={34} /> : null}
          </View>
          <TextLiteral text={t(e.text)} />
          {e.justificacio ? <Text style={[v2.cosPetit, { marginTop: 4 }]}>{t(e.justificacio)}</Text> : null}
          {e.siEsRebutja ? (
            <Text style={[v2.cosPetit, { marginTop: 3 }]}>
              <Text
                style={{
                  fontFamily: "Sans",
                  fontWeight: 600,
                  fontSize: 6.6,
                  color: C.gris,
                }}
              >
                {"SI ES REBUTJA  "}
              </Text>
              {t(e.siEsRebutja)}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** «Què dir»: guió de la intervenció del portaveu */
export function RequadreQueDir({ c, iv }: { c: Ctx; iv: IntervencioSuggerida | undefined }) {
  if (!iv) return null;
  const te = iv.obertura || iv.arguments.length || iv.dades.length || iv.tancament || iv.replica;
  if (!te) return null;
  const nota = [iv.to ? `To ${t(iv.to).toLowerCase()}` : "", iv.duradaSegons ? `${Math.max(1, Math.round(iv.duradaSegons / 60))} min aprox.` : ""]
    .filter(Boolean)
    .join(" · ");
  return (
    <Requadre to="sky" icona="mic" titol="Què dir" nota={nota || undefined}>
      {iv.obertura ? (
        <View style={{ marginBottom: 5 }}>
          <Text style={[v2.etiqueta, { fontSize: 6, color: TONS.sky.text, marginBottom: 2 }]}>Obertura</Text>
          <Text
            style={{
              fontFamily: "Serif",
              fontStyle: "italic",
              fontSize: 10,
              lineHeight: 1.45,
              color: C.tinta,
            }}
          >{`«${t(iv.obertura).replace(/^[«"“]+|[»"”]+$/g, "")}»`}</Text>
        </View>
      ) : null}
      {iv.arguments.length ? (
        <View style={{ marginBottom: 5 }}>
          <Text style={[v2.etiqueta, { fontSize: 6, color: TONS.sky.text, marginBottom: 2 }]}>Arguments, de més a menys fort</Text>
          <Numerada items={iv.arguments.map(t)} color={TONS.sky.text} />
        </View>
      ) : null}
      {iv.dades.length ? (
        <View style={{ marginBottom: 5 }}>
          <Text style={[v2.etiqueta, { fontSize: 6, color: TONS.sky.text, marginBottom: 2 }]}>Xifres per citar</Text>
          <Vinyetes items={iv.dades.map(t)} color={TONS.sky.solid} />
        </View>
      ) : null}
      {iv.tancament ? (
        <View style={{ marginBottom: 5 }}>
          <Text style={[v2.etiqueta, { fontSize: 6, color: TONS.sky.text, marginBottom: 2 }]}>Tancament</Text>
          <Text
            style={{
              fontFamily: "Serif",
              fontStyle: "italic",
              fontSize: 10,
              lineHeight: 1.45,
              color: C.tinta,
            }}
          >{`«${t(iv.tancament).replace(/^[«"“]+|[»"”]+$/g, "")}»`}</Text>
        </View>
      ) : null}
      {iv.replica ? (
        <View>
          <Text style={[v2.etiqueta, { fontSize: 6, color: TONS.sky.text, marginBottom: 2 }]}>Rèplica (segon torn)</Text>
          <Text style={v2.cos}>{t(iv.replica)}</Text>
        </View>
      ) : null}
      <LiniaFonts c={c} fonts={iv.fonts} />
    </Requadre>
  );
}

/** Dades clau en rajoles */
export function DadesClau({ c, dades, titol = "Dades clau" }: { c: Ctx; dades: DadaClau[]; titol?: string }) {
  if (!dades.length) return null;
  return (
    <View>
      <Sub text={titol} icona="chartColumn" />
      <GraellaKpi perFila={3}>
        {dades.map((x, i) => (
          <Kpi key={i} valor={t(x.valor)} etiqueta={t(x.etiqueta)} nota={x.context ? t(x.context) : null} />
        ))}
      </GraellaKpi>
      <LiniaFonts c={c} fonts={dades.flatMap((x) => x.fonts)} />
    </View>
  );
}

/** Arguments a favor i en contra, en dues columnes */
export function ArgumentsDosCostats({ aFavor, enContra }: { aFavor: string[]; enContra: string[] }) {
  if (!aFavor.length && !enContra.length) return null;
  const col = (titol: string, items: string[], to: NomTo, icona: NomIcona) => (
    <View style={{ flex: 1 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          borderBottomWidth: 1,
          borderBottomColor: TONS[to].solid,
          paddingBottom: 3,
          marginBottom: 5,
        }}
      >
        <Icona nom={icona} mida={8} color={TONS[to].text} gruix={2.4} />
        <Text style={[v2.etiqueta, { color: TONS[to].text, marginLeft: 4 }]}>{titol}</Text>
      </View>
      {items.length ? <Vinyetes items={items.map(t)} color={TONS[to].solid} estil={{ fontSize: 9 }} /> : <Text style={[v2.meta, { color: C.gris2 }]}>Cap</Text>}
    </View>
  );
  return (
    <View style={{ marginTop: 12 }}>
      <View style={{ flexDirection: "row" }}>
        {col("Arguments a favor", aFavor, "emerald", "thumbsUp")}
        <View style={{ width: 16 }} />
        {col("Arguments en contra", enContra, "rose", "thumbsDown")}
      </View>
    </View>
  );
}

export { Paragraf };
