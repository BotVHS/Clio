/**
 * Fitxa del regidor/a en PDF — perfil polític i de personalitat (IA).
 *
 * Només es dibuixa si qui demana l'informe la pot veure (`plens.personalitat`
 * o administrador): la decisió la pren el servidor (dades.personalitat).
 */

import { Text, View } from "@react-pdf/renderer";
import {
  AMBIT_ACCIO_LABEL, BIG_FIVE, BIG_FIVE_DESC, BIG_FIVE_LABEL, DEBAT_LABEL, EIXOS, ESTIL_COMUNICATIU, ESTIL_DEBAT, ESTIL_LABEL, IMPACTE_LABEL, PRIORITAT_LABEL, TERMINI_LABEL,
  TIPUS_RELACIO_LABEL, type DimDebat, type AccioPla, type AmenacaPerfil, type LiniaAtac, type PerfilIA, type PuntPerfil, type RefPerfil,
} from "../municipi-regidor-perfil";
import { C, COL_MARGE, COL_TEXT, MITGER, s } from "../informe-ple/estils";
import { Barra, BarraApilada, Graons } from "../informe-ple/grafics";
import { Fila, Llista, RetratRegidor, Seccio, SubTitol } from "../informe-ple/peces";
import { dataHora, num, t } from "../informe-ple/util";
import type { InformePerfil } from "./dades";
import { EixIdeologic, Radar } from "./grafics";
import { Avis, EtiquetaMarge, Llistat, Refs, RefPle, type Ctx, type PropsSeccio } from "./peces";

const COLOR_DEBAT: Record<DimDebat, string> = { atac: C.tinta, defensa: C.blau, proposta: C.blauMig, evasio: C.filet };
const PALETA_TEMES = ["#0f4c81", "#5684b5", "#8eb0d5", "#34312d", "#99938a", "#bcd0e7", "#cbc5bb", "#66615a"];

export const AVIS_IA =
  "Aquest perfil és una estimació d’un model d’intel·ligència artificial sobre el comportament polític públic observat als plens i als documents adjunts. No és cap diagnòstic psicològic ni una valoració de la persona: cal llegir-lo amb les limitacions indicades al final i contrastar-ne les evidències abans de fer-ne cap ús.";

function nivellConfianca(v: number): string {
  return v >= 75 ? "alta" : v >= 50 ? "mitjana" : "baixa";
}

function paragrafs(text: string): string[] {
  return text
    .split(/\n\s*\n|\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** Llista d'elements amb text i evidències */
function LlistaEvidencies({ c, items }: { c: Ctx; items: { text: string; evidencies: RefPerfil[] }[] }) {
  return (
    <View>
      {items.map((x, i) => (
        <View key={i} style={{ flexDirection: "row", marginTop: i ? 5 : 0 }} wrap={false}>
          <Text style={[s.cos, { width: 11, color: C.gris2 }]}>–</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.cos}>{t(x.text)}</Text>
            <Refs c={c} refs={x.evidencies} etiqueta="" max={3} style={{ marginTop: 1 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Camp etiquetat dins d'un element (p. ex. «Com respondre») */
function CampPdf({ etiqueta, text }: { etiqueta: string; text: string | null | undefined }) {
  if (!text) return null;
  return (
    <View style={{ marginTop: 3 }}>
      <Text style={[s.etiqueta, { fontSize: 5.8 }]}>{etiqueta}</Text>
      <Text style={[s.cosPetit, { marginTop: 1 }]}>{t(text)}</Text>
    </View>
  );
}

/** Element numerat amb títol, cos i camps, amb una etiqueta al marge */
function ElementPdf({ c, i, marge, titol, cos, camps, refs }: {
  c: Ctx; i: number; marge?: string[]; titol: string; cos?: string | null; camps?: Array<[string, string | null | undefined]>; refs?: RefPerfil[];
}) {
  return (
    <Fila style={{ marginTop: i ? 9 : 0 }} wrap={false} marge={marge?.length ? <EtiquetaMarge linies={marge} /> : null}>
      <Text style={[s.cos, { fontWeight: 600 }]}>{`${i + 1}. ${t(titol)}`}</Text>
      {cos ? <Text style={[s.cos, { marginTop: 1.5 }]}>{t(cos)}</Text> : null}
      {(camps ?? []).map(([e, x]) => <CampPdf key={e} etiqueta={e} text={x} />)}
      {refs?.length ? <Refs c={c} refs={refs} etiqueta="" max={3} style={{ marginTop: 2 }} /> : null}
    </Fila>
  );
}

function LlistatPunts({ c, titol, nota, items, etiquetaContext }: { c: Ctx; titol: string; nota: string; items: PuntPerfil[]; etiquetaContext: string }) {
  return (
    <Llistat
      titol={titol}
      nota={nota}
      items={items}
      render={(x, i) => (
        <ElementPdf
          key={i}
          c={c}
          i={i}
          marge={x.impacte ? [IMPACTE_LABEL[x.impacte]] : undefined}
          titol={x.titol || x.text}
          cos={x.titol ? x.text : null}
          camps={[[etiquetaContext, x.context]]}
          refs={x.evidencies}
        />
      )}
    />
  );
}

/** Àrees de millora, pla d'excel·lència i estratègies d'atac i defensa */
function SeccionsEstrategiquesPdf({ c, k }: { c: Ctx; k: PerfilIA }) {
  const pla = k.plaExcellencia;
  const atac = k.estrategiaAtac;
  const defensa = k.estrategiaDefensa;
  const renderAccions = (x: AccioPla, i: number) => (
    <ElementPdf
      key={i}
      c={c}
      i={i}
      marge={[AMBIT_ACCIO_LABEL[x.ambit], PRIORITAT_LABEL[x.prioritat], TERMINI_LABEL[x.termini]]}
      titol={x.accio}
      cos={x.detall}
      camps={[["Indicador d’èxit", x.indicador]]}
    />
  );
  const renderLinies = (x: LiniaAtac, i: number) => (
    <ElementPdf
      key={i}
      c={c}
      i={i}
      titol={x.titol}
      cos={x.argument}
      camps={[["Quan fer-la servir", x.quanUsar], ["Resposta previsible", x.respostaPrevista], ["Riscos", x.riscos]]}
      refs={x.evidencies}
    />
  );
  const renderAmenaces = (x: AmenacaPerfil, i: number) => (
    <ElementPdf
      key={i}
      c={c}
      i={i}
      titol={x.titol}
      camps={[["Com ataca", x.comAtaca], ["Com respondre", x.resposta], ["Prevenció", x.prevencio]]}
      refs={x.evidencies}
    />
  );
  return (
    <>
      <Llistat
        titol="Àrees de millora"
        nota="Diagnòstic i camí de millora, per prioritat"
        items={k.aMillorar ?? []}
        render={(x, i) => (
          <ElementPdf key={i} c={c} i={i} marge={[PRIORITAT_LABEL[x.prioritat]]} titol={x.titol} camps={[["Diagnòstic", x.diagnostic], ["Com millorar-ho", x.comMillorar]]} refs={x.evidencies} />
        )}
      />

      {pla && (pla.visio || pla.accions.length) ? (
        <View>
          <View wrap={false}>
            <SubTitol text="Pla per ser el millor regidor del ple" nota="Full de ruta professional" />
            {pla.visio ? (
              <Fila style={{ marginBottom: 9 }} marge={<Text style={s.etiquetaBlau}>Visió</Text>}>
                <Text style={s.cos}>{t(pla.visio)}</Text>
              </Fila>
            ) : null}
            {pla.accions.slice(0, 1).map((x, i) => renderAccions(x, i))}
          </View>
          {pla.accions.slice(1).map((x, j) => renderAccions(x, j + 1))}
        </View>
      ) : null}

      {atac && (atac.enfoc || atac.linies.length) ? (
        <View>
          <View wrap={false}>
            <SubTitol text="Com atacar-lo al debat" nota="Confrontació dialèctica sobre l’actuació pública; mai atacs personals" />
            {atac.enfoc ? (
              <Fila style={{ marginBottom: 9 }} marge={<Text style={s.etiquetaBlau}>Enfocament</Text>}>
                <Text style={s.cos}>{t(atac.enfoc)}</Text>
              </Fila>
            ) : null}
            {atac.linies.slice(0, 1).map((x, i) => renderLinies(x, i))}
          </View>
          {atac.linies.slice(1).map((x, j) => renderLinies(x, j + 1))}
          {atac.evitar.length ? (
            <Fila style={{ marginTop: 8 }} wrap={false} marge={<EtiquetaMarge linies={["Què no", "fer"]} />}>
              <Llista items={atac.evitar} />
            </Fila>
          ) : null}
        </View>
      ) : null}

      {defensa && (defensa.enfoc || defensa.amenaces.length) ? (
        <View>
          <View wrap={false}>
            <SubTitol text="Com defensar-se’n" nota="Atacs previsibles i com respondre’ls" />
            {defensa.enfoc ? (
              <Fila style={{ marginBottom: 9 }} marge={<Text style={s.etiquetaBlau}>Enfocament</Text>}>
                <Text style={s.cos}>{t(defensa.enfoc)}</Text>
              </Fila>
            ) : null}
            {defensa.amenaces.slice(0, 1).map((x, i) => renderAmenaces(x, i))}
          </View>
          {defensa.amenaces.slice(1).map((x, j) => renderAmenaces(x, j + 1))}
          {defensa.principis.length ? (
            <Fila style={{ marginTop: 8 }} wrap={false} marge={<EtiquetaMarge linies={["Principis"]} />}>
              <Llista items={defensa.principis} />
            </Fila>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

export function SeccioPersonalitat({ c, num: n, primera }: PropsSeccio) {
  const pers = c.d.personalitat;
  if (!pers) return null;
  const p = pers.perfil;
  if (!p) {
    return (
      <Seccio num={n} titol="Perfil polític i de personalitat" entradeta="Anàlisi feta per IA" primera={primera} compacte>
        <Fila>
          <Text style={[s.cos, { fontStyle: "italic", color: C.gris }]}>
            {`Encara no hi ha cap anàlisi de personalitat completada per a aquest regidor/a${pers.enCurs ? "; n’hi ha una en curs i sortirà a la propera versió d’aquesta fitxa" : ""}.`}
          </Text>
        </Fila>
      </Seccio>
    );
  }
  return <PerfilComplet c={c} n={n} primera={primera} p={p} />;
}

function PerfilComplet({ c, n, primera, p }: { c: Ctx; n: string; primera?: boolean; p: InformePerfil }) {
  const k: PerfilIA = p.contingut;
  const ps = paragrafs(k.resum);
  const fonts = p.fonts;
  const debat = ESTIL_DEBAT.map((d) => ({ clau: d, valor: k.estilDebat.valors[d] ?? 0 }));
  const teDebat = debat.some((x) => x.valor > 0);
  const eixos = EIXOS.filter((e) => k.ideologia[e.clau]);
  const temes = [...k.temes].sort((a, b) => b.pct - a.pct);
  const patrons = [
    { titol: "Contradiccions recurrents", items: k.patrons.contradiccions },
    { titol: "Temes incòmodes", items: k.patrons.temesIncomodes },
    { titol: "Reaccions sota pressió", items: k.patrons.reaccionsPressio },
  ].filter((x) => x.items.length);
  const relacions = [...k.relacions].sort((a, b) => (a.tipus === b.tipus ? b.intensitat - a.intensitat : a.tipus === "ALIAT" ? -1 : b.tipus === "ALIAT" ? 1 : a.tipus === "ADVERSARI" ? -1 : 1));
  const meta = [
    `Confiança ${nivellConfianca(k.confianca)} (${k.confianca} %)`,
    p.completatAt ? dataHora(p.completatAt) : null,
    p.model ? `Model ${p.model}` : null,
    p.autorNom ? `Llançada per ${t(p.autorNom)}` : null,
  ].filter(Boolean) as string[];

  return (
    <Seccio num={n} titol="Perfil polític i de personalitat" entradeta="Estimació de la IA a partir del comportament públic als plens i dels documents adjunts" primera={primera}>
      <Fila>
        <Avis titol="Estimació feta per IA · no és cap diagnòstic">
          <Text style={[s.cosPetit, { fontSize: 8.4 }]}>{AVIS_IA}</Text>
        </Avis>
      </Fila>

      <Fila style={{ marginTop: 16 }} marge={<Text style={s.etiquetaBlau}>En síntesi</Text>}>
        {ps.length ? <Text style={s.entradeta}>{t(ps[0])}</Text> : null}
        {ps.slice(1).map((x, i) => (
          <Text key={i} style={[s.cos, { marginTop: 7 }]}>
            {t(x)}
          </Text>
        ))}
        <Text style={[s.meta, { marginTop: 8 }]}>{meta.join("  ·  ")}</Text>
      </Fila>

      {fonts ? (
        <Fila style={{ marginTop: 12 }} marge={<Text style={s.etiqueta}>Fonts</Text>} wrap={false}>
          <View style={{ flexDirection: "row", borderTopWidth: 0.6, borderTopColor: C.tinta }}>
            {[
              [num(fonts.plens), fonts.plens === 1 ? "ple" : "plens"],
              [`${num(fonts.tornsMostrejats)}/${num(fonts.tornsTotals)}`, "torns llegits"],
              [num(fonts.elementsIA + fonts.elementsTransversal), "elements de les anàlisis"],
              [num(fonts.documents), fonts.documents === 1 ? "document" : "documents"],
            ].map(([v, l]) => (
              <View key={l} style={{ flex: 1, paddingTop: 5 }}>
                <Text style={{ fontFamily: "Serif", fontWeight: 300, fontSize: 15, color: C.blau, lineHeight: 1.1 }}>{v}</Text>
                <Text style={[s.meta, { fontSize: 6.8 }]}>{l}</Text>
              </View>
            ))}
          </View>
        </Fila>
      ) : null}

      {/* Big Five + estil comunicatiu */}
      <View wrap={false}>
        <SubTitol text="Trets i estil comunicatiu" nota="0–100 · perfil públic observable" />
        <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
          <View style={{ width: 262, alignItems: "center" }}>
            <Radar eixos={BIG_FIVE.map((b) => BIG_FIVE_LABEL[b].replace(" emocional", ""))} valors={BIG_FIVE.map((b) => k.bigFive[b].valor)} mida={138} />
            <Text style={[s.meta, { fontSize: 6.6, marginTop: 2 }]}>Trets de personalitat (model dels cinc grans)</Text>
          </View>
          <View style={{ flex: 1, paddingLeft: 14, paddingTop: 10 }}>
            <Text style={[s.etiqueta, { marginBottom: 5 }]}>Estil comunicatiu</Text>
            {ESTIL_COMUNICATIU.map((e) => {
              const v = k.estilComunicatiu.valors[e];
              return (
                <View key={e} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 3.2, borderBottomWidth: 0.4, borderBottomColor: C.filet2 }}>
                  <Text style={[s.metaFort, { width: 74 }]}>{ESTIL_LABEL[e]}</Text>
                  <View style={{ flex: 1 }}>{v == null ? <Text style={s.tempsGris}>—</Text> : <Barra proporcio={v / 100} alt={3.5} />}</View>
                  <Text style={[s.dada, { width: 26, textAlign: "right" }]}>{v == null ? "" : v}</Text>
                </View>
              );
            })}
            {k.estilComunicatiu.nota ? <Text style={[s.cosPetit, { fontStyle: "italic", marginTop: 5, fontSize: 8.2 }]}>{t(k.estilComunicatiu.nota)}</Text> : null}
          </View>
        </View>
      </View>

      <SubTitol text="Trets de personalitat" nota="Justificació i evidències de cada valor" />
      {BIG_FIVE.map((b, i) => {
        const x = k.bigFive[b];
        return (
          <View key={b} style={{ paddingVertical: 6, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet2 }} wrap={false}>
            <Fila
              marge={
                <View>
                  <Text style={s.etiqueta}>{BIG_FIVE_LABEL[b]}</Text>
                  <Text style={{ fontFamily: "Serif", fontWeight: 300, fontSize: 19, color: C.blau, lineHeight: 1.1, marginTop: 2 }}>{x.valor == null ? "—" : x.valor}</Text>
                </View>
              }
            >
              <View style={{ marginTop: 2, marginBottom: 4 }}>{x.valor != null ? <Barra proporcio={x.valor / 100} alt={2.5} /> : null}</View>
              <Text style={[s.meta, { fontSize: 6.8, fontStyle: "italic" }]}>{BIG_FIVE_DESC[b]}</Text>
              {x.justificacio ? <Text style={[s.cos, { marginTop: 2 }]}>{t(x.justificacio)}</Text> : null}
              <Refs c={c} refs={x.evidencies} />
            </Fila>
          </View>
        );
      })}

      {teDebat || k.consistenciaDiscursVot.valor != null || k.predictibilitat.valor != null ? (
        <View wrap={false}>
          <SubTitol text="Estil de debat i coherència" />
          {teDebat ? (
            <Fila marge={<EtiquetaMarge linies={["Repartiment", "del debat"]} />}>
              <BarraApilada alt={10} parts={debat.map((x) => ({ valor: x.valor, color: COLOR_DEBAT[x.clau] }))} />
              <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 5 }}>
                {debat.map((x) => (
                  <View key={x.clau} style={{ flexDirection: "row", alignItems: "center", marginRight: 16 }}>
                    <View style={{ width: 6, height: 6, backgroundColor: COLOR_DEBAT[x.clau], marginRight: 4 }} />
                    <Text style={[s.meta, { color: C.tinta2 }]}>{`${DEBAT_LABEL[x.clau]} ${x.valor} %`}</Text>
                  </View>
                ))}
              </View>
              {k.estilDebat.nota ? <Text style={[s.cosPetit, { fontStyle: "italic", marginTop: 5 }]}>{t(k.estilDebat.nota)}</Text> : null}
            </Fila>
          ) : null}
          <Fila style={{ marginTop: 12 }} marge={<Text style={s.etiqueta}>Coherència</Text>}>
            <View style={{ flexDirection: "row" }}>
              {[
                { titol: "Coherència discurs–vot", x: k.consistenciaDiscursVot },
                { titol: "Predictibilitat", x: k.predictibilitat },
              ].map(({ titol, x }, i) => (
                <View key={titol} style={{ flex: 1, marginLeft: i ? 16 : 0, borderTopWidth: 0.6, borderTopColor: C.tinta, paddingTop: 5 }}>
                  <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
                    <Text style={s.etiqueta}>{titol}</Text>
                    <Text style={{ fontFamily: "Serif", fontWeight: 300, fontSize: 19, color: C.blau, lineHeight: 1 }}>
                      {x.valor == null ? "—" : x.valor}
                      <Text style={{ fontSize: 8, color: C.gris }}>{x.valor == null ? "" : " /100"}</Text>
                    </Text>
                  </View>
                  {x.valor != null ? (
                    <View style={{ marginTop: 4 }}>
                      <Barra proporcio={x.valor / 100} alt={2.5} />
                    </View>
                  ) : null}
                  {x.nota ? <Text style={[s.cosPetit, { marginTop: 4 }]}>{t(x.nota)}</Text> : null}
                </View>
              ))}
            </View>
          </Fila>
        </View>
      ) : null}

      {eixos.length ? (
        <View>
          <SubTitol text="Eixos ideològics" nota="Posició estimada de −100 a 100; la banda és més ampla com menys confiança" />
          {eixos.map((e, i) => {
            const x = k.ideologia[e.clau];
            return (
              <View key={e.clau} style={{ paddingVertical: 6, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet2 }} wrap={false}>
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <Text style={[s.metaFort, { width: COL_MARGE, textAlign: "right", paddingRight: 8 }]}>{e.min}</Text>
                  <EixIdeologic valor={x.valor} confianca={x.confianca} amplada={210} />
                  <Text style={[s.metaFort, { width: 92, paddingLeft: 8 }]}>{e.max}</Text>
                  <Text style={[s.meta, { flex: 1, textAlign: "right" }]}>{`${x.valor == null ? "—" : x.valor > 0 ? `+${x.valor}` : String(x.valor).replace("-", "−")} · confiança ${x.confianca} %`}</Text>
                </View>
                {x.justificacio ? (
                  <View style={{ marginLeft: COL_MARGE + MITGER, marginTop: 3 }}>
                    <Text style={s.cosPetit}>{t(x.justificacio)}</Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {temes.length ? (
        <View wrap={false}>
          <SubTitol text="Temes dominants" nota="Pes estimat en el seu discurs" />
          <BarraApilada alt={8} parts={temes.map((x, i) => ({ valor: x.pct, color: PALETA_TEMES[i % PALETA_TEMES.length] }))} />
          <View style={{ marginTop: 6 }}>
            {temes.map((x, i) => (
              <View key={x.tema} style={[s.taulaFila, { alignItems: "flex-start", paddingVertical: 3.5 }]}>
                <View style={{ width: 8, height: 8, backgroundColor: PALETA_TEMES[i % PALETA_TEMES.length], marginRight: 6, marginTop: 1.5 }} />
                <Text style={[s.dada, { width: 150, fontWeight: 500 }]}>{t(x.tema)}</Text>
                <Text style={[s.dada, { width: 36, textAlign: "right", fontWeight: 600 }]}>{`${x.pct} %`}</Text>
                <Text style={[s.cosPetit, { flex: 1, paddingLeft: 14 }]}>{x.postura ? t(x.postura) : ""}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <LlistatPunts c={c} titol="Punts forts" nota="De més a menys impacte" items={k.fortaleses} etiquetaContext="Com l’aprofita" />
      <LlistatPunts c={c} titol="Punts febles" nota="De més a menys impacte" items={k.puntsFebles} etiquetaContext="On i quan es manifesta" />
      <SeccionsEstrategiquesPdf c={c} k={k} />

      <Llistat
        titol="Patrons de comportament"
        items={patrons}
        render={(x, i) => (
          <Fila key={x.titol} style={{ marginTop: i ? 10 : 0 }} marge={<EtiquetaMarge linies={x.titol.split(" ").length > 2 ? [x.titol.split(" ")[0], x.titol.split(" ").slice(1).join(" ")] : [x.titol]} />}>
            <LlistaEvidencies c={c} items={x.items} />
          </Fila>
        )}
      />

      <Llistat
        titol="Relacions"
        nota="Aliats i adversaris en el debat, amb la intensitat estimada"
        cap={
          <View style={s.taulaCap} wrap={false}>
            <Text style={[s.taulaCapText, { width: 160 }]}>Persona o grup</Text>
            <Text style={[s.taulaCapText, { width: 78 }]}>Relació</Text>
            <Text style={[s.taulaCapText, { width: 60 }]}>Intensitat</Text>
            <Text style={[s.taulaCapText, { flex: 1 }]}>Nota i evidències</Text>
          </View>
        }
        items={relacions}
        render={(x, i) => {
            const reg = c.r.regidor(x.regidorId);
            const g = x.grupId ? c.r.grup(x.grupId) : c.r.grupDe(x.regidorId);
            return (
              <View key={i} style={[s.taulaFila, { alignItems: "flex-start", paddingVertical: 5 }]} wrap={false}>
                <View style={{ width: 160, flexDirection: "row", alignItems: "center", paddingRight: 6 }}>
                  {reg ? <RetratRegidor id={reg.id} r={c.r} mida={15} style={{ marginRight: 6 }} /> : <View style={{ width: 8, height: 8, backgroundColor: g?.color ?? C.filet, marginRight: 6 }} />}
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: "Serif", fontSize: 9, color: C.tinta, lineHeight: 1.25 }}>{t(reg?.nom ?? x.nom)}</Text>
                    {g ? <Text style={[s.meta, { fontSize: 6.6, lineHeight: 1.25 }]}>{c.r.sigles(g.id)}</Text> : null}
                  </View>
                </View>
                <Text style={[s.etiqueta, { width: 78, color: x.tipus === "ALIAT" ? C.blau : x.tipus === "ADVERSARI" ? C.tinta : C.gris, marginTop: 2 }]}>{TIPUS_RELACIO_LABEL[x.tipus]}</Text>
                <View style={{ width: 60, flexDirection: "row", alignItems: "flex-end", marginTop: 1 }}>
                  <Graons valor={x.intensitat / 100} />
                  <Text style={[s.meta, { marginLeft: 4, fontSize: 6.6 }]}>{x.intensitat}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  {x.nota ? <Text style={s.cosPetit}>{t(x.nota)}</Text> : null}
                  <Refs c={c} refs={x.evidencies} etiqueta="" max={3} style={{ marginTop: x.nota ? 2 : 0 }} />
                </View>
              </View>
            );
        }}
      />

      {k.recomanacions.debatre.length || k.recomanacions.negociar.length ? (
        <View wrap={false}>
          <SubTitol text="Recomanacions" nota="Per al nostre grup, segons l’estimació de la IA" />
          <View style={{ flexDirection: "row" }}>
            {[
              { titol: "Per debatre-hi", items: k.recomanacions.debatre },
              { titol: "Per negociar-hi", items: k.recomanacions.negociar },
            ].map((col, i) => (
              <View key={col.titol} style={{ flex: 1, paddingRight: i ? 0 : 14, paddingLeft: i ? 14 : 0, borderLeftWidth: i ? 0.4 : 0, borderLeftColor: C.filet }}>
                <Text style={[s.etiquetaBlau, { marginBottom: 5 }]}>{col.titol}</Text>
                {col.items.length ? <Llista items={col.items} /> : <Text style={[s.cosPetit, { fontStyle: "italic", color: C.gris }]}>—</Text>}
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <Llistat
        titol="Frases representatives"
        items={k.frases}
        render={(x, i) => (
          <Fila key={i} style={{ marginTop: i ? 8 : 0 }} wrap={false} marge={x.ref ? <RefPleMarge c={c} refm={x.ref} /> : null}>
            <View style={s.cita}>
              <Text style={s.citaText}>{`«${t(x.cita).replace(/^[«"“]+|[»"”]+$/g, "")}»`}</Text>
            </View>
            {x.context ? <Text style={[s.meta, { marginTop: 2, marginLeft: 10.4 }]}>{t(x.context)}</Text> : null}
          </Fila>
        )}
      />

      <View wrap={false}>
        <SubTitol text="Limitacions de l’anàlisi" />
        {k.limitacions.length ? (
          <Fila>
            <Llista items={k.limitacions} estil={{ fontSize: 8.8, color: C.tinta2 }} />
          </Fila>
        ) : null}
        {fonts?.avisos?.length ? (
          <Fila style={{ marginTop: 6 }}>
            <Text style={[s.meta, { fontStyle: "italic" }]}>{`Avisos del procés: ${fonts.avisos.map((x) => t(x)).join(" · ")}`}</Text>
          </Fila>
        ) : null}
        <Fila style={{ marginTop: 8 }}>
          <Text style={[s.meta, { width: COL_TEXT }]}>
            Estimació feta per IA sobre la conducta pública. No és cap diagnòstic ni substitueix el criteri de l’equip; les marques de temps enllacen amb el moment del vídeo on es basa cada evidència.
          </Text>
        </Fila>
      </View>
    </Seccio>
  );
}

/** Data del ple i marca de temps al marge, per a les cites */
function RefPleMarge({ c, refm }: { c: Ctx; refm: RefPerfil }) {
  if (!c.ple(refm.pleId)) return null;
  return (
    <View style={{ paddingTop: 6 }}>
      <RefPle c={c} refm={refm} />
    </View>
  );
}
