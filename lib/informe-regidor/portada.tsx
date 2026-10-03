/**
 * Fitxa del regidor/a en PDF — portada (mateixa composició que la de l'informe del ple).
 */

import { Link, Page, Text, View } from "@react-pdf/renderer";
import { A4, C, MARGE_X } from "../informe-ple/estils";
import { MarcaGrup } from "../informe-ple/grafics";
import { RetratRegidor } from "../informe-ple/peces";
import type { EntradaSumari } from "../informe-ple/portada";
import { dataCurta, dataHora, dataLlarga, t, type Resolutor } from "../informe-ple/util";
import { dataPle, type InformeRegidorDades } from "./dades";

const lbl = { fontFamily: "Sans", fontWeight: 600, fontSize: 6.4, letterSpacing: 1.4, textTransform: "uppercase" as const };

export function textMandat(d: InformeRegidorDades): string {
  const r = d.regidor;
  return [r.dataAlta ? `Des del ${dataLlarga(r.dataAlta)}` : "Des de l’inici del mandat", r.dataBaixa ? `fins al ${dataLlarga(r.dataBaixa)}` : null].filter(Boolean).join(" ");
}

export function PortadaRegidor({ d, r, sumari }: { d: InformeRegidorDades; r: Resolutor; sumari: EntradaSumari[] }) {
  const f = d.fitxa;
  const g = r.grup(f.grupActual);
  const meitat = Math.ceil(sumari.length / 2);
  const columnes = [sumari.slice(0, meitat), sumari.slice(meitat)];
  const alturaBlau = 262;
  const carrec = [d.regidor.carrec, d.regidor.rol].filter(Boolean).map((x) => t(x)).join(" · ");
  const situacio = [f.govern === true ? "Equip de govern" : f.govern === false ? "Oposició" : null, d.regidor.portaveu ? "Portaveu" : null, !d.regidor.enCarrec ? "Ja no és regidor/a" : null].filter(
    Boolean,
  ) as string[];
  const plensMandat = f.serie.filter((x) => x.enMandat);
  const primer = d.plens.find((p) => p.id === plensMandat[0]?.pleId);
  const darrer = d.plens.find((p) => p.id === plensMandat[plensMandat.length - 1]?.pleId);
  const ambIA = d.personalitat?.perfil != null;

  const relleus = [f.substitueix ? `Substitueix ${t(f.substitueix.nom)}` : null, f.substitut ? `Rellevat/da per ${t(f.substitut.nom)}` : null].filter(Boolean).join(" · ");
  const historial =
    f.trajectoria.length > 1
      ? f.trajectoria
          .map((a) => {
            const nom = a.tipus === "NO_ADSCRIT" ? "No adscrit/a" : a.tipus === "SENSE_GRUP" ? "Sense grup" : r.sigles(a.grupId);
            return `${nom} (${a.desde ? dataCurta(a.desde) : "inici"} – ${a.fins ? dataCurta(a.fins) : "ara"})`;
          })
          .join("  ·  ")
      : null;

  const fitxa = [
    ["Mandat", `${textMandat(d)}${d.regidor.motiuBaixa ? ` (${t(d.regidor.motiuBaixa)})` : ""}${relleus ? `. ${relleus}` : ""}`],
    [
      "Plens analitzats",
      f.activitat.plensMandat
        ? `${f.activitat.plensMandat} del seu mandat${primer && darrer && primer !== darrer ? `, del ${dataPle(primer)} al ${dataPle(darrer)}` : ""}`
        : "Cap ple del seu mandat",
    ],
  ] as [string, string][];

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
      <View style={{ position: "absolute", top: 140, left: MARGE_X, right: MARGE_X }}>
        <Text style={[lbl, { color: C.blau, fontSize: 7.4, letterSpacing: 2.2 }]}>Fitxa del regidor/a</Text>
        <Text style={{ fontFamily: "Serif", fontSize: 17, color: C.tinta2, marginTop: 22 }}>{t(d.municipi.nom)}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 18 }}>
          <RetratRegidor id={d.regidor.id} r={r} mida={96} style={{ marginRight: 22 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: "Serif", fontWeight: 300, fontSize: d.regidor.nom.length > 26 ? 34 : 42, lineHeight: 1.05, letterSpacing: -0.8, color: C.tinta }}>{t(d.regidor.nom)}</Text>
            {carrec ? <Text style={{ fontFamily: "Serif", fontStyle: "italic", fontSize: 12.5, color: C.gris, marginTop: 7 }}>{carrec}</Text> : null}
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", marginTop: 20 }}>
          <MarcaGrup color={g?.color ?? C.filet} mida={9} style={{ marginRight: 7 }} />
          <Text style={{ fontFamily: "Sans", fontWeight: 500, fontSize: 9.5, color: C.tinta }}>{g ? t(g.nom) : "Sense grup"}</Text>
          {situacio.map((x) => (
            <Text key={x} style={[lbl, { color: x === "Ja no és regidor/a" ? C.tinta : C.blau, marginLeft: 12, fontSize: 6.8 }]}>
              {x}
            </Text>
          ))}
        </View>
        {historial ? <Text style={{ fontFamily: "Sans", fontSize: 7.4, color: C.gris, marginTop: 6 }}>{`Historial de grups: ${historial}`}</Text> : null}
        <View style={{ width: 44, height: 2, backgroundColor: C.blau, marginTop: 26 }} />
        <Text style={{ fontFamily: "Serif", fontSize: 10.5, lineHeight: 1.5, color: C.tinta2, marginTop: 14, width: 360 }}>
          {`Activitat als plens, vots, debat, compromisos i verificació de fets${ambIA ? ", precedits del perfil polític i de personalitat estimat per IA" : ""}. Dades calculades per Clio a partir de ${f.activitat.plensTotals} ${f.activitat.plensTotals === 1 ? "ple transcrit" : "plens transcrits"}${f.qualitat.plensAmbAnalisi ? ` (${f.qualitat.plensAmbAnalisi} amb l’anàlisi IA acceptada)` : ""}.`}
        </Text>
        {d.regidor.delegacions ? (
          <View style={{ marginTop: 16, width: 360 }}>
            <Text style={[lbl, { color: C.gris }]}>Delegacions</Text>
            <Text style={{ fontFamily: "Serif", fontSize: 9.4, lineHeight: 1.45, color: C.tinta2, marginTop: 3 }}>{t(d.regidor.delegacions.split(/\r?\n/).filter(Boolean).slice(0, 6).join(" · "))}</Text>
          </View>
        ) : null}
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
        {fitxa.map(([k, v]) => (
          <View key={k} style={{ flex: 1.3, paddingRight: 14 }}>
            <Text style={[lbl, { color: C.gris }]}>{k}</Text>
            <Text style={{ fontFamily: "Serif", fontSize: 10, lineHeight: 1.35, color: C.tinta, marginTop: 4 }}>{v}</Text>
          </View>
        ))}
        {d.urlFitxa ? (
          <View style={{ flex: 0.7 }}>
            <Text style={[lbl, { color: C.gris }]}>A Clio</Text>
            <Link src={d.urlFitxa} style={{ fontFamily: "Serif", fontSize: 10, color: C.blau, marginTop: 4, textDecoration: "none" }}>
              Fitxa interactiva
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
          <View style={{ width: 340 }}>
            <Text style={{ fontFamily: "Sans", fontWeight: 600, fontSize: 6.8, color: C.blanc, lineHeight: 1.5 }}>Generat per Clio · dades calculades + anàlisi IA</Text>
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
