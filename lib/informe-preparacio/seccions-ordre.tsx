/**
 * Informe PDF de la preparació — fitxes dels punts de l'ordre del dia i de les mocions.
 *
 * Cada punt és una fitxa amb un rail del color del vot recomanat: capçalera
 * (número, tipus, prioritat, qui el presenta), la graella «d'un cop d'ull»
 * (posició · resultat previst · risc · argument clau) i el detall per preparar
 * el debat, amb els requadres «Què dir», «Què preguntar» i «Riscos».
 * Les mocions porten el rail del color del grup que les presenta.
 */

import { Link, Text, View } from "@react-pdf/renderer";
import { COLOR_PRIORITAT, PRIORITAT_LABEL, TIPUS_PUNT_ORDRE_LABEL, type MocioAnalisi, type PuntPreparacio, type RefFont } from "../municipi-preparacio";
import { C, TONS, v2 } from "../informe-comu/estils";
import { Icona } from "../informe-comu/icones";
import { Columnes, Marcador, Nivell, Numerada, Rail, Requadre, Sub, TextLiteral, Xip, Xips } from "../informe-comu/peces";
import { t } from "../informe-ple/util";
import { briefingMocio, briefingPunt, clauPunt, senseVotacio, trobaGrup, type RiscPunt } from "./dades";
import {
  ArgumentsDosCostats,
  BlocEncaix,
  BlocEsmenes,
  BlocPosicionament,
  DadesClau,
  GrupXip,
  LiniaFonts,
  PosicioCela,
  RequadreQueDir,
  RiscCela,
  TaulaPrevisio,
  TaulaVotSeparat,
  TextCela,
  Veredicte,
  toVot,
  type Ctx,
} from "./peces";
import { Paragrafs } from "./seccions-essencial";

/** Fonts que no s'han mostrat ja (mateix tipus i id) */
function fontsNoves(fonts: RefFont[], jaMostrades: RefFont[]): RefFont[] {
  const k = (f: RefFont) => `${f.tipus}:${f.id ?? f.url ?? f.titol ?? ""}`;
  const vist = new Set(jaMostrades.map(k));
  return fonts.filter((f) => !vist.has(k(f)));
}

function RequadreRiscos({ riscos }: { riscos: RiscPunt[] }) {
  if (!riscos.length) return null;
  return (
    <Requadre to="rose" icona="triangleAlert" titol="Riscos" nota={riscos.length > 1 ? `${riscos.length} identificats` : undefined}>
      {riscos.map((r, i) => (
        <View key={i} style={{ marginTop: i ? 7 : 0 }} wrap={false}>
          <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
            <Text style={[v2.cos, { fontWeight: 600, flex: 1 }]}>{t(r.titol)}</Text>
            {r.gravetat ? (
              <View style={{ marginLeft: 8, marginTop: 2 }}>
                <Nivell nivell={r.gravetat} to="rose" />
              </View>
            ) : null}
          </View>
          {r.descripcio ? <Text style={[v2.cosPetit, { marginTop: 1 }]}>{t(r.descripcio)}</Text> : null}
          {r.comNeutralitzar ? (
            <Text style={[v2.cosPetit, { marginTop: 2 }]}>
              <Text
                style={{
                  fontFamily: "Sans",
                  fontWeight: 600,
                  fontSize: 6.4,
                  color: TONS.rose.text,
                }}
              >
                {"COM NEUTRALITZAR-HO  "}
              </Text>
              {t(r.comNeutralitzar)}
            </Text>
          ) : null}
          {r.respostaPreparada ? (
            <TextLiteral text={`«${t(r.respostaPreparada).replace(/^[«"“]+|[»"”]+$/g, "")}»`} mida={8.8} style={{ borderLeftColor: TONS.rose.filet }} />
          ) : null}
        </View>
      ))}
    </Requadre>
  );
}

function RequadrePreguntes({ preguntes }: { preguntes: string[] }) {
  if (!preguntes.length) return null;
  return (
    <Requadre to="indigo" icona="pregunta" titol="Què preguntar al govern">
      <Numerada items={preguntes.map(t)} color={TONS.indigo.text} />
    </Requadre>
  );
}

function RequadreCondicions({ text }: { text: string | undefined }) {
  if (!text) return null;
  return (
    <Requadre to="slate" icona="lightbulb" titol="Què faria canviar el vot" wrap={false}>
      <Text style={v2.cos}>{t(text)}</Text>
    </Requadre>
  );
}

// ─── Punt ────────────────────────────────────────────────────────────────────

function FitxaPunt({ c, p, i }: { c: Ctx; p: PuntPreparacio; i: number }) {
  const inf = c.d.informe;
  const b = briefingPunt(inf, p);
  const sv = senseVotacio(p);
  const to = TONS[sv ? "slate" : toVot(p.recomanacioVot)];
  const num = p.numero ?? String(i + 1);
  const pr = p.presentatPer;
  const pagMocio = b.mocioIndex != null ? c.p.pagina(`mocio-${b.mocioIndex}`) : undefined;

  return (
    <Rail color={to.solid} style={{ marginTop: i ? 30 : 4 }}>
      {/* Capçalera + graella d'un cop d'ull: sempre junts */}
      <View wrap={false} id={`punt-${i}`}>
        <Marcador clau={`punt-${i}`} p={c.p} />
        <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
          <Text
            style={{
              fontFamily: "Sans",
              fontWeight: 600,
              fontSize: 24,
              lineHeight: 1,
              color: to.text,
              width: num.length > 2 ? 52 : 36,
            }}
          >
            {num}
          </Text>
          <View style={{ flex: 1 }}>
            <Xips style={{ marginBottom: 4 }}>
              <Text style={[v2.kicker, { color: C.gris, marginRight: 2 }]}>{TIPUS_PUNT_ORDRE_LABEL[p.tipus]}</Text>
              {p.prioritat ? <Xip to={COLOR_PRIORITAT[p.prioritat]} text={`Prioritat ${PRIORITAT_LABEL[p.prioritat].toLowerCase()}`} mida="xs" /> : null}
              {pr && (pr.grupId || pr.nom) ? (
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <Text style={[v2.meta, { marginRight: 3, marginLeft: 2 }]}>Presenta</Text>
                  <GrupXip c={c} id={pr.grupId} nom={pr.nom} mida="xs" />
                </View>
              ) : null}
              {pr?.esPropi ? <Xip to="marca" text="Iniciativa nostra" mida="xs" /> : pr?.esGovern ? <Xip to="slate" text="Govern" mida="xs" /> : null}
            </Xips>
            <Text style={v2.h2}>{t(p.titol)}</Text>
            {p.resum ? <Text style={[v2.cosPetit, { marginTop: 4, color: C.gris }]}>{t(p.resum)}</Text> : null}
          </View>
        </View>
        <Veredicte
          celes={[
            {
              etiqueta: "La nostra posició",
              contingut: <PosicioCela vot={sv ? null : p.recomanacioVot} confianca={b.confianca} />,
              to: sv ? "slate" : toVot(p.recomanacioVot),
              flex: 1,
            },
            {
              etiqueta: "Resultat previst",
              contingut: <TextCela text={p.resultatPrevist} />,
              flex: 1.05,
            },
            {
              etiqueta: "Risc per al grup",
              contingut: <RiscCela nivell={b.risc} n={b.nRiscos} />,
              flex: 0.85,
            },
            {
              etiqueta: "Argument clau",
              contingut: <TextCela text={b.argumentClau} buit="—" mida={8.4} />,
              flex: 1.75,
            },
          ]}
        />
        {b.mocioIndex != null ? (
          <Link src={`#mocio-${b.mocioIndex}`} style={{ textDecoration: "none" }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginTop: 5,
              }}
            >
              <Icona nom="arrowRight" mida={7} color={C.blau} gruix={2.4} />
              <Text
                style={{
                  fontFamily: "Sans",
                  fontSize: 7,
                  color: C.blau,
                  marginLeft: 3,
                }}
              >
                {`Anàlisi completa de la moció${pagMocio ? ` a la pàgina ${pagMocio}` : " a la part de mocions"}`}
              </Text>
            </View>
          </Link>
        ) : null}
      </View>

      {/* Detall */}
      {p.analisi ? (
        <View>
          <Sub text="Anàlisi" icona="search" style={{ marginTop: 14 }} />
          <Paragrafs text={p.analisi} />
        </View>
      ) : null}
      {p.temes.length ? (
        <Xips style={{ marginTop: 8 }}>
          <Text style={[v2.etiqueta, { marginRight: 2 }]}>Temes</Text>
          {p.temes.map((x, k) => (
            <Xip key={k} to="slate" text={t(x)} mida="xs" />
          ))}
        </Xips>
      ) : null}
      <BlocEncaix c={c} encaix={p.encaix} />
      {p.justificacioVot ? (
        <View>
          <Sub text="Per què aquest vot" icona="scale" />
          <Paragrafs text={p.justificacioVot} />
        </View>
      ) : null}
      <RequadreCondicions text={p.condicions} />
      <TaulaVotSeparat files={p.votSeparat} />
      <BlocPosicionament c={c} pos={p.posicionamentPartit} />
      <TaulaPrevisio c={c} files={p.previsioVotsAltresGrups} />
      <ArgumentsDosCostats aFavor={p.argumentsAFavor} enContra={p.argumentsEnContra} />
      <BlocEsmenes esmenes={p.esmenes} />
      <RequadreQueDir c={c} iv={p.intervencioSuggerida} />
      <RequadrePreguntes preguntes={b.preguntes} />
      <RequadreRiscos riscos={b.riscos} />
      <DadesClau c={c} dades={p.dadesClau} />
      <LiniaFonts
        c={c}
        fonts={fontsNoves(
          p.fonts,
          p.dadesClau.flatMap((x) => x.fonts),
        )}
        style={{ marginTop: 10 }}
      />
    </Rail>
  );
}

export function Punts({ c }: { c: Ctx }) {
  return (
    <View>
      {c.d.informe.punts.map((p, i) => (
        <FitxaPunt key={i} c={c} p={p} i={i} />
      ))}
    </View>
  );
}

// ─── Moció ───────────────────────────────────────────────────────────────────

function FitxaMocio({ c, m, k }: { c: Ctx; m: MocioAnalisi; k: number }) {
  const inf = c.d.informe;
  const g = trobaGrup(c.d.grups, m.grupId, m.grupNom);
  const b = briefingMocio(inf, m);
  const iPunt = inf.punts.findIndex((p) => (m.docId && p.docId === m.docId) || (m.puntNumero && clauPunt(p.numero) === clauPunt(m.puntNumero)));
  const pagPunt = iPunt >= 0 ? c.p.pagina(`punt-${iPunt}`) : undefined;
  const ec = m.explicacioCiutadania;

  return (
    <Rail color={g?.color ?? C.filet} style={{ marginTop: k ? 30 : 4 }}>
      <View wrap={false} id={`mocio-${k}`}>
        <Marcador clau={`mocio-${k}`} p={c.p} />
        <Xips style={{ marginBottom: 4 }}>
          <Text style={[v2.kicker, { color: C.gris, marginRight: 2 }]}>{m.puntNumero ? `Moció · punt ${m.puntNumero}` : "Moció"}</Text>
          {g || m.grupNom ? <GrupXip c={c} id={m.grupId} nom={m.grupNom} llarg mida="xs" /> : null}
          {g?.govern ? <Xip to="slate" text="Grup de govern" mida="xs" /> : null}
        </Xips>
        <Text style={v2.h2}>{t(m.titol)}</Text>
        {m.resum ? <Text style={[v2.cosPetit, { marginTop: 4, color: C.gris }]}>{t(m.resum)}</Text> : null}
        <Veredicte
          celes={[
            {
              etiqueta: "La nostra posició",
              contingut: <PosicioCela vot={m.recomanacioVot} confianca={b.confianca} />,
              to: toVot(m.recomanacioVot),
              flex: 1,
            },
            {
              etiqueta: "El que realment busca",
              contingut: <TextCela text={m.objectiuReal} buit="—" mida={8.2} />,
              flex: 1.45,
            },
            {
              etiqueta: "Risc per al grup",
              contingut: <RiscCela nivell={b.risc} n={b.nRiscos} />,
              flex: 0.85,
            },
            {
              etiqueta: "El vot en una frase",
              contingut: <TextCela text={ec?.missatgeCurt ?? b.argumentClau} buit="—" mida={8.2} />,
              flex: 1.45,
            },
          ]}
        />
        {iPunt >= 0 ? (
          <Link src={`#punt-${iPunt}`} style={{ textDecoration: "none" }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginTop: 5,
              }}
            >
              <Icona nom="arrowRight" mida={7} color={C.blau} gruix={2.4} />
              <Text
                style={{
                  fontFamily: "Sans",
                  fontSize: 7,
                  color: C.blau,
                  marginLeft: 3,
                }}
              >{`Fitxa del punt ${inf.punts[iPunt].numero ?? iPunt + 1}${pagPunt ? ` a la pàgina ${pagPunt}` : ""}`}</Text>
            </View>
          </Link>
        ) : null}
      </View>

      {m.acordsProposats.length ? (
        <View>
          <Sub text="Acords que proposa" icona="gavel" style={{ marginTop: 14 }} />
          <Numerada items={m.acordsProposats.map(t)} />
        </View>
      ) : null}
      {/* L'objectiu real ja surt a la graella: el bloc només té sentit si hi ha el declarat per contrastar-los */}
      {m.objectiuDeclarat ? (
        <View wrap={false}>
          <Sub text={m.objectiuReal ? "Objectiu declarat i objectiu real" : "Objectiu declarat"} icona="target" />
          <Columnes>
            {[
              <View
                key="d"
                style={{
                  backgroundColor: C.paper,
                  borderRadius: 3,
                  padding: 8,
                  minHeight: 40,
                }}
              >
                <Text style={[v2.etiqueta, { fontSize: 6, marginBottom: 3 }]}>El que diu que vol</Text>
                <Text style={v2.cosPetit}>{m.objectiuDeclarat ? t(m.objectiuDeclarat) : "—"}</Text>
              </View>,
              m.objectiuReal ? (
                <View
                  key="r"
                  style={{
                    backgroundColor: TONS.orange.fons,
                    borderRadius: 3,
                    padding: 8,
                    minHeight: 40,
                  }}
                >
                  <Text style={[v2.etiqueta, { fontSize: 6, marginBottom: 3, color: TONS.orange.text }]}>El que busca en realitat</Text>
                  <Text style={v2.cosPetit}>{t(m.objectiuReal)}</Text>
                </View>
              ) : null,
            ]}
          </Columnes>
        </View>
      ) : null}
      {m.trampes.length ? (
        <Requadre to="rose" icona="shieldAlert" titol={m.trampes.length === 1 ? "Trampa política" : `Trampes polítiques (${m.trampes.length})`}>
          {m.trampes.map((x, i) => (
            <View key={i} style={{ marginTop: i ? 6 : 0 }} wrap={false}>
              <Text style={v2.cos}>{t(x.descripcio)}</Text>
              {x.comEvitar ? (
                <Text style={[v2.cosPetit, { marginTop: 2 }]}>
                  <Text
                    style={{
                      fontFamily: "Sans",
                      fontWeight: 600,
                      fontSize: 6.4,
                      color: TONS.rose.text,
                    }}
                  >
                    {"COM EVITAR-LA  "}
                  </Text>
                  {t(x.comEvitar)}
                </Text>
              ) : null}
            </View>
          ))}
        </Requadre>
      ) : null}
      <BlocEncaix c={c} encaix={m.encaix} />
      {m.justificacioVot ? (
        <View>
          <Sub text="Per què aquest vot" icona="scale" />
          <Paragrafs text={m.justificacioVot} />
        </View>
      ) : null}
      <TaulaVotSeparat files={m.votSeparat} />
      <BlocPosicionament c={c} pos={m.posicionamentPartit} />
      <TaulaPrevisio c={c} files={m.previsioVotsAltresGrups} />
      <BlocEsmenes esmenes={m.esmenes} />
      {ec && (ec.missatgeCurt || ec.textXarxes || ec.perQueNoEsContradiccio) ? (
        <Requadre to="emerald" icona="megaphone" titol="Com explicar el vot">
          {ec.missatgeCurt ? <Text style={[v2.cos, { fontWeight: 600 }]}>{t(ec.missatgeCurt)}</Text> : null}
          {ec.textXarxes ? (
            <View style={{ marginTop: 5 }}>
              <Text style={[v2.etiqueta, { fontSize: 6, color: TONS.emerald.text, marginBottom: 1 }]}>Text per a xarxes</Text>
              <TextLiteral text={t(ec.textXarxes)} mida={9} style={{ borderLeftColor: TONS.emerald.filet }} />
            </View>
          ) : null}
          {ec.perQueNoEsContradiccio ? (
            <View style={{ marginTop: 5 }}>
              <Text style={[v2.etiqueta, { fontSize: 6, color: TONS.emerald.text, marginBottom: 1 }]}>Si ens acusen d’incoherència</Text>
              <Text style={v2.cosPetit}>{t(ec.perQueNoEsContradiccio)}</Text>
            </View>
          ) : null}
        </Requadre>
      ) : null}
      <RequadreQueDir c={c} iv={m.intervencioSuggerida} />
      <LiniaFonts c={c} fonts={m.fonts} style={{ marginTop: 10 }} />
    </Rail>
  );
}

export function Mocions({ c }: { c: Ctx }) {
  return (
    <View>
      {c.d.informe.mocions.map((m, k) => (
        <FitxaMocio key={k} c={c} m={m} k={k} />
      ))}
    </View>
  );
}
