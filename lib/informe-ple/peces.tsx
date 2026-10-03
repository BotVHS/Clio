/**
 * Informe PDF — peces de composició reutilitzables (graella, seccions, cites, marques de temps).
 */

import type { ReactNode } from "react";
import { Image, Link, Text, View } from "@react-pdf/renderer";
import type { SentitVot } from "../municipi-plens-ia";
import { enllacVideo } from "./dades";
import { C, COL_MARGE, s, type Estil } from "./estils";
import { MarcaGrup, SimbolVot } from "./grafics";
import { marca, t, type Resolutor } from "./util";

/**
 * Capçalera i peu corrents de les pàgines interiors (fixos a cada pàgina):
 * «CLIO   {document}» · {dreta} a dalt; {peu} · CONFIDENCIAL · n / total a baix.
 */
export function CapcaleraPeu({ document, dreta, peu }: { document: string; dreta: string; peu: string }) {
  return (
    <>
      <View style={s.capcalera} fixed>
        <Text style={s.capText}>
          <Text style={s.capMarca}>CLIO</Text>
          {`   ${document}`}
        </Text>
        <Text style={s.capText}>{dreta}</Text>
      </View>
      <View style={s.peu} fixed>
        <Text style={s.peuText}>
          {`${peu}  ·  `}
          <Text style={s.peuConf}>Confidencial</Text>
        </Text>
        <Text style={s.peuNum} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
      </View>
    </>
  );
}

/** Fila de la graella: columna de marge + columna de lectura */
export function Fila({ marge, children, wrap = true, style }: { marge?: ReactNode; children: ReactNode; wrap?: boolean; style?: Estil }) {
  return (
    <View style={[s.fila, style ?? {}]} wrap={wrap}>
      <View style={s.marge}>{marge}</View>
      <View style={s.text}>{children}</View>
    </View>
  );
}

/** Capçalera de secció numerada; arrossega almenys un tros del contingut a la mateixa pàgina */
export function Seccio({
  num,
  titol,
  entradeta,
  children,
  trenca = false,
  primera = false,
  compacte = false,
  id,
}: {
  num: string;
  titol: string;
  entradeta?: string;
  children: ReactNode;
  trenca?: boolean;
  primera?: boolean;
  /** Secció curta: no es parteix entre pàgines */
  compacte?: boolean;
  id?: string;
}) {
  return (
    <View style={trenca || primera ? undefined : s.seccio} break={trenca} id={id} wrap={!compacte}>
      {/* react-pdf només avança un element a la pàgina següent si té germans al davant */}
      <View style={{ height: 0 }} />
      <View style={s.seccioCap} wrap={false} minPresenceAhead={150}>
        <View style={{ width: COL_MARGE }}>
          <Text style={s.seccioNum}>{num}</Text>
        </View>
        <View style={s.text}>
          <Text style={s.seccioTitol}>{titol}</Text>
          {entradeta ? <Text style={s.seccioEntradeta}>{entradeta}</Text> : null}
        </View>
      </View>
      {children}
    </View>
  );
}

/** Subtítol amb filet fi (a tota l'amplada o només a la columna de text) */
export function SubTitol({ text, nota, columna = false }: { text: string; nota?: string; columna?: boolean }) {
  const cap = (
    <View style={s.subTitol} minPresenceAhead={60} wrap={false}>
      <Text style={s.subTitolText}>{text}</Text>
      {nota ? <Text style={s.subTitolNota}>{nota}</Text> : null}
    </View>
  );
  if (!columna) return cap;
  return <Fila>{cap}</Fila>;
}

/** Marca de temps enllaçada al vídeo: «0:20:40» */
export function Temps({ s: segons, url, fins, style }: { s: number | null | undefined; url: string; fins?: number | null; style?: Estil }) {
  if (segons == null) return null;
  return (
    <View style={style ?? {}}>
      <Text style={[s.temps, { lineHeight: 1.25 }]}>
        <Link src={enllacVideo(url, segons)} style={s.temps}>
          {marca(segons)}
        </Link>
      </Text>
      {fins != null ? <Text style={[s.tempsGris, { lineHeight: 1.25 }]}>{`– ${marca(fins)}`}</Text> : null}
    </View>
  );
}

/** Cita literal en serif cursiva amb filet blau; la marca de temps al final */
export function Cita({ text, inici, url, autor }: { text?: string | null; inici?: number | null; url: string; autor?: string }) {
  if (!text?.trim()) return null;
  return (
    <View style={s.cita} wrap={false}>
      <Text style={s.citaText}>
        {`«${t(text).replace(/^[«"“]+|[»"”]+$/g, "")}»`}
        {autor ? <Text style={{ fontStyle: "normal", fontFamily: "Sans", fontSize: 7.2, color: C.gris }}>{`  ${autor}`}</Text> : null}
        {inici != null ? (
          <Text style={{ fontStyle: "normal" }}>
            {"  "}
            <Link src={enllacVideo(url, inici)} style={[s.temps, { fontSize: 6.8 }]}>
              {marca(inici)}
            </Link>
          </Text>
        ) : null}
      </Text>
    </View>
  );
}

/** Grup amb marca de color: «■ JxP» o «■ Junts per Prova» */
export function Grup({
  id,
  r,
  llarg = false,
  mida = 7.4,
  color = C.tinta2,
  pes = 500,
}: {
  id: string | null | undefined;
  r: Resolutor;
  llarg?: boolean;
  mida?: number;
  color?: string;
  pes?: number;
}) {
  const g = r.grup(id);
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <MarcaGrup color={g?.color ?? C.filet} mida={5.5} style={{ marginRight: 4 }} />
      <Text style={{ fontFamily: "Sans", fontWeight: pes, fontSize: mida, color }}>{g ? (llarg ? g.nom : r.sigles(id)) : "—"}</Text>
    </View>
  );
}

/** «Elena Vidal · AC» per a línies de text */
export function nomAmbGrup(r: Resolutor, regidorId: string | null | undefined, grupId?: string | null): string {
  const reg = r.regidor(regidorId);
  const g = grupId ? r.grup(grupId) : r.grupDe(regidorId);
  if (!reg && !g) return "";
  if (!reg) return g!.nom;
  return g ? `${reg.nom} (${r.sigles(g.id)})` : reg.nom;
}

/** Línia de metadades separades per punts volats tipogràfics */
export function Meta({ parts, style }: { parts: (string | null | undefined | false)[]; style?: Estil }) {
  const ok = parts.filter(Boolean) as string[];
  if (!ok.length) return null;
  return <Text style={[s.meta, style ?? {}]}>{ok.join("  ·  ")}</Text>;
}

/** Llista amb guió penjant */
export function Llista({ items, estil }: { items: string[]; estil?: Estil }) {
  return (
    <View>
      {items.map((x, i) => (
        <View key={i} style={{ flexDirection: "row", marginTop: i ? 2 : 0 }} wrap={false}>
          <Text style={[s.cos, { width: 11, color: C.gris2 }]}>–</Text>
          <Text style={[s.cos, { flex: 1 }, estil ?? {}]}>{t(x)}</Text>
        </View>
      ))}
    </View>
  );
}

// ─── Estat de seguiment ──────────────────────────────────────────────────────

/** Estat de seguiment amb el mateix llenguatge de símbols que els vots (sense semàfor) */
const ESTAT_SIMBOL: Record<string, SentitVot | "PENDENT"> = {
  PENDENT_VERIFICACIO: "PENDENT",
  EN_CURS: "DIVIDIT",
  PARCIAL: "DIVIDIT",
  COMPLERT: "FAVOR",
  INCOMPLERT: "CONTRA",
  DESCARTAT: "ABSENT",
};

export function Estat({ estat, label }: { estat: string; label: string }) {
  const simb = ESTAT_SIMBOL[estat] ?? "PENDENT";
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {simb === "PENDENT" ? (
        <View style={{ width: 7, height: 7, borderRadius: 3.5, borderWidth: 0.8, borderColor: C.gris2, borderStyle: "dashed" }} />
      ) : (
        <SimbolVot sentit={simb} mida={7} />
      )}
      <Text style={[s.etiqueta, { marginLeft: 5, color: estat === "COMPLERT" ? C.blau : estat === "INCOMPLERT" ? C.tinta : C.gris }]}>{label}</Text>
    </View>
  );
}

// ─── Retrat del regidor ──────────────────────────────────────────────────────

const FONS_INICIALS = "#ece8e1";

function inicials(nom: string): string {
  const p = nom
    .replace(/[0-9().,;:«»"]/g, "")
    .split(/\s+/)
    .filter((w) => w && !/^(de|del|dels|i|la|el|les|d’|d')$/i.test(w));
  if (!p.length) return "";
  return ((p[0][0] ?? "") + (p.length > 1 ? (p[p.length - 1][0] ?? "") : "")).toUpperCase();
}

/**
 * Retrat circular petit del regidor amb un anell finíssim del color del grup.
 * Sense foto: cercle gris càlid amb les inicials en Plex (mateixa mida i
 * anell, perquè l'alineació no canviï). Res si no es coneix el regidor.
 */
export function RetratRegidor({ id, r, mida = 14, style }: { id: string | null | undefined; r: Resolutor; mida?: number; style?: Estil }) {
  const reg = r.regidor(id);
  if (!reg) return null;
  const g = r.grup(reg.grupId);
  const anell = mida >= 13 ? 0.6 : 0.5;
  return (
    <View style={[{ width: mida, height: mida, position: "relative", marginRight: 5 }, style ?? {}]}>
      {reg.foto ? (
        // eslint-disable-next-line jsx-a11y/alt-text -- l'Image de react-pdf no admet alt (el nom ja és al costat)
        <Image src={reg.foto} style={{ width: mida, height: mida }} />
      ) : (
        <View style={{ width: mida, height: mida, borderRadius: mida / 2, backgroundColor: FONS_INICIALS, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontFamily: "Sans", fontWeight: 500, fontSize: mida * 0.36, letterSpacing: 0.2, color: C.gris, lineHeight: 1 }}>{inicials(reg.nom)}</Text>
        </View>
      )}
      <View style={{ position: "absolute", top: 0, left: 0, width: mida, height: mida, borderRadius: mida / 2, borderWidth: anell, borderColor: g?.color ?? C.filet }} />
    </View>
  );
}

/** Retrat + «Nom (SIGLES)» en una línia, per a metadades */
export function Persona({
  id,
  r,
  grupId,
  mida = 13,
  estil,
  prefix,
}: {
  id: string | null | undefined;
  r: Resolutor;
  grupId?: string | null;
  mida?: number;
  estil?: Estil;
  prefix?: string;
}) {
  const nom = nomAmbGrup(r, id, grupId);
  if (!nom) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {prefix ? <Text style={[s.meta, { marginRight: 5 }]}>{prefix}</Text> : null}
      <RetratRegidor id={id} r={r} mida={mida} style={{ marginRight: 4 }} />
      <Text style={[s.meta, { color: C.tinta2 }, estil ?? {}]}>{nom}</Text>
    </View>
  );
}
