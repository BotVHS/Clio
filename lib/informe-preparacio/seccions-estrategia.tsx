/**
 * Informe PDF de la preparació — estratègia i missatge: argumentari, mocions
 * pròpies, aliances de vot, aprofitament de la transversal, comunicació i riscos.
 */

import { Text, View } from "@react-pdf/renderer";
import {
  APLICACIO_TRANSVERSAL_LABEL,
  CANAL_COMUNICACIO_LABEL,
  COLOR_GRAVETAT,
  COLOR_PRIORITAT,
  COLOR_TIPUS_ALIANCA,
  COLOR_TIPUS_TRANSVERSAL,
  GRAVETAT_LABEL,
  MOMENT_COMUNICACIO_LABEL,
  PRIORITAT_LABEL,
  TIPUS_ALIANCA_LABEL,
  TIPUS_RISC_LABEL,
  TIPUS_TRANSVERSAL_LABEL,
  ordenarRiscos,
  type MomentComunicacio,
} from "../municipi-preparacio";
import { C, TONS, v2 } from "../informe-comu/estils";
import { Avanc, Barra, Nivell, Numerada, Paragraf, Requadre, Sub, Taula, Targeta, TextLiteral, Vinyetes, Xip, Xips } from "../informe-comu/peces";
import { dataLlarga, t } from "../informe-ple/util";
import { BlocEncaix, DadesClau, GrupXip, LiniaFonts, pctText, type Ctx } from "./peces";
import { Paragrafs } from "./seccions-essencial";

// ─── Argumentari ─────────────────────────────────────────────────────────────

export function Argumentari({ c }: { c: Ctx }) {
  return (
    <View>
      {c.d.informe.argumentari.map((a, i) => (
        <View key={i} style={{ marginTop: i ? 20 : 0 }}>
          <Avanc />
          <View wrap={false} minPresenceAhead={50}>
            <Text style={[v2.kicker, { color: C.gris }]}>{t(a.tema)}</Text>
            <View
              style={{
                borderLeftWidth: 3,
                borderLeftColor: C.blau,
                paddingLeft: 11,
                marginTop: 4,
              }}
            >
              <Text
                style={{
                  fontFamily: "Serif",
                  fontWeight: 600,
                  fontSize: 12.5,
                  lineHeight: 1.3,
                  color: C.tinta,
                }}
              >
                {t(a.missatgeClau)}
              </Text>
            </View>
          </View>
          {a.frases.length ? (
            <View>
              <Sub text="Frases per citar" icona="quote" />
              <Vinyetes items={a.frases.map((f) => `«${t(f).replace(/^[«"“]+|[»"”]+$/g, "")}»`)} estil={{ fontStyle: "italic" }} />
            </View>
          ) : null}
          <DadesClau c={c} dades={a.dades} titol="Dades de suport" />
          {a.repliques.length ? (
            <View>
              <Sub text="Rèpliques preparades" icona="messagesSquare" />
              <Taula
                columnes={[
                  { titol: "Si diuen…", w: 1 },
                  { titol: "Grup", w: 56 },
                  { titol: "Responem", w: 1.25 },
                ]}
                files={a.repliques.map((r) => [
                  <Text
                    key="a"
                    style={{
                      fontFamily: "Serif",
                      fontStyle: "italic",
                      fontSize: 8.4,
                      lineHeight: 1.35,
                      color: C.tinta2,
                    }}
                  >
                    {t(r.argumentPrevist)}
                  </Text>,
                  r.grupId ? <GrupXip key="g" c={c} id={r.grupId} mida="xs" /> : "—",
                  <View key="r">
                    <Text
                      style={{
                        fontFamily: "Serif",
                        fontSize: 8.6,
                        lineHeight: 1.35,
                        color: C.tinta,
                      }}
                    >
                      {t(r.resposta)}
                    </Text>
                    <LiniaFonts c={c} fonts={r.fonts} style={{ marginTop: 2 }} />
                  </View>,
                ])}
              />
            </View>
          ) : null}
          {a.evitar.length ? (
            <Requadre to="rose" icona="circleX" titol="Què evitar dir" wrap={false}>
              <Vinyetes items={a.evitar.map(t)} color={TONS.rose.solid} estil={{ fontSize: 9 }} />
            </Requadre>
          ) : null}
          <LiniaFonts c={c} fonts={a.fonts} />
        </View>
      ))}
    </View>
  );
}

// ─── Mocions pròpies ─────────────────────────────────────────────────────────

export function MocionsPropostes({ c }: { c: Ctx }) {
  return (
    <View>
      {c.d.informe.mocionsPropostes.map((m, i) => (
        <Targeta
          key={i}
          wrap
          style={{
            marginTop: i ? 12 : 0,
            borderTopWidth: 2,
            borderTopColor: C.blau,
          }}
        >
          <View wrap={false} minPresenceAhead={60}>
            <Xips style={{ marginBottom: 4 }}>
              <Xip to={COLOR_PRIORITAT[m.prioritat]} text={`Prioritat ${PRIORITAT_LABEL[m.prioritat].toLowerCase()}`} mida="xs" />
              {m.momentRecomanat ? <Xip to="marca" text={t(m.momentRecomanat)} icona="calendarDays" mida="xs" /> : null}
            </Xips>
            <Text style={v2.h3}>{t(m.titol)}</Text>
          </View>
          <Paragraf etiqueta="Per què ara" text={m.oportunitat ? t(m.oportunitat) : null} />
          {m.exposicioMotius ? (
            <View style={{ marginTop: 7 }}>
              <Text style={[v2.etiqueta, { marginBottom: 2.5 }]}>Exposició de motius</Text>
              <Paragrafs text={m.exposicioMotius} estil={{ fontSize: 9 }} />
            </View>
          ) : null}
          {m.acords.length ? (
            <View style={{ marginTop: 7 }}>
              <Text style={[v2.etiqueta, { marginBottom: 3 }]}>Acords</Text>
              <Numerada items={m.acords.map(t)} />
            </View>
          ) : null}
          <BlocEncaix c={c} encaix={m.encaix} />
          {m.suportsPossibles.length ? (
            <View>
              <Sub text="Suports possibles" icona="handshake" />
              <Taula
                columnes={[
                  { titol: "Grup", w: 96 },
                  { titol: "Prob.", w: 36, alinea: "right" },
                  { titol: "Motiu", w: 1 },
                ]}
                files={m.suportsPossibles.map((s) => [
                  <GrupXip key="g" c={c} id={s.grupId} nom={s.nom} mida="xs" />,
                  s.probabilitat != null ? pctText(s.probabilitat) : "—",
                  s.motiu ? t(s.motiu) : "",
                ])}
              />
            </View>
          ) : null}
          <Paragraf etiqueta="Rendibilitat comunicativa" text={m.rendibilitatComunicativa ? t(m.rendibilitatComunicativa) : null} />
          <LiniaFonts c={c} fonts={m.fonts} />
        </Targeta>
      ))}
    </View>
  );
}

// ─── Aliances ────────────────────────────────────────────────────────────────

export function Aliances({ c }: { c: Ctx }) {
  return (
    <Taula
      columnes={[
        { titol: "Grup", w: 96 },
        { titol: "Tipus", w: 62 },
        { titol: "Punts", w: 46 },
        { titol: "Com aprofitar-ho i cost", w: 1 },
      ]}
      files={c.d.informe.aliancesVot.map((a) => [
        <GrupXip key="g" c={c} id={a.grupId} nom={a.nom} mida="xs" />,
        <Xip key="t" to={COLOR_TIPUS_ALIANCA[a.tipus]} text={TIPUS_ALIANCA_LABEL[a.tipus]} mida="xs" />,
        a.punts.length ? a.punts.join(", ") : "—",
        <View key="d">
          {a.descripcio ? (
            <Text
              style={{
                fontFamily: "Serif",
                fontSize: 8.6,
                lineHeight: 1.35,
                color: C.tinta,
              }}
            >
              {t(a.descripcio)}
            </Text>
          ) : null}
          {a.comAprofitarHo ? (
            <Text
              style={{
                fontFamily: "Serif",
                fontSize: 8.4,
                lineHeight: 1.35,
                color: C.tinta2,
                marginTop: 2,
              }}
            >
              <Text
                style={{
                  fontFamily: "Sans",
                  fontWeight: 600,
                  fontSize: 6.2,
                  color: TONS.emerald.text,
                }}
              >
                {"APROFITAR  "}
              </Text>
              {t(a.comAprofitarHo)}
            </Text>
          ) : null}
          {a.risc ? (
            <Text
              style={{
                fontFamily: "Serif",
                fontSize: 8.4,
                lineHeight: 1.35,
                color: C.tinta2,
                marginTop: 2,
              }}
            >
              <Text
                style={{
                  fontFamily: "Sans",
                  fontWeight: 600,
                  fontSize: 6.2,
                  color: TONS.rose.text,
                }}
              >
                {"COST  "}
              </Text>
              {t(a.risc)}
            </Text>
          ) : null}
          <LiniaFonts c={c} fonts={a.fonts} style={{ marginTop: 2 }} />
        </View>,
      ])}
    />
  );
}

// ─── Transversal ─────────────────────────────────────────────────────────────

export function Transversal({ c }: { c: Ctx }) {
  return (
    <View>
      {c.d.informe.aprofitamentTransversal.map((x, i) => (
        <View
          key={i}
          style={{
            paddingVertical: 9,
            borderTopWidth: i ? 0.4 : 0,
            borderTopColor: C.filet2,
          }}
        >
          <Avanc />
          <View wrap={false} minPresenceAhead={40}>
            <Xips style={{ marginBottom: 4 }}>
              <Xip to={COLOR_TIPUS_TRANSVERSAL[x.tipus]} text={TIPUS_TRANSVERSAL_LABEL[x.tipus]} mida="xs" />
              {x.aplicacio ? <Xip to="slate" text={APLICACIO_TRANSVERSAL_LABEL[x.aplicacio]} mida="xs" /> : null}
              {x.puntNumero ? <Xip to="slate" text={`Punt ${x.puntNumero}`} mida="xs" /> : null}
              {!x.vigent ? <Xip to="rose" text="Superat pels fets" mida="xs" /> : null}
              {x.caldriaRevalidar ? <Xip to="amber" text="Cal revalidar-ho" icona="triangleAlert" mida="xs" /> : null}
              {x.dataTall ? <Text style={[v2.meta, { marginLeft: 2 }]}>{`Dades fins al ${dataLlarga(x.dataTall) || t(x.dataTall)}`}</Text> : null}
            </Xips>
            <Text style={v2.h3}>{t(x.titol)}</Text>
          </View>
          {x.descripcio ? <Text style={[v2.cosPetit, { marginTop: 2 }]}>{t(x.descripcio)}</Text> : null}
          <View
            style={{
              marginTop: 5,
              borderLeftWidth: 1.6,
              borderLeftColor: TONS.emerald.solid,
              paddingLeft: 8,
            }}
          >
            <Text style={[v2.etiqueta, { fontSize: 6, color: TONS.emerald.text, marginBottom: 1 }]}>Com aplicar-ho en aquest ple</Text>
            <Text style={v2.cos}>{t(x.comAplicarHo)}</Text>
          </View>
          {x.motiuRevalidacio ? (
            <Text style={[v2.meta, { marginTop: 4, color: TONS.amber.text }]}>{`Per què cal revalidar-ho: ${t(x.motiuRevalidacio)}`}</Text>
          ) : null}
          {x.confianca != null ? (
            <View style={{ marginTop: 4 }}>
              <Barra valor={x.confianca} etiqueta="Confiança" amplada={40} />
            </View>
          ) : null}
          <LiniaFonts c={c} fonts={x.fonts} />
        </View>
      ))}
    </View>
  );
}

// ─── Comunicació ─────────────────────────────────────────────────────────────

const ORDRE_MOMENT: MomentComunicacio[] = ["ABANS", "DURANT", "DESPRES"];

export function Comunicacio({ c }: { c: Ctx }) {
  const x = c.d.informe.comunicacio;
  if (!x) return null;
  const perMoment = ORDRE_MOMENT.map((m) => ({
    m,
    items: x.publicacions.filter((p) => p.moment === m),
  })).filter((g) => g.items.length);
  return (
    <View>
      {x.missatgeCentral ? (
        <View
          wrap={false}
          style={{
            backgroundColor: TONS.marca.fons,
            borderRadius: 4,
            padding: 12,
            marginBottom: 6,
          }}
        >
          <Text style={[v2.etiqueta, { color: TONS.marca.text }]}>El missatge que ha de quedar</Text>
          <Text
            style={{
              fontFamily: "Serif",
              fontWeight: 600,
              fontSize: 13,
              lineHeight: 1.3,
              color: C.tinta,
              marginTop: 4,
            }}
          >
            {t(x.missatgeCentral)}
          </Text>
        </View>
      ) : null}
      {perMoment.map((g) => (
        <View key={g.m}>
          <Sub text={`Publicacions · ${MOMENT_COMUNICACIO_LABEL[g.m].toLowerCase()}`} icona="megaphone" />
          {g.items.map((p, i) => (
            <View key={i} style={{ marginTop: i ? 8 : 0 }} wrap={false}>
              <Xips style={{ marginBottom: 3 }}>
                <Xip to="sky" text={CANAL_COMUNICACIO_LABEL[p.canal]} mida="xs" />
                {p.puntNumero ? <Xip to="slate" text={`Punt ${p.puntNumero}`} mida="xs" /> : null}
                <Text style={[v2.meta, { marginLeft: 2 }]}>{`${p.text.length} caràcters`}</Text>
              </Xips>
              <TextLiteral text={t(p.text)} mida={9.2} />
              {p.suggerimentVisual ? <Text style={[v2.meta, { marginTop: 3 }]}>{`Visual: ${t(p.suggerimentVisual)}`}</Text> : null}
              <LiniaFonts c={c} fonts={p.fonts} />
            </View>
          ))}
        </View>
      ))}
      {x.titularsPremsa.length ? (
        <View>
          <Sub text="Titulars per a la premsa" icona="fileText" />
          <Vinyetes items={x.titularsPremsa.map(t)} estil={{ fontWeight: 600 }} />
        </View>
      ) : null}
      {x.notaPremsa ? (
        <View
          style={{
            marginTop: 12,
            borderWidth: 0.6,
            borderColor: C.filet,
            borderRadius: 3,
            padding: 12,
          }}
        >
          <Text style={[v2.etiqueta, { color: TONS.marca.text, marginBottom: 5 }]}>Esborrany de nota de premsa</Text>
          <Text
            style={{
              fontFamily: "Serif",
              fontWeight: 600,
              fontSize: 13,
              lineHeight: 1.25,
              color: C.tinta,
            }}
          >
            {t(x.notaPremsa.titular)}
          </Text>
          {x.notaPremsa.subtitol ? <Text style={[v2.entradeta, { marginTop: 4 }]}>{t(x.notaPremsa.subtitol)}</Text> : null}
          {x.notaPremsa.cos ? (
            <View style={{ marginTop: 7 }}>
              <Paragrafs text={x.notaPremsa.cos} estil={{ fontSize: 9.2 }} />
            </View>
          ) : null}
          {x.notaPremsa.cites.map((q, i) => (
            <TextLiteral key={i} text={`«${t(q).replace(/^[«"“]+|[»"”]+$/g, "")}»`} mida={9.2} style={{ marginTop: 6 }} />
          ))}
        </View>
      ) : null}
      {x.momentsRetallar.length ? (
        <View>
          <Sub text="Moments per retallar en vídeo" icona="target" />
          <Taula
            columnes={[
              { titol: "Punt", w: 34 },
              { titol: "Moment", w: 1.3 },
              { titol: "Per què", w: 1 },
            ]}
            files={x.momentsRetallar.map((m) => [m.puntNumero ?? "—", t(m.descripcio), m.perque ? t(m.perque) : ""])}
          />
        </View>
      ) : null}
      {x.hashtags.length ? (
        <Xips style={{ marginTop: 10 }}>
          <Text style={[v2.etiqueta, { marginRight: 2 }]}>Etiquetes</Text>
          {x.hashtags.map((h, i) => (
            <Xip key={i} to="sky" text={h.startsWith("#") ? h : `#${h}`} mida="xs" />
          ))}
        </Xips>
      ) : null}
    </View>
  );
}

// ─── Riscos ──────────────────────────────────────────────────────────────────

export function Riscos({ c }: { c: Ctx }) {
  const items = ordenarRiscos(c.d.informe.riscos);
  return (
    <View>
      {items.map((r, i) => {
        const to = TONS[COLOR_GRAVETAT[r.gravetat] ?? "slate"];
        return (
          <View
            key={i}
            style={{
              flexDirection: "row",
              paddingVertical: 9,
              borderTopWidth: i ? 0.4 : 0,
              borderTopColor: C.filet2,
            }}
          >
            <View style={{ width: 70, paddingRight: 8 }}>
              <Nivell nivell={r.gravetat} to={COLOR_GRAVETAT[r.gravetat] ?? "slate"} />
              <Text
                style={{
                  fontFamily: "Sans",
                  fontWeight: 600,
                  fontSize: 6.6,
                  color: to.text,
                  marginTop: 3,
                }}
              >{`Gravetat ${GRAVETAT_LABEL[r.gravetat]?.toLowerCase() ?? ""}`}</Text>
              {r.probabilitat != null ? <Text style={[v2.meta, { fontSize: 6.6, marginTop: 1 }]}>{`Probabilitat ${pctText(r.probabilitat)}`}</Text> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Avanc />
              <View wrap={false}>
                <Xips style={{ marginBottom: 3 }}>
                  <Xip to="rose" text={TIPUS_RISC_LABEL[r.tipus]} mida="xs" />
                  {r.puntNumero ? <Xip to="slate" text={`Punt ${r.puntNumero}`} mida="xs" /> : null}
                </Xips>
                <Text style={v2.h3}>{t(r.titol)}</Text>
              </View>
              {r.descripcio ? <Text style={[v2.cosPetit, { marginTop: 2 }]}>{t(r.descripcio)}</Text> : null}
              <Paragraf etiqueta="Com neutralitzar-ho" text={r.comNeutralitzar ? t(r.comNeutralitzar) : null} style={{ marginTop: 5 }} />
              {r.respostaPreparada ? (
                <View style={{ marginTop: 5 }}>
                  <Text style={[v2.etiqueta, { fontSize: 6 }]}>Resposta si surt</Text>
                  <TextLiteral text={`«${t(r.respostaPreparada).replace(/^[«"“]+|[»"”]+$/g, "")}»`} mida={9} />
                </View>
              ) : null}
              <LiniaFonts c={c} fonts={r.fonts} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
