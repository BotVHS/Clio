/**
 * Dia D — dossier PDF d'una incidència per a reclamacions (T-02/T-04/T-08…): fitxa, text de
 * la plantilla emplenat, cronologia, evidències amb SHA-256, recomptes de la mesa i ítems de
 * checklist marcats com a «no». @react-pdf/renderer. NOMÉS servidor.
 */

import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { registraFonts } from "./informe-ple/fonts";

export interface DossierDades {
  idioma: "ca" | "es";
  generatAt: string;
  generatPer: string;
  eleccio: { nom: string; data: string };
  mesa: { codi: string; colegi: string | null; adreca: string | null; municipi: string } | null;
  incidencia: {
    codi: string;
    titol: string;
    gravetat: string;
    fase: string;
    estat: string;
    ocorregudaAt: string;
    descripcio: string;
    protestaFormulada: boolean;
    consignadaActa: boolean;
    reclamacioJE: boolean;
    base: string | null;
    accions: string[];
    resolucio: string | null;
  };
  plantilles: { id: string; titol: string; text: string; pendents: string[] }[];
  cronologia: { at: string; text: string }[];
  evidencies: { id: string; tipus: string | null; sha256: string; sha256Original: string | null; capturatAt: string | null; mida: number }[];
  recomptes: { font: string; votants: number; nuls: number; blanc: number; linies: { sigles: string; vots: number }[] }[];
  checklistNo: { id: string; text: string; base: string }[];
}

const COLOR = { marca: "#0f4c81", gris: "#555555", filet: "#d9d9d9", vermell: "#be123c", fons: "#f7f6f2" };

const st = StyleSheet.create({
  pagina: { paddingTop: 48, paddingBottom: 56, paddingHorizontal: 50, fontFamily: "Sans", fontSize: 9.5, color: "#1a1a1a", lineHeight: 1.4 },
  titol: { fontFamily: "Serif", fontSize: 18, fontWeight: 700, color: COLOR.marca, marginBottom: 4 },
  subtitol: { fontSize: 10, color: COLOR.gris, marginBottom: 14 },
  seccio: { fontFamily: "Serif", fontSize: 12.5, fontWeight: 600, color: COLOR.marca, marginTop: 14, marginBottom: 6, borderBottomWidth: 1, borderBottomColor: COLOR.filet, paddingBottom: 3 },
  fila: { flexDirection: "row", marginBottom: 2 },
  etiqueta: { width: 150, color: COLOR.gris },
  valor: { flex: 1 },
  caixa: { backgroundColor: COLOR.fons, padding: 8, marginBottom: 6 },
  plantilla: { fontFamily: "Serif", fontSize: 10, lineHeight: 1.5 },
  mono: { fontFamily: "Courier", fontSize: 7.5 },
  taulaCap: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: COLOR.filet, paddingBottom: 2, marginBottom: 2, fontWeight: 600 },
  peu: { position: "absolute", bottom: 24, left: 50, right: 50, fontSize: 7.5, color: COLOR.gris, flexDirection: "row", justifyContent: "space-between" },
  avis: { color: COLOR.vermell, fontSize: 8.5, marginTop: 4 },
});

const T = {
  ca: {
    titol: "Dossier de reclamació",
    fitxa: "Incidència",
    mesa: "Mesa",
    colegi: "Col·legi",
    municipi: "Municipi",
    codi: "Codi",
    gravetat: "Gravetat",
    fase: "Fase",
    estat: "Estat",
    hora: "Hora dels fets",
    protesta: "Protesta formulada",
    acta: "Consta a l'acta de sessió",
    je: "Reclamació a la Junta",
    base: "Base legal (LOREG)",
    accions: "Accions recomanades",
    descripcio: "Descripció dels fets",
    resolucio: "Resolució",
    plantilles: "Escrits",
    pendents: "Per completar a mà",
    cronologia: "Cronologia",
    evidencies: "Evidències (empremta SHA-256)",
    recomptes: "Recomptes de la mesa",
    checklist: "Comprovacions marcades com a «no»",
    si: "Sí",
    no: "No",
    sense: "Cap",
    avisActa: "Atenció: les reclamacions posteriors només poden referir-se a incidències que constin a l'acta de sessió (art. 108.2 LOREG).",
    peu: "Document intern · dades personals (art. 9 RGPD)",
  },
  es: {
    titol: "Dosier de reclamación",
    fitxa: "Incidencia",
    mesa: "Mesa",
    colegi: "Colegio",
    municipi: "Municipio",
    codi: "Código",
    gravetat: "Gravedad",
    fase: "Fase",
    estat: "Estado",
    hora: "Hora de los hechos",
    protesta: "Protesta formulada",
    acta: "Consta en el acta de sesión",
    je: "Reclamación a la Junta",
    base: "Base legal (LOREG)",
    accions: "Acciones recomendadas",
    descripcio: "Descripción de los hechos",
    resolucio: "Resolución",
    plantilles: "Escritos",
    pendents: "A completar a mano",
    cronologia: "Cronología",
    evidencies: "Evidencias (huella SHA-256)",
    recomptes: "Recuentos de la mesa",
    checklist: "Comprobaciones marcadas como «no»",
    si: "Sí",
    no: "No",
    sense: "Ninguna",
    avisActa: "Atención: las reclamaciones posteriores solo pueden referirse a incidencias que consten en el acta de sesión (art. 108.2 LOREG).",
    peu: "Documento interno · datos personales (art. 9 RGPD)",
  },
} as const;

function Fila({ e, v }: { e: string; v: string }) {
  return (
    <View style={st.fila}>
      <Text style={st.etiqueta}>{e}</Text>
      <Text style={st.valor}>{v}</Text>
    </View>
  );
}

export function DossierDocument({ d }: { d: DossierDades }) {
  const t = T[d.idioma];
  const sn = (b: boolean) => (b ? t.si : t.no);
  return (
    <Document title={`${t.titol} · ${d.incidencia.codi}`} author="Clio · Dia D" language={d.idioma}>
      <Page size="A4" style={st.pagina}>
        <Text style={st.titol}>{t.titol}</Text>
        <Text style={st.subtitol}>
          {d.eleccio.nom} · {d.eleccio.data}
          {d.mesa ? ` · ${t.mesa} ${d.mesa.codi}` : ""}
        </Text>

        <Text style={st.seccio}>{t.fitxa}</Text>
        <Fila e={t.codi} v={`${d.incidencia.codi} — ${d.incidencia.titol}`} />
        {d.mesa ? <Fila e={t.mesa} v={d.mesa.codi} /> : null}
        {d.mesa ? <Fila e={t.colegi} v={[d.mesa.colegi, d.mesa.adreca].filter(Boolean).join(" · ") || "—"} /> : null}
        {d.mesa ? <Fila e={t.municipi} v={d.mesa.municipi} /> : null}
        <Fila e={t.gravetat} v={d.incidencia.gravetat} />
        <Fila e={t.fase} v={d.incidencia.fase} />
        <Fila e={t.hora} v={d.incidencia.ocorregudaAt} />
        <Fila e={t.estat} v={d.incidencia.estat} />
        <Fila e={t.protesta} v={sn(d.incidencia.protestaFormulada)} />
        <Fila e={t.acta} v={sn(d.incidencia.consignadaActa)} />
        <Fila e={t.je} v={sn(d.incidencia.reclamacioJE)} />
        {d.incidencia.base ? <Fila e={t.base} v={d.incidencia.base} /> : null}
        {d.incidencia.accions.length ? <Fila e={t.accions} v={d.incidencia.accions.join(" · ")} /> : null}
        {!d.incidencia.consignadaActa ? <Text style={st.avis}>{t.avisActa}</Text> : null}

        <Text style={st.seccio}>{t.descripcio}</Text>
        <View style={st.caixa}>
          <Text>{d.incidencia.descripcio || "—"}</Text>
        </View>
        {d.incidencia.resolucio ? <Fila e={t.resolucio} v={d.incidencia.resolucio} /> : null}

        {d.plantilles.map((p) => (
          <View key={p.id} wrap>
            <Text style={st.seccio}>
              {t.plantilles}: {p.id} — {p.titol}
            </Text>
            <Text style={st.plantilla}>{p.text}</Text>
            {p.pendents.length ? (
              <Text style={{ color: COLOR.gris, fontSize: 8, marginTop: 4 }}>
                {t.pendents}: {p.pendents.join(", ")}
              </Text>
            ) : null}
          </View>
        ))}

        <Text style={st.seccio}>{t.cronologia}</Text>
        {d.cronologia.length ? d.cronologia.map((c, i) => <Fila key={i} e={c.at} v={c.text} />) : <Text>{t.sense}</Text>}

        <Text style={st.seccio}>{t.evidencies}</Text>
        {d.evidencies.length ? (
          d.evidencies.map((f) => (
            <View key={f.id} style={{ marginBottom: 4 }}>
              <Text>
                {f.tipus ?? "Foto"} · {f.capturatAt ?? "—"} · {Math.round(f.mida / 1024)} KB
              </Text>
              <Text style={st.mono}>SHA-256: {f.sha256}</Text>
              {f.sha256Original ? <Text style={st.mono}>SHA-256 original: {f.sha256Original}</Text> : null}
            </View>
          ))
        ) : (
          <Text>{t.sense}</Text>
        )}

        <Text style={st.seccio}>{t.recomptes}</Text>
        {d.recomptes.length ? (
          d.recomptes.map((r) => (
            <View key={r.font} style={{ marginBottom: 6 }}>
              <Text style={{ fontWeight: 600 }}>{r.font}</Text>
              <Text>
                V {r.votants} · N {r.nuls} · B {r.blanc} · {r.linies.map((l) => `${l.sigles} ${l.vots}`).join(" · ")}
              </Text>
            </View>
          ))
        ) : (
          <Text>{t.sense}</Text>
        )}

        <Text style={st.seccio}>{t.checklist}</Text>
        {d.checklistNo.length ? d.checklistNo.map((c) => <Fila key={c.id} e={`${c.id} (${c.base})`} v={c.text} />) : <Text>{t.sense}</Text>}

        <View style={st.peu} fixed>
          <Text>
            {t.peu} · {d.generatAt} · {d.generatPer}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function renderDossier(d: DossierDades): Promise<Buffer> {
  registraFonts();
  return renderToBuffer(<DossierDocument d={d} />);
}
