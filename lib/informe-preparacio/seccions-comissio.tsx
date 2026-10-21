/**
 * Informe PDF de la preparació — part de la comissió informativa: estratègia
 * de la sessió, quadre de vots, una fitxa per dictamen (informes de
 * l'expedient, què revisar, preguntes, esmenes, vot particular), seguiment de
 * la gestió, peticions prèvies, què passa al Ple i la checklist del regidor.
 */

import { Text, View } from "@react-pdf/renderer";
import {
  COLOR_ESTAT_INFORME_EXPEDIENT,
  COLOR_POSICIO_DICTAMEN,
  COLOR_PRIORITAT,
  ESTAT_INFORME_EXPEDIENT_LABEL,
  MOMENT_COMISSIO,
  MOMENT_COMISSIO_LABEL,
  POSICIO_DICTAMEN_LABEL,
  PRIORITAT_LABEL,
  ordenarPerPrioritat,
  type DictamenComissio,
} from "../municipi-preparacio";
import { C, v2 } from "../informe-comu/estils";
import { Casella, Paragraf, Sub, Taula, Targeta, TextLiteral, Vinyetes, Xip } from "../informe-comu/peces";
import { dataCurta, t } from "../informe-ple/util";
import { BlocEsmenes, LiniaFonts, TaulaPrevisio, XipVot, type Ctx } from "./peces";

const quan = (s: string | undefined) => (s ? (/^\d{4}-\d{2}-\d{2}/.test(s) ? dataCurta(s) : t(s)) : "—");

function XipPosicio({ posicio }: { posicio: DictamenComissio["posicio"] }) {
  return <Xip to={COLOR_POSICIO_DICTAMEN[posicio]} text={POSICIO_DICTAMEN_LABEL[posicio]} mida="xs" />;
}

export function Comissio({ c }: { c: Ctx }) {
  const k = c.d.informe.comissio;
  if (!k) return null;
  return (
    <View>
      {k.estrategia ? <Paragraf etiqueta="Estratègia per a la sessió" text={t(k.estrategia)} /> : null}
      {k.composicio ? <Paragraf etiqueta="Composició i aritmètica" text={t(k.composicio)} /> : null}
      {k.funcioIMarc ? <Paragraf etiqueta="Què pot fer la comissió" text={t(k.funcioIMarc)} /> : null}

      {k.dictamens.length > 0 ? (
        <>
          <Sub text="Quadre de vots" icona="gavel" />
          <Taula
            columnes={[
              { titol: "Punt", w: 34 },
              { titol: "Assumpte", w: 1 },
              { titol: "Comissió", w: 84 },
              { titol: "Ple", w: 84 },
            ]}
            files={k.dictamens.map((d) => [
              d.puntNumero ? t(d.puntNumero) : "—",
              t(d.titol),
              <XipPosicio key="c" posicio={d.posicio} />,
              <XipVot key="p" vot={d.votPrevistAlPle} mida="xs" />,
            ])}
          />
          {k.dictamens.map((d, i) => (
            <Dictamen key={i} c={c} d={d} />
          ))}
        </>
      ) : null}

      {k.peticionsPrevies.length > 0 ? (
        <>
          <Sub text="Peticions abans de la sessió" icona="clipboardList" />
          <Taula
            columnes={[
              { titol: "Petició", w: 1 },
              { titol: "A qui", w: 90 },
              { titol: "Abans de", w: 60 },
              { titol: "Prioritat", w: 56 },
            ]}
            files={ordenarPerPrioritat(k.peticionsPrevies).map((x) => [
              t(x.peticio),
              x.aQui ? t(x.aQui) : "—",
              quan(x.abansDe),
              x.prioritat ? <Xip key="p" to={COLOR_PRIORITAT[x.prioritat]} text={PRIORITAT_LABEL[x.prioritat]} mida="xs" /> : "—",
            ])}
          />
        </>
      ) : null}

      {k.seguimentGestio.length > 0 ? (
        <>
          <Sub text="Seguiment de la gestió" icona="search" />
          {ordenarPerPrioritat(k.seguimentGestio).map((x, i) => (
            <View key={i} style={{ marginBottom: 6 }} wrap={false}>
              <Text style={[v2.meta, { color: C.tinta }]}>{`${t(x.tema)}${x.adrecadaA ? ` · A: ${t(x.adrecadaA)}` : ""}`}</Text>
              <TextLiteral text={`«${t(x.pregunta)}»`} mida={9} />
              {x.objectiu ? <Text style={[v2.meta, { marginTop: 2 }]}>{`Objectiu: ${t(x.objectiu)}`}</Text> : null}
              <LiniaFonts c={c} fonts={x.fonts} />
            </View>
          ))}
        </>
      ) : null}

      {k.assumptesSenseDictamen.length > 0 ? (
        <>
          <Sub text="Assumptes que poden anar al Ple sense dictamen" icona="triangleAlert" />
          <Vinyetes items={k.assumptesSenseDictamen.map(t)} />
        </>
      ) : null}

      {k.passaAlPle.length > 0 ? (
        <>
          <Sub text="Què cal preparar per al Ple" icona="arrowRight" />
          <Taula
            columnes={[
              { titol: "Punt", w: 34 },
              { titol: "Assumpte i acció", w: 1 },
              { titol: "Quan", w: 66 },
            ]}
            files={k.passaAlPle.map((x) => [
              x.puntNumero ? t(x.puntNumero) : "—",
              <View key="a">
                <Text style={{ fontFamily: "Sans", fontWeight: 600, fontSize: 8.2, color: C.tinta }}>{t(x.titol)}</Text>
                <Text style={{ fontFamily: "Serif", fontSize: 8.6, lineHeight: 1.35, color: C.tinta }}>{t(x.accio)}</Text>
              </View>,
              quan(x.quan),
            ])}
          />
        </>
      ) : null}

      {k.checklist.length > 0 ? (
        <>
          <Sub text="Checklist del regidor" icona="listChecks" nota="Marqueu-la a mà a mesura que avanceu" />
          {MOMENT_COMISSIO.map((m) => {
            const items = k.checklist.filter((x) => x.moment === m);
            if (!items.length) return null;
            return (
              <View key={m} style={{ marginBottom: 6 }}>
                <Text style={[v2.etiqueta, { marginBottom: 3 }]}>{MOMENT_COMISSIO_LABEL[m]}</Text>
                {items.map((x, i) => (
                  <View key={i} style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 3 }} wrap={false}>
                    <View style={{ marginRight: 6, marginTop: 1 }}>
                      <Casella feta={x.fet} mida={9} />
                    </View>
                    <Text style={{ flex: 1, fontFamily: "Serif", fontSize: 8.8, lineHeight: 1.35, color: C.tinta }}>
                      {t(x.accio)}
                      {x.responsable ? ` (${t(x.responsable)})` : ""}
                    </Text>
                  </View>
                ))}
              </View>
            );
          })}
        </>
      ) : null}
    </View>
  );
}

function Dictamen({ c, d }: { c: Ctx; d: DictamenComissio }) {
  const meta = [d.puntNumero ? `Punt ${t(d.puntNumero)}` : null, d.materia ? t(d.materia) : null, d.expedient ? `Exp. ${t(d.expedient)}` : null].filter(Boolean).join("  ·  ");
  return (
    <Targeta wrap presencia={160}>
      {meta ? <Text style={v2.meta}>{meta}</Text> : null}
      <Text style={[v2.h3, { marginTop: 2 }]}>{t(d.titol)}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 5 }}>
        <Text style={[v2.meta, { marginRight: 4 }]}>A la comissió:</Text>
        <XipPosicio posicio={d.posicio} />
        <Text style={[v2.meta, { marginLeft: 10, marginRight: 4 }]}>Al Ple:</Text>
        <XipVot vot={d.votPrevistAlPle} mida="xs" />
        {d.prioritat ? (
          <Xip to={COLOR_PRIORITAT[d.prioritat]} text={`Prioritat ${PRIORITAT_LABEL[d.prioritat].toLowerCase()}`} mida="xs" style={{ marginLeft: 10 }} />
        ) : null}
      </View>
      {d.resum ? <Paragraf text={t(d.resum)} /> : null}
      {d.justificacio ? <Paragraf etiqueta="Per què" text={t(d.justificacio)} /> : null}
      {d.condicionsCanvi ? <Paragraf etiqueta="Què ho faria canviar" text={t(d.condicionsCanvi)} /> : null}

      {d.informesExpedient.length > 0 ? (
        <>
          <Sub text="Informes de l'expedient" icona="fileSearch" />
          <Taula
            columnes={[
              { titol: "Estat", w: 70 },
              { titol: "Informe", w: 1 },
            ]}
            files={d.informesExpedient.map((x) => [
              <Xip key="e" to={COLOR_ESTAT_INFORME_EXPEDIENT[x.estat]} text={ESTAT_INFORME_EXPEDIENT_LABEL[x.estat]} mida="xs" />,
              <View key="i">
                <Text style={{ fontFamily: "Sans", fontWeight: 600, fontSize: 8.2, color: C.tinta }}>{t(x.informe)}</Text>
                {x.observacions ? <Text style={{ fontFamily: "Serif", fontSize: 8.4, lineHeight: 1.35, color: C.tinta }}>{t(x.observacions)}</Text> : null}
              </View>,
            ])}
          />
        </>
      ) : null}
      {d.documentacioARevisar.length > 0 ? (
        <>
          <Sub text="Què revisar de l'expedient" icona="search" />
          <Vinyetes items={d.documentacioARevisar.map(t)} />
        </>
      ) : null}
      {d.mancances.length > 0 ? (
        <>
          <Sub text="Mancances detectades" icona="triangleAlert" />
          <Vinyetes items={d.mancances.map(t)} />
        </>
      ) : null}
      {d.preguntesAclariment.length > 0 ? (
        <>
          <Sub text="Preguntes a la comissió" icona="pregunta" />
          {d.preguntesAclariment.map((q, i) => (
            <View key={i} style={{ marginBottom: 4 }} wrap={false}>
              <TextLiteral text={`«${t(q.pregunta)}»`} mida={9} />
              {q.adrecadaA || q.objectiu ? (
                <Text style={[v2.meta, { marginTop: 1 }]}>{[q.adrecadaA && `A: ${t(q.adrecadaA)}`, q.objectiu && `Objectiu: ${t(q.objectiu)}`].filter(Boolean).join("  ·  ")}</Text>
              ) : null}
              {q.siResposta ? <Text style={[v2.meta, { marginTop: 1 }]}>{`Segons la resposta: ${t(q.siResposta)}`}</Text> : null}
            </View>
          ))}
        </>
      ) : null}
      {d.esmenes.length > 0 ? <BlocEsmenes esmenes={d.esmenes} /> : null}
      {d.votParticular ? (
        <>
          <Sub text="Vot particular" icona="scrollText" />
          <TextLiteral text={t(d.votParticular)} />
        </>
      ) : null}
      {d.queConstiEnActa ? (
        <>
          <Sub text="Que consti en acta" icona="quote" />
          <TextLiteral text={t(d.queConstiEnActa)} />
        </>
      ) : null}
      {d.previsioVotsAltresGrups.length > 0 ? (
        <>
          <Sub text="Previsió de vot dels altres grups" icona="users" />
          <TaulaPrevisio c={c} files={d.previsioVotsAltresGrups} />
        </>
      ) : null}
      <LiniaFonts c={c} fonts={d.fonts} />
    </Targeta>
  );
}
