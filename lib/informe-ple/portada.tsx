/**
 * Informe PDF — portada.
 */

import { Link, Page, Text, View } from "@react-pdf/renderer";
import type { InformeDades } from "./dades";
import { A4, C, MARGE_X } from "./estils";
import { dataHora, dataLlarga, durada, t } from "./util";

export interface EntradaSumari {
  num: string;
  titol: string;
}

const lbl = { fontFamily: "Sans", fontWeight: 600, fontSize: 6.4, letterSpacing: 1.4, textTransform: "uppercase" as const };

export function Portada({ d, sumari }: { d: InformeDades; sumari: EntradaSumari[] }) {
  const subtitol = d.ple.subtitol && d.ple.subtitol.trim().toLowerCase() !== d.ple.titol.trim().toLowerCase() ? t(d.ple.subtitol) : null;
  const fonts = d.ple.teActa ? "Vídeo de la sessió i acta oficial" : "Vídeo de la sessió";
  const meitat = Math.ceil(sumari.length / 2);
  const columnes = [sumari.slice(0, meitat), sumari.slice(meitat)];
  const alturaBlau = 292;

  const fitxa = [
    ["Data de celebració", d.ple.dataCelebracio ? dataLlarga(d.ple.dataCelebracio, true) : (d.ple.periode ?? "—")],
    ["Durada de la sessió", d.ple.duradaSegons ? durada(d.ple.duradaSegons) : ""],
    ["Fonts", fonts],
  ].filter(([, v]) => v) as [string, string][];

  return (
    <Page size="A4" style={{ fontFamily: "Serif", color: C.tinta, backgroundColor: C.blanc }}>
      {/* Capçalera */}
      <View style={{ position: "absolute", top: 44, left: MARGE_X, right: MARGE_X, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
          <Text style={{ fontFamily: "Sans", fontWeight: 600, fontSize: 10, letterSpacing: 4.5, color: C.blau }}>CLIO</Text>
          <Text style={{ fontFamily: "Sans", fontSize: 7, color: C.gris, marginLeft: 12, marginBottom: 1, letterSpacing: 0.3 }}>Seguiment i anàlisi de l’activitat municipal</Text>
        </View>
        <Text style={[lbl, { color: C.blau }]}>Document intern · Confidencial</Text>
      </View>
      <View style={{ position: "absolute", top: 62, left: MARGE_X, right: MARGE_X, height: 0.5, backgroundColor: C.tinta }} />

      {/* Bloc de títol */}
      <View style={{ position: "absolute", top: 168, left: MARGE_X, right: MARGE_X }}>
        <Text style={[lbl, { color: C.blau, fontSize: 7.4, letterSpacing: 2.2 }]}>Informe de sessió plenària</Text>
        <Text style={{ fontFamily: "Serif", fontSize: 17, color: C.tinta2, marginTop: 22 }}>{t(d.municipi.nom)}</Text>
        <Text style={{ fontFamily: "Serif", fontWeight: 300, fontSize: 50, lineHeight: 1.04, letterSpacing: -1, color: C.tinta, marginTop: 6 }}>{t(d.ple.titol)}</Text>
        {subtitol ? <Text style={{ fontFamily: "Serif", fontStyle: "italic", fontSize: 13, color: C.gris, marginTop: 8 }}>{subtitol}</Text> : null}
        <View style={{ width: 44, height: 2, backgroundColor: C.blau, marginTop: 30 }} />
        <Text style={{ fontFamily: "Serif", fontSize: 10.5, lineHeight: 1.5, color: C.tinta2, marginTop: 14, width: 330 }}>
          Anàlisi del debat, les votacions, els acords i els compromisos de la sessió, elaborada a partir de la transcripció
          {d.ple.teActa ? " i de l’acta oficial" : ""} i revisada per l’equip abans de la seva difusió interna.
        </Text>
      </View>

      {/* Fitxa */}
      <View
        style={{
          position: "absolute",
          top: A4.h - alturaBlau - 92,
          left: MARGE_X,
          right: MARGE_X,
          flexDirection: "row",
          borderTopWidth: 0.5,
          borderTopColor: C.filet,
          paddingTop: 9,
        }}
      >
        {fitxa.map(([k, v], i) => (
          <View key={k} style={{ flex: i === 0 ? 1.35 : 1, paddingRight: 12 }}>
            <Text style={[lbl, { color: C.gris }]}>{k}</Text>
            <Text style={{ fontFamily: "Serif", fontSize: 10.5, color: C.tinta, marginTop: 4 }}>{v}</Text>
          </View>
        ))}
        {d.ple.youtubeUrl ? (
          <View style={{ flex: 0.8 }}>
            <Text style={[lbl, { color: C.gris }]}>Enregistrament</Text>
            <Link src={d.ple.youtubeUrl} style={{ fontFamily: "Serif", fontSize: 10.5, color: C.blau, marginTop: 4, textDecoration: "none" }}>
              Vídeo íntegre
            </Link>
          </View>
        ) : null}
      </View>

      {/* Bloc blau: sumari */}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: alturaBlau, backgroundColor: C.blau, paddingHorizontal: MARGE_X, paddingTop: 34 }}>
        <View style={{ flexDirection: "row" }}>
          <View style={{ width: 92 }}>
            <Text style={[lbl, { color: C.blauMig }]}>Sumari</Text>
          </View>
          {columnes.map((col, ci) => (
            <View key={ci} style={{ flex: 1, paddingRight: ci === 0 ? 18 : 0 }}>
              {col.map((e) => (
                <View key={e.num} style={{ flexDirection: "row", marginBottom: 5.5, alignItems: "flex-start" }}>
                  <Text style={{ fontFamily: "Sans", fontWeight: 500, fontSize: 7.4, color: C.blauMig, width: 20, marginTop: 1.6 }}>{e.num}</Text>
                  <Text style={{ fontFamily: "Serif", fontSize: 10, color: C.blanc, flex: 1, lineHeight: 1.3 }}>{e.titol}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>
        <View
          style={{
            position: "absolute",
            left: MARGE_X,
            right: MARGE_X,
            bottom: 36,
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "flex-end",
            borderTopWidth: 0.5,
            borderTopColor: "#3f6f9c",
            paddingTop: 8,
          }}
        >
          <View style={{ width: 300 }}>
            <Text
              style={{ fontFamily: "Sans", fontSize: 6.8, color: C.blauMig, lineHeight: 1.5 }}
            >{`Generat ${d.generat.per ? `per ${t(d.generat.per)} ` : ""}el ${dataHora(d.generat.at)}.`}</Text>
            <Text style={{ fontFamily: "Sans", fontSize: 6.8, color: C.blauMig, lineHeight: 1.5 }}>Ús exclusiu intern. No se’n permet la difusió fora de l’organització.</Text>
          </View>
          <Text style={{ fontFamily: "Sans", fontWeight: 600, fontSize: 7, letterSpacing: 3.2, color: C.blanc }}>CLIO</Text>
        </View>
      </View>
    </Page>
  );
}
