/**
 * Informe PDF de la preparació — control del govern: fiscalització, preguntes,
 * precs, sol·licituds d'informació, contradiccions, compromisos i promeses.
 */

import type { ReactNode } from "react";
import { Text, View } from "@react-pdf/renderer";
import {
  ACCIO_RECOMANADA_LABEL,
  AVIS_COMPROMISOS_INCOMPLERTS,
  COLOR_ACCIO_RECOMANADA,
  COLOR_ESTAT_COMPROMIS,
  COLOR_GRAVETAT,
  COLOR_PRIORITAT,
  COLOR_TIPUS_FISCALITZACIO,
  ESTAT_COMPROMIS_LABEL,
  GRAVETAT_LABEL,
  PRIORITAT_LABEL,
  TIPUS_CONTRADICCIO_LABEL,
  TIPUS_FISCALITZACIO_LABEL,
  TIPUS_PREGUNTA_LABEL,
  US_PROMESA_LABEL,
  ordenarFiscalitzacio,
  ordenarPerPrioritat,
  type AccioRecomanada,
  type Prioritat,
} from "../municipi-preparacio";
import type { EstatCompromis } from "../municipi-plens-ia";
import { C, TONS, v2 } from "../informe-comu/estils";
import { Avanc, Barra, Columnes, Nivell, Paragraf, Requadre, Sub, Taula, Targeta, TextLiteral, Vinyetes, Xip, Xips } from "../informe-comu/peces";
import { dataCurta, t } from "../informe-ple/util";
import { BlocEncaix, LiniaFonts, euros, type Ctx } from "./peces";

const nivellTo = (g: number) => COLOR_GRAVETAT[g] ?? "slate";

function XipAccio({ accio }: { accio: AccioRecomanada }) {
  return <Xip to={COLOR_ACCIO_RECOMANADA[accio]} text={ACCIO_RECOMANADA_LABEL[accio]} mida="xs" />;
}

function XipPrioritat({ prioritat }: { prioritat: Prioritat }) {
  return <Xip to={COLOR_PRIORITAT[prioritat]} text={`Prioritat ${PRIORITAT_LABEL[prioritat].toLowerCase()}`} mida="xs" />;
}

/** Destinatari d'una pregunta o d'un prec */
function destinatari(c: Ctx, x: { regidorId?: string; nom?: string; area?: string } | undefined): string {
  if (!x) return "";
  const r = x.regidorId ? c.d.regidors.find((y) => y.id === x.regidorId) : undefined;
  return [r?.nom ?? x.nom, r?.carrec ?? x.area]
    .filter(Boolean)
    .map((s) => t(s))
    .join(", ");
}

/** Numeració gran al marge esquerre per a llistes d'elements (P1, P2...) */
function ElementNumerat({ id, children, color = C.blau }: { id: string; children: ReactNode; color?: string }) {
  return (
    <View
      style={{
        flexDirection: "row",
        paddingVertical: 9,
        borderTopWidth: 0.4,
        borderTopColor: C.filet2,
      }}
    >
      <Text
        style={{
          fontFamily: "Sans",
          fontWeight: 600,
          fontSize: 9.5,
          color,
          width: 30,
        }}
      >
        {id}
      </Text>
      <View style={{ flex: 1 }}>
        <Avanc />
        {children}
      </View>
    </View>
  );
}

// ─── Fiscalització ───────────────────────────────────────────────────────────

export function Fiscalitzacio({ c }: { c: Ctx }) {
  const items = ordenarFiscalitzacio(c.d.informe.fiscalitzacio);
  return (
    <View>
      {items.map((f, i) => {
        const to = TONS[COLOR_TIPUS_FISCALITZACIO[f.tipus]];
        return (
          <Targeta
            key={i}
            wrap
            style={{
              borderLeftWidth: 2.4,
              borderLeftColor: TONS[nivellTo(f.gravetat)].solid,
              marginTop: i ? 10 : 0,
            }}
          >
            <View wrap={false} minPresenceAhead={40}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  marginBottom: 4,
                }}
              >
                <Xips style={{ flex: 1 }}>
                  <Xip to={COLOR_TIPUS_FISCALITZACIO[f.tipus]} text={TIPUS_FISCALITZACIO_LABEL[f.tipus]} mida="xs" />
                  <XipAccio accio={f.accioRecomanada} />
                  {f.accionsAlternatives.map((a) => (
                    <Xip key={a} to="slate" text={ACCIO_RECOMANADA_LABEL[a]} mida="xs" />
                  ))}
                </Xips>
                <Nivell nivell={f.gravetat} to={nivellTo(f.gravetat)} etiqueta={`Gravetat ${GRAVETAT_LABEL[f.gravetat]?.toLowerCase() ?? ""}`} />
              </View>
              <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
                <Text style={[v2.h3, { flex: 1 }]}>{t(f.titol)}</Text>
                {f.importTotal != null ? (
                  <Text
                    style={{
                      fontFamily: "Sans",
                      fontWeight: 600,
                      fontSize: 12,
                      color: to.text,
                      marginLeft: 10,
                    }}
                  >
                    {euros(f.importTotal)}
                  </Text>
                ) : null}
              </View>
            </View>
            <Text style={[v2.cos, { marginTop: 3 }]}>{t(f.descripcio)}</Text>
            {f.confianca != null ? (
              <View style={{ marginTop: 4 }}>
                <Barra valor={f.confianca} etiqueta="Confiança" amplada={40} />
              </View>
            ) : null}
            {f.imports.length || f.beneficiaris.length ? (
              <Columnes style={{ marginTop: 8 }}>
                {[
                  f.imports.length ? (
                    <Taula
                      key="i"
                      mida={7.8}
                      columnes={[
                        { titol: "Concepte", w: 1 },
                        { titol: "Import", w: 70, alinea: "right" },
                      ]}
                      files={f.imports.map((x) => [t(x.concepte ?? "—"), euros(x.euros)])}
                      peu={f.imports.length > 1 ? ["Total", euros(f.importTotal ?? f.imports.reduce((a, x) => a + x.euros, 0))] : undefined}
                    />
                  ) : null,
                  f.beneficiaris.length ? (
                    <Taula
                      key="b"
                      mida={7.8}
                      columnes={[
                        { titol: "Beneficiari", w: 1 },
                        { titol: "NIF", w: 52 },
                        { titol: "Import", w: 64, alinea: "right" },
                      ]}
                      files={f.beneficiaris.map((x) => [t(x.nom), x.nif ?? "—", x.euros != null ? euros(x.euros) : "—"])}
                    />
                  ) : null,
                ].filter(Boolean)}
              </Columnes>
            ) : null}
            {f.evidencia ? (
              <View style={{ marginTop: 6 }}>
                <Text style={[v2.etiqueta, { fontSize: 6 }]}>Evidència</Text>
                <TextLiteral text={`«${t(f.evidencia).replace(/^[«"“]+|[»"”]+$/g, "")}»`} mida={8.8} />
              </View>
            ) : null}
            {f.propostaText ? (
              <View
                style={{
                  marginTop: 7,
                  backgroundColor: TONS.marca.fons,
                  borderRadius: 3,
                  padding: 8,
                }}
              >
                <Text
                  style={[v2.etiqueta, { fontSize: 6, color: TONS.marca.text, marginBottom: 2 }]}
                >{`Text proposat · ${ACCIO_RECOMANADA_LABEL[f.accioRecomanada]}${f.terminiSuggerit ? ` · ${t(f.terminiSuggerit)}` : ""}`}</Text>
                <Text style={v2.cos}>{t(f.propostaText)}</Text>
              </View>
            ) : f.terminiSuggerit ? (
              <Text style={[v2.meta, { marginTop: 4 }]}>{`Termini suggerit: ${t(f.terminiSuggerit)}`}</Text>
            ) : null}
            <BlocEncaix c={c} encaix={f.encaixAmbPrioritatsPartit} />
            <LiniaFonts c={c} fonts={f.fonts} />
          </Targeta>
        );
      })}
    </View>
  );
}

// ─── Preguntes i precs ───────────────────────────────────────────────────────

export function Preguntes({ c }: { c: Ctx }) {
  const items = ordenarPerPrioritat(c.d.informe.preguntes);
  return (
    <View>
      {items.map((q, i) => (
        <ElementNumerat key={i} id={`P${i + 1}`} color={TONS.indigo.text}>
          <View wrap={false}>
            <Xips style={{ marginBottom: 4 }}>
              <Xip to="indigo" text={`Pregunta ${TIPUS_PREGUNTA_LABEL[q.tipus].toLowerCase()}`} mida="xs" icona="pregunta" />
              <XipPrioritat prioritat={q.prioritat} />
              {q.puntNumero ? <Xip to="slate" text={`Punt ${q.puntNumero}`} mida="xs" /> : null}
              {q.tema ? <Text style={[v2.meta, { marginLeft: 2 }]}>{t(q.tema)}</Text> : null}
            </Xips>
            <Text
              style={{
                fontFamily: "Serif",
                fontWeight: 600,
                fontSize: 10.2,
                lineHeight: 1.4,
                color: C.tinta,
              }}
            >{`«${t(q.text).replace(/^[«"“]+|[»"”]+$/g, "")}»`}</Text>
            {q.destinatari ? <Text style={[v2.meta, { marginTop: 2 }]}>{`A: ${destinatari(c, q.destinatari)}`}</Text> : null}
          </View>
          <Paragraf etiqueta="Objectiu" text={q.objectiu ? t(q.objectiu) : null} style={{ marginTop: 5 }} />
          {q.respostaEsperada || q.repregunta ? (
            <Columnes style={{ marginTop: 6 }}>
              {[
                q.respostaEsperada ? <Paragraf key="r" etiqueta="Resposta previsible" text={t(q.respostaEsperada)} style={{ marginTop: 0 }} /> : null,
                q.repregunta ? <Paragraf key="q" etiqueta="Repregunta" text={t(q.repregunta)} style={{ marginTop: 0 }} to={TONS.indigo} /> : null,
              ].filter(Boolean)}
            </Columnes>
          ) : null}
          <LiniaFonts c={c} fonts={q.fonts} />
        </ElementNumerat>
      ))}
    </View>
  );
}

export function Precs({ c }: { c: Ctx }) {
  const items = ordenarPerPrioritat(c.d.informe.precs);
  return (
    <View>
      {items.map((q, i) => (
        <ElementNumerat key={i} id={`R${i + 1}`}>
          <View wrap={false}>
            <Xips style={{ marginBottom: 4 }}>
              <XipPrioritat prioritat={q.prioritat} />
              {q.tema ? <Text style={[v2.meta, { marginLeft: 2 }]}>{t(q.tema)}</Text> : null}
            </Xips>
            <Text
              style={{
                fontFamily: "Serif",
                fontWeight: 600,
                fontSize: 10.2,
                lineHeight: 1.4,
                color: C.tinta,
              }}
            >
              {t(q.text)}
            </Text>
            {q.destinatari ? <Text style={[v2.meta, { marginTop: 2 }]}>{`A: ${destinatari(c, q.destinatari)}`}</Text> : null}
          </View>
          <Paragraf etiqueta="Objectiu" text={q.objectiu ? t(q.objectiu) : null} style={{ marginTop: 5 }} />
          <Paragraf etiqueta="Justificació" text={q.justificacio ? t(q.justificacio) : null} />
          <LiniaFonts c={c} fonts={q.fonts} />
        </ElementNumerat>
      ))}
    </View>
  );
}

// ─── Sol·licituds d'informació ───────────────────────────────────────────────

export function Sollicituds({ c }: { c: Ctx }) {
  const items = ordenarPerPrioritat(c.d.informe.sollicitudsInformacio);
  return (
    <View>
      {items.map((s, i) => (
        <Targeta key={i} wrap style={{ marginTop: i ? 10 : 0 }}>
          <View wrap={false} minPresenceAhead={60}>
            <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
              <Text style={[v2.h3, { flex: 1 }]}>{t(s.titol)}</Text>
              <XipPrioritat prioritat={s.prioritat} />
            </View>
            <Text style={[v2.meta, { marginTop: 2 }]}>
              {[s.destinatari ? `A: ${t(s.destinatari)}` : "", s.terminiResposta ? `Termini: ${t(s.terminiResposta)}` : ""].filter(Boolean).join("  ·  ")}
            </Text>
          </View>
          <Paragraf etiqueta="Per què" text={s.perQue ? t(s.perQue) : null} />
          {s.expedients.length ? (
            <View style={{ marginTop: 6 }}>
              <Text style={[v2.etiqueta, { fontSize: 6, marginBottom: 3 }]}>Expedients</Text>
              <Xips>
                {s.expedients.map((e, k) => (
                  <Xip key={k} to="slate" text={t(e)} mida="xs" />
                ))}
              </Xips>
            </View>
          ) : null}
          {s.documentsDemanats.length ? (
            <View style={{ marginTop: 6 }}>
              <Text style={[v2.etiqueta, { fontSize: 6, marginBottom: 3 }]}>Documents que es demanen</Text>
              <Vinyetes items={s.documentsDemanats.map(t)} estil={{ fontSize: 9 }} />
            </View>
          ) : null}
          <View
            style={{
              marginTop: 8,
              borderWidth: 0.6,
              borderColor: C.filet,
              borderRadius: 3,
              padding: 10,
              backgroundColor: C.blanc,
            }}
          >
            <Text style={[v2.etiqueta, { fontSize: 6, color: TONS.marca.text, marginBottom: 4 }]}>Escrit llest per registrar</Text>
            <Text style={[v2.cosPetit, { fontSize: 9 }]}>{t(s.textSollicitud)}</Text>
          </View>
          {s.baseLegal ? <Text style={[v2.meta, { marginTop: 4 }]}>{`Base legal: ${t(s.baseLegal)}`}</Text> : null}
          <LiniaFonts c={c} fonts={s.fonts} />
        </Targeta>
      ))}
    </View>
  );
}

// ─── Contradiccions ──────────────────────────────────────────────────────────

export function Contradiccions({ c }: { c: Ctx }) {
  const items = [...c.d.informe.contradiccionsGovern].sort((a, b) => b.gravetat - a.gravetat);
  return (
    <View>
      {items.map((x, i) => {
        const resp = x.responsableId ? c.d.regidors.find((r) => r.id === x.responsableId) : undefined;
        return (
          <View key={i} style={{ marginTop: i ? 16 : 0 }}>
            <Avanc />
            <View wrap={false} minPresenceAhead={60}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  marginBottom: 3,
                }}
              >
                <Xips style={{ flex: 1 }}>
                  <Xip to="orange" text={TIPUS_CONTRADICCIO_LABEL[x.tipus]} mida="xs" />
                  {x.usRecomanat ? <XipAccio accio={x.usRecomanat} /> : null}
                  {resp ? <Text style={[v2.meta, { marginLeft: 2 }]}>{`Responsable: ${t(resp.nom)}`}</Text> : null}
                </Xips>
                <Nivell nivell={x.gravetat} to={nivellTo(x.gravetat)} etiqueta={GRAVETAT_LABEL[x.gravetat]} />
              </View>
              <Text style={v2.h3}>{t(x.titol)}</Text>
            </View>
            <View style={{ flexDirection: "row", marginTop: 6 }} wrap={false}>
              <View
                style={{
                  flex: 1,
                  backgroundColor: C.paper,
                  borderRadius: 3,
                  padding: 8,
                }}
              >
                <Text style={[v2.etiqueta, { fontSize: 6, marginBottom: 3 }]}>El que va dir</Text>
                <Text style={v2.cosPetit}>{t(x.dit.text)}</Text>
                <LiniaFonts c={c} fonts={x.dit.fonts} />
              </View>
              <View
                style={{
                  width: 22,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    fontFamily: "Sans",
                    fontWeight: 600,
                    fontSize: 7,
                    color: C.gris2,
                  }}
                >
                  VS
                </Text>
              </View>
              <View
                style={{
                  flex: 1,
                  backgroundColor: TONS.orange.fons,
                  borderRadius: 3,
                  padding: 8,
                }}
              >
                <Text style={[v2.etiqueta, { fontSize: 6, marginBottom: 3, color: TONS.orange.text }]}>El que ha fet</Text>
                <Text style={v2.cosPetit}>{t(x.fet.text)}</Text>
                <LiniaFonts c={c} fonts={x.fet.fonts} />
              </View>
            </View>
            <Paragraf text={x.explicacio ? t(x.explicacio) : null} />
            {x.confianca != null ? (
              <View style={{ marginTop: 4 }}>
                <Barra valor={x.confianca} etiqueta="Confiança" amplada={40} />
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

// ─── Compromisos ─────────────────────────────────────────────────────────────

export function Compromisos({ c }: { c: Ctx }) {
  const items = c.d.informe.compromisosRelacionats;
  return (
    <Taula
      columnes={[
        { titol: "Núm.", w: 40 },
        { titol: "Compromís i relació amb el ple", w: 1 },
        { titol: "Estat", w: 112 },
        { titol: "Previst", w: 50 },
      ]}
      files={items.map((x) => {
        const reg = c.d.compromisos.find((y) => y.id === x.compromisId);
        const estat = (x.estat ?? reg?.estat) as EstatCompromis | undefined;
        const num = x.numero ?? (reg ? `#${reg.numero}` : "—");
        const prevista = x.dataPrevista ?? reg?.dataPrevista ?? null;
        return [
          <Text
            key="n"
            style={{
              fontFamily: "Sans",
              fontWeight: 600,
              fontSize: 7.6,
              color: C.blau,
            }}
          >
            {t(num.replace(/^COMPROM[IÍ]S\s*/i, ""))}
          </Text>,
          <View key="t">
            <Text
              style={{
                fontFamily: "Serif",
                fontSize: 8.6,
                lineHeight: 1.35,
                color: C.tinta,
              }}
            >
              {t(x.text ?? reg?.text ?? "")}
            </Text>
            {x.relacio ? (
              <Text
                style={{
                  fontFamily: "Serif",
                  fontStyle: "italic",
                  fontSize: 8.2,
                  lineHeight: 1.35,
                  color: C.gris,
                  marginTop: 2,
                }}
              >
                {t(x.relacio)}
              </Text>
            ) : null}
            {x.accio ? (
              <View style={{ marginTop: 3 }}>
                <XipAccio accio={x.accio} />
              </View>
            ) : null}
          </View>,
          estat ? <Xip key="e" to={COLOR_ESTAT_COMPROMIS[estat] ?? "slate"} text={ESTAT_COMPROMIS_LABEL[estat] ?? estat} mida="xs" /> : "—",
          prevista ? (/^\d{4}-\d{2}-\d{2}/.test(prevista) ? dataCurta(prevista) : t(prevista)) : "—",
        ];
      })}
    />
  );
}

export function Promeses({ c }: { c: Ctx }) {
  const items = c.d.informe.promesesIncomplertes;
  return (
    <View>
      <Requadre to="amber" icona="shieldAlert" titol="Abans de fer-les servir" style={{ marginTop: 0, marginBottom: 6 }} wrap={false}>
        <Text style={[v2.cosPetit, { color: C.tinta }]}>{AVIS_COMPROMISOS_INCOMPLERTS}</Text>
      </Requadre>
      {items.map((x, i) => {
        const reg = c.d.compromisos.find((y) => y.id === x.compromisId);
        return (
          <Targeta
            key={i}
            wrap
            style={{
              marginTop: 10,
              borderLeftWidth: 2.4,
              borderLeftColor: TONS[COLOR_ESTAT_COMPROMIS[x.estat]].solid,
            }}
          >
            <View wrap={false}>
              <Xips style={{ marginBottom: 4 }}>
                <Text
                  style={{
                    fontFamily: "Sans",
                    fontWeight: 600,
                    fontSize: 8,
                    color: C.blau,
                    marginRight: 2,
                  }}
                >
                  {t(x.numero ?? (reg ? `Compromís #${reg.numero}` : "Compromís"))}
                </Text>
                <Xip to={COLOR_ESTAT_COMPROMIS[x.estat]} text={ESTAT_COMPROMIS_LABEL[x.estat]} mida="xs" />
                {x.requereixRevisio ? <Xip to="amber" text="Cal revisar-ho" mida="xs" /> : null}
                {x.autor ? <Text style={[v2.meta, { marginLeft: 2 }]}>{t(x.autor)}</Text> : null}
                {x.dataPrevista ? (
                  <Text
                    style={[v2.meta, { marginLeft: 2 }]}
                  >{`Previst: ${/^\d{4}-\d{2}-\d{2}/.test(x.dataPrevista) ? dataCurta(x.dataPrevista) : t(x.dataPrevista)}`}</Text>
                ) : null}
              </Xips>
              <Text style={[v2.cos, { fontWeight: 600 }]}>{t(x.text)}</Text>
            </View>
            <Paragraf etiqueta="Evidència de l’incompliment" text={x.evidencia ? t(x.evidencia) : null} />
            {x.confianca != null ? (
              <View style={{ marginTop: 4 }}>
                <Barra valor={x.confianca} etiqueta="Confiança" amplada={40} />
              </View>
            ) : null}
            {x.comAprofitarHo.length ? (
              <View style={{ marginTop: 6 }}>
                <Sub text="Com aprofitar-ho" style={{ marginTop: 2 }} />
                {x.comAprofitarHo.map((u, k) => (
                  <View key={k} style={{ flexDirection: "row", marginTop: k ? 4 : 0 }} wrap={false}>
                    <View style={{ width: 92 }}>
                      <Xip to="marca" text={US_PROMESA_LABEL[u.us]} mida="xs" />
                    </View>
                    <Text style={[v2.cosPetit, { flex: 1 }]}>{t(u.proposta)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <LiniaFonts c={c} fonts={x.fonts} />
          </Targeta>
        );
      })}
    </View>
  );
}
