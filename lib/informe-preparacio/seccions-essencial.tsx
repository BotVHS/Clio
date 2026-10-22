/**
 * Informe PDF de la preparació — sumari, resum executiu, objectius de l'equip i context polític.
 */

import { Link, Page, Text, View } from "@react-pdf/renderer";
import {
  ACCIO_RECOMANADA_LABEL,
  COLOR_ACCIO_RECOMANADA,
  COLOR_RECOMANACIO_VOT,
  COLOR_SEMAFOR,
  EIX_PRIORITAT_LABEL,
  RECOMANACIO_VOT,
  SEMAFOR_LABEL,
} from "../municipi-preparacio";
import { C, TONS, v2, type Estil } from "../informe-comu/estils";
import { Avanc, Index, Nivell, Requadre, Sub, Taula, Vinyetes, Xip, Xips, type EntradaIndex } from "../informe-comu/peces";
import { dataLlarga, retalla, t } from "../informe-ple/util";
import { VOT_CURT, briefingMocio, briefingPunt, clauPunt, partsActives, senseVotacio, type DefPart } from "./dades";
import { GrupXip, LiniaFonts, NivellRiscTag, XipVot, type Ctx } from "./peces";

export const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

/** Paràgrafs separats per línies en blanc */
export function Paragrafs({ text, estil }: { text: string | null | undefined; estil?: Estil }) {
  if (!text?.trim()) return null;
  return (
    <View>
      {text
        .split(/\n\s*\n/)
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x, i) => (
          <Text key={i} style={[v2.cos, { marginTop: i ? 5 : 0 }, estil ?? {}]}>
            {t(x.replace(/\s*\n\s*/g, " "))}
          </Text>
        ))}
    </View>
  );
}

/** Mocions que no corresponen a cap punt de l'ordre del dia (surten a part al full de vots) */
export function mocionsForaOrdre(c: Ctx): number[] {
  const inf = c.d.informe;
  const punts = new Set(inf.punts.map((p) => clauPunt(p.numero)).filter(Boolean));
  const docs = new Set(inf.punts.map((p) => p.docId).filter(Boolean));
  return inf.mocions.map((m, i) => ((m.puntNumero && punts.has(clauPunt(m.puntNumero))) || (m.docId && docs.has(m.docId)) ? -1 : i)).filter((i) => i >= 0);
}

// ─── Sumari ──────────────────────────────────────────────────────────────────

export function entradesIndex(c: Ctx, parts: DefPart[]): EntradaIndex[] {
  const out: EntradaIndex[] = [];
  const inf = c.d.informe;
  parts.forEach((part, i) => {
    out.push({
      clau: `part-${part.clau}`,
      titol: part.titol,
      nivell: 0,
      num: NUMERALS[i],
    });
    if (part.clau === "ordre") {
      inf.punts.forEach((p, k) => {
        const sv = senseVotacio(p);
        out.push({
          clau: `punt-${k}`,
          titol: retalla(t(p.titol), 68),
          nivell: 1,
          num: p.numero ?? String(k + 1),
          nota: sv ? "Sense votació" : VOT_CURT[p.recomanacioVot],
          notaColor: sv ? C.gris : TONS[COLOR_RECOMANACIO_VOT[p.recomanacioVot]].text,
        });
      });
    } else if (part.clau === "mocions") {
      inf.mocions.forEach((m, k) => {
        out.push({
          clau: `mocio-${k}`,
          titol: retalla(t(m.titol), 68),
          nivell: 1,
          num: m.puntNumero ?? "–",
          nota: VOT_CURT[m.recomanacioVot],
          notaColor: TONS[COLOR_RECOMANACIO_VOT[m.recomanacioVot]].text,
        });
      });
    } else if (part.seccions.length > 1) {
      part.seccions.forEach((s) => out.push({ clau: `sec-${s.clau}`, titol: s.titol, nivell: 1 }));
    }
  });
  return out;
}

export function PaginaSumari({ c }: { c: Ctx }) {
  const parts = partsActives(c.d);
  const entrades = entradesIndex(c, parts);
  return (
    <Page size="A4" style={[v2.pagina, { paddingTop: 64 }]} wrap>
      <View
        style={{
          position: "absolute",
          top: 30,
          left: 50,
          right: 50,
          height: 0.5,
          backgroundColor: C.filet,
        }}
        fixed
      />
      <View
        style={{
          position: "absolute",
          top: 30,
          left: 50,
          width: 26,
          height: 1.6,
          backgroundColor: C.blau,
        }}
        fixed
      />
      <Text style={v2.kicker}>Sumari</Text>
      <Text style={[v2.h1, { marginTop: 4, marginBottom: 6 }]}>{"Contingut del dossier"}</Text>
      <Text style={[v2.entradeta, { maxWidth: 400 }]}>Els títols i els números de pàgina són enllaços. Les seccions sense contingut no surten.</Text>
      <View
        style={{
          height: 1.2,
          backgroundColor: C.tinta,
          marginTop: 10,
          marginBottom: 0,
        }}
      />
      <Index entrades={entrades} p={c.p} />
    </Page>
  );
}

/** Llegenda de les fitxes (a l'obertura de la part de l'ordre del dia) */
export function Llegenda() {
  const vots = RECOMANACIO_VOT;
  return (
    <View
      wrap={false}
      style={{
        marginTop: -6,
        marginBottom: 14,
        backgroundColor: C.paper,
        borderRadius: 4,
        paddingHorizontal: 11,
        paddingVertical: 9,
      }}
    >
      <Text style={[v2.etiqueta, { marginBottom: 7 }]}>Com llegir les fitxes</Text>
      <View style={{ flexDirection: "row" }}>
        <View style={{ flex: 1.3, paddingRight: 14 }}>
          <Text style={[v2.meta, { marginBottom: 4 }]}>Recomanació de vot del nostre grup</Text>
          <Xips>
            {vots.map((v) => (
              <XipVot key={v} vot={v} mida="xs" />
            ))}
          </Xips>
        </View>
        <View style={{ flex: 0.8, paddingRight: 14 }}>
          <Text style={[v2.meta, { marginBottom: 4 }]}>Nivell de risc per al grup</Text>
          <View style={{ flexDirection: "row", gap: 14 }}>
            <NivellRiscTag nivell={1} />
            <NivellRiscTag nivell={2} />
            <NivellRiscTag nivell={3} />
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[v2.meta, { marginBottom: 4 }]}>Requadres de cada punt</Text>
          <Xips>
            <Xip to="sky" text="Què dir" icona="mic" mida="xs" />
            <Xip to="indigo" text="Què preguntar" icona="pregunta" mida="xs" />
            <Xip to="rose" text="Riscos" icona="triangleAlert" mida="xs" />
          </Xips>
        </View>
      </View>
    </View>
  );
}

// ─── Resum executiu ──────────────────────────────────────────────────────────

export function ResumExecutiu({ c }: { c: Ctx }) {
  const { d } = c;
  const r = d.informe.resumExecutiu;
  const sem = r?.semafor;
  const foraOrdre = mocionsForaOrdre(c);
  const filesVot = [
    ...d.informe.punts.map((p, i) => {
      const b = briefingPunt(d.informe, p);
      return {
        clau: `punt-${i}`,
        numero: p.numero ?? String(i + 1),
        titol: p.titol,
        grupId: p.presentatPer?.grupId,
        grupNom: p.presentatPer?.nom,
        vot: senseVotacio(p) ? null : p.recomanacioVot,
        resultat: p.resultatPrevist,
        risc: b.risc,
      };
    }),
    ...foraOrdre.map((k) => {
      const m = d.informe.mocions[k];
      const b = briefingMocio(d.informe, m);
      return {
        clau: `mocio-${k}`,
        numero: m.puntNumero ?? "M",
        titol: m.titol,
        grupId: m.grupId,
        grupNom: m.grupNom,
        vot: m.recomanacioVot,
        resultat: undefined,
        risc: b.risc,
      };
    }),
  ];

  return (
    <View>
      <Avanc />
      {r?.titular ? (
        <View
          style={{
            borderLeftWidth: 3,
            borderLeftColor: C.blau,
            paddingLeft: 14,
            marginBottom: 16,
          }}
          wrap={false}
        >
          <Text style={[v2.kicker, { marginBottom: 4 }]}>La clau del ple</Text>
          <Text
            style={{
              fontFamily: "Serif",
              fontWeight: 300,
              fontSize: 18,
              lineHeight: 1.3,
              color: C.tinta,
            }}
          >
            {t(r.titular)}
          </Text>
        </View>
      ) : (
        <Text style={[v2.entradeta, { marginBottom: 12 }]}>L’informe no inclou cap resum executiu.</Text>
      )}

      {sem || r?.puntsClau.length ? (
        <View style={{ flexDirection: "row" }}>
          {sem ? (
            <View
              wrap={false}
              style={{
                width: 168,
                marginRight: 18,
                backgroundColor: TONS[COLOR_SEMAFOR[sem.global]].fons,
                borderRadius: 4,
                padding: 11,
              }}
            >
              <Text style={[v2.etiqueta, { color: TONS[COLOR_SEMAFOR[sem.global]].text }]}>Semàfor del ple</Text>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  marginTop: 6,
                }}
              >
                <View
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    backgroundColor: TONS[COLOR_SEMAFOR[sem.global]].solid,
                    marginRight: 6,
                  }}
                />
                <Text
                  style={{
                    fontFamily: "Sans",
                    fontWeight: 600,
                    fontSize: 13,
                    color: TONS[COLOR_SEMAFOR[sem.global]].text,
                  }}
                >
                  {SEMAFOR_LABEL[sem.global]}
                </Text>
              </View>
              {sem.oportunitat != null ? (
                <View
                  style={{
                    marginTop: 8,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <Text style={v2.meta}>Oportunitat</Text>
                  <Nivell nivell={sem.oportunitat} to="emerald" />
                </View>
              ) : null}
              {sem.risc != null ? (
                <View
                  style={{
                    marginTop: 4,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <Text style={v2.meta}>Risc per al grup</Text>
                  <Nivell nivell={sem.risc} to="rose" />
                </View>
              ) : null}
              {sem.explicacio ? <Text style={[v2.cosPetit, { marginTop: 8, fontSize: 8.4 }]}>{t(sem.explicacio)}</Text> : null}
            </View>
          ) : null}
          {r?.puntsClau.length ? (
            <View style={{ flex: 1 }}>
              <Text style={[v2.etiqueta, { marginBottom: 6 }]}>Punts clau</Text>
              <Vinyetes items={r.puntsClau.map(t)} gap={5} />
            </View>
          ) : null}
        </View>
      ) : null}

      {r?.prioritats.length ? (
        <View>
          <Sub text="Prioritats, per ordre" icona="flag" style={{ marginTop: 18 }} />
          {r.prioritats.map((x, i) => (
            <View
              key={i}
              wrap={false}
              style={{
                flexDirection: "row",
                paddingVertical: 7,
                borderTopWidth: i ? 0.4 : 0,
                borderTopColor: C.filet2,
              }}
            >
              <Text
                style={{
                  fontFamily: "Sans",
                  fontWeight: 500,
                  fontSize: 17,
                  color: C.blauMig,
                  width: 34,
                  lineHeight: 1,
                }}
              >
                {String(i + 1).padStart(2, "0")}
              </Text>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
                  <Text style={[v2.h3, { flex: 1 }]}>{t(x.titol)}</Text>
                  <Xips style={{ marginLeft: 8 }}>
                    {x.puntNumero ? <Xip to="slate" text={`Punt ${x.puntNumero}`} mida="xs" /> : null}
                    {x.accio ? <Xip to={COLOR_ACCIO_RECOMANADA[x.accio]} text={ACCIO_RECOMANADA_LABEL[x.accio]} mida="xs" /> : null}
                  </Xips>
                </View>
                {x.perque ? <Text style={[v2.cosPetit, { marginTop: 2 }]}>{t(x.perque)}</Text> : null}
                <LiniaFonts c={c} fonts={x.fonts} />
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {filesVot.length ? (
        <View>
          <Sub text="Full de vots" nota={r?.votsResum ? t(r.votsResum) : undefined} icona="listChecks" style={{ marginTop: 18 }} />
          <Taula
            columnes={[
              { titol: "Núm.", w: 30 },
              { titol: "Punt", w: 1 },
              { titol: "Posició", w: 84 },
              { titol: "Resultat previst", w: 106 },
              { titol: "Risc", w: 52 },
              { titol: "Pàg.", w: 26, alinea: "right" },
            ]}
            files={filesVot.map((f) => [
              <Text
                key="n"
                style={{
                  fontFamily: "Sans",
                  fontWeight: 600,
                  fontSize: 8,
                  color: C.blau,
                }}
              >
                {f.numero}
              </Text>,
              <View key="t">
                <Link src={`#${f.clau}`} style={{ textDecoration: "none", color: C.tinta }}>
                  <Text
                    style={{
                      fontFamily: "Serif",
                      fontSize: 8.6,
                      lineHeight: 1.3,
                      color: C.tinta,
                    }}
                  >
                    {retalla(t(f.titol), 120)}
                  </Text>
                </Link>
                {f.grupId || f.grupNom ? (
                  <View style={{ marginTop: 2 }}>
                    <GrupXip c={c} id={f.grupId} nom={f.grupNom} mida="xs" />
                  </View>
                ) : null}
              </View>,
              <XipVot key="v" vot={f.vot} mida="xs" curt />,
              f.resultat ? (
                <Text
                  key="r"
                  style={{
                    fontFamily: "Serif",
                    fontSize: 8,
                    lineHeight: 1.3,
                    color: C.tinta2,
                  }}
                >
                  {retalla(t(f.resultat), 90)}
                </Text>
              ) : (
                <Text key="r" style={[v2.meta, { color: C.gris2 }]}>
                  —
                </Text>
              ),
              f.risc ? (
                <Nivell key="k" nivell={f.risc} to={f.risc === 3 ? "rose" : f.risc === 2 ? "amber" : "slate"} />
              ) : (
                <Text key="k" style={[v2.meta, { color: C.gris2 }]}>
                  —
                </Text>
              ),
              String(c.p.pagina(f.clau) ?? ""),
            ])}
          />
        </View>
      ) : r?.votsResum ? (
        <Requadre to="marca" icona="listChecks" titol="Vots recomanats">
          <Text style={v2.cos}>{t(r.votsResum)}</Text>
        </Requadre>
      ) : null}
    </View>
  );
}

// ─── Objectius de l'equip ────────────────────────────────────────────────────

export function Objectius({ c }: { c: Ctx }) {
  return (
    <Requadre
      to="emerald"
      icona="target"
      titol="Instruccions i objectius de l’equip"
      nota="Tal com els va escriure l’equip al projecte"
      style={{ marginTop: 0 }}
    >
      <Paragrafs text={c.d.preparacio.notes} />
    </Requadre>
  );
}

// ─── Context polític ─────────────────────────────────────────────────────────

export function TextLliure({ c }: { c: Ctx }) {
  return <Paragrafs text={c.d.informe.textLliure} />;
}

export function Context({ c }: { c: Ctx }) {
  const x = c.d.informe.context;
  if (!x) return null;
  return (
    <View>
      <Paragrafs text={x.momentPolitic} />
      {x.correlacioForces ? (
        <Requadre to="marca" icona="scale" titol="Correlació de forces" wrap={false}>
          <Text style={v2.cos}>{t(x.correlacioForces)}</Text>
        </Requadre>
      ) : null}
      {x.temesCalents.length ? (
        <View>
          <Sub text="Temes calents" icona="zap" style={{ marginTop: 16 }} />
          <Taula
            columnes={[
              { titol: "Tema", w: 1.1 },
              { titol: "Intensitat", w: 54 },
              { titol: "Per què ara", w: 2 },
            ]}
            files={x.temesCalents.map((tc) => [
              <View key="t">
                <Text
                  style={{
                    fontFamily: "Serif",
                    fontWeight: 600,
                    fontSize: 8.8,
                    color: C.tinta,
                  }}
                >
                  {t(tc.tema)}
                </Text>
                {tc.eixos.length ? (
                  <Text style={[v2.meta, { fontSize: 6.6, marginTop: 2 }]}>{tc.eixos.map((e) => EIX_PRIORITAT_LABEL[e]).join(" · ")}</Text>
                ) : null}
              </View>,
              tc.intensitat ? <Nivell key="n" nivell={tc.intensitat} to="amber" /> : "—",
              <View key="p">
                <Text
                  style={{
                    fontFamily: "Serif",
                    fontSize: 8.6,
                    lineHeight: 1.35,
                    color: C.tinta,
                  }}
                >
                  {t(tc.perque ?? "")}
                </Text>
                <LiniaFonts c={c} fonts={tc.fonts} style={{ marginTop: 3 }} />
              </View>,
            ])}
          />
        </View>
      ) : null}
      {x.relacioPlensAnteriors.length ? (
        <View>
          <Sub text="Què ve dels plens anteriors" icona="history" style={{ marginTop: 16 }} />
          {x.relacioPlensAnteriors.map((r, i) => (
            <View key={i} style={{ flexDirection: "row", marginTop: i ? 7 : 0 }} wrap={false}>
              <View style={{ width: 78, paddingTop: 1 }}>
                <Text
                  style={{
                    fontFamily: "Sans",
                    fontWeight: 500,
                    fontSize: 7.4,
                    color: C.blau,
                  }}
                >
                  {r.data ? dataLlarga(r.data) || t(r.data) : "—"}
                </Text>
              </View>
              <View
                style={{
                  flex: 1,
                  borderLeftWidth: 0.6,
                  borderLeftColor: C.filet,
                  paddingLeft: 9,
                }}
              >
                <Text style={v2.cos}>{t(r.descripcio)}</Text>
                <LiniaFonts c={c} fonts={r.fonts} />
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {x.novetats.length ? (
        <View>
          <Sub text="Novetats des de l’últim ple" icona="sparkles" style={{ marginTop: 16 }} />
          <Vinyetes items={x.novetats.map(t)} />
        </View>
      ) : null}
    </View>
  );
}
