/**
 * Informe PDF — seccions de detall: preguntes, propostes, compromisos, temes,
 * confrontacions, moments clau, contradiccions, paraules clau i nota metodològica.
 */

import { Link, Text, View } from "@react-pdf/renderer";
import { TIPUS_COMPROMIS_LABEL, TIPUS_INTERACCIO_LABEL, TIPUS_PUNT_LABEL, type SentitVot } from "../municipi-plens-ia";
import { enllacVideo } from "./dades";
import { AMPLE, C, COL_MARGE, COL_TEXT, MITGER, s } from "./estils";
import { Barra, BarraApilada, Graons, MarcaGrup, SimbolVot } from "./grafics";
import { Cita, Fila, Grup, Llista, Meta, nomAmbGrup, Persona, RetratRegidor, Seccio, SubTitol, Temps } from "./peces";
import type { PropsSeccio } from "./seccions-sessio";
import { clauText, dataCurta, dataHora, durada, intensitatLabel, marca, minSeg, pct, respostaLabel, sentimentLabel, t } from "./util";

// ─── Preguntes i respostes ───────────────────────────────────────────────────

export function Preguntes({ d, r, num: n, trenca, primera }: PropsSeccio) {
  const items = d.analisi.preguntes;
  if (!items.length) return null;
  const url = d.ple.youtubeUrl;
  const respostes = items.filter((p) => p.resposta).length;
  const satisf = items.filter((p) => p.respostaSatisfactoria === true).length;
  return (
    <Seccio
      num={n}
      titol="Preguntes i respostes"
      entradeta={`${items.length} ${items.length === 1 ? "pregunta formulada" : "preguntes formulades"} · ${respostes} amb resposta durant la sessió · ${satisf} ${satisf === 1 ? "valorada com a pertinent" : "valorades com a pertinents"}`}
      trenca={trenca}
      primera={primera}
    >
      {items.map((p, i) => {
        const autor = nomAmbGrup(r, p.autorRegidorId);
        const dest = nomAmbGrup(r, p.destinatariRegidorId);
        const qui = p.respostaRegidorId && p.respostaRegidorId !== p.destinatariRegidorId ? nomAmbGrup(r, p.respostaRegidorId) : "";
        const valor = respostaLabel(p.respostaSatisfactoria, !!p.resposta);
        return (
          <View key={i} style={{ paddingTop: i ? 10 : 0, marginTop: i ? 10 : 0, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet2 }} wrap={false}>
            <Fila marge={<Temps s={p.inici} url={url} />}>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
                {autor ? <Persona id={p.autorRegidorId} r={r} prefix="Pregunta" estil={{ fontWeight: 500 }} /> : <Text style={s.meta}>Pregunta</Text>}
                {dest ? <Text style={[s.meta, { marginHorizontal: 6 }]}>a</Text> : null}
                {dest ? <Persona id={p.destinatariRegidorId} r={r} /> : null}
              </View>
            </Fila>
            <View style={[s.fila, { marginTop: 3 }]}>
              <View style={s.marge} />
              <View style={[s.text, { flexDirection: "row" }]}>
                <Text style={{ width: 16, fontFamily: "Sans", fontWeight: 600, fontSize: 8, color: C.blau, marginTop: 1.4 }}>P.</Text>
                <Text style={[s.cos, { flex: 1, fontWeight: 600 }]}>{t(p.pregunta)}</Text>
              </View>
            </View>
            <Cita text={p.cita} url={url} />
            <View style={[s.fila, { marginTop: 5 }]}>
              <View style={s.marge}>{p.respostaInici != null ? <Temps s={p.respostaInici} url={url} /> : null}</View>
              <View style={[s.text, { flexDirection: "row" }]}>
                <Text style={{ width: 16, fontFamily: "Sans", fontWeight: 600, fontSize: 8, color: C.tinta2, marginTop: 1.4 }}>R.</Text>
                <View style={{ flex: 1 }}>
                  {p.resposta ? (
                    <Text style={s.cos}>{t(p.resposta)}</Text>
                  ) : (
                    <Text style={[s.cos, { fontStyle: "italic", color: C.gris }]}>No es va respondre durant la sessió.</Text>
                  )}
                  <View style={{ flexDirection: "row", marginTop: 3, alignItems: "center" }}>
                    {qui ? (
                      <View style={{ marginRight: 10 }}>
                        <Persona id={p.respostaRegidorId} r={r} prefix="Respon" />
                      </View>
                    ) : null}
                    {p.resposta ? (
                      <Text style={[s.etiqueta, { color: p.respostaSatisfactoria === true ? C.blau : p.respostaSatisfactoria === false ? C.tinta : C.gris }]}>
                        {p.respostaSatisfactoria === false ? "— " : ""}
                        {valor}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </View>
            </View>
          </View>
        );
      })}
    </Seccio>
  );
}

// ─── Propostes i mocions ─────────────────────────────────────────────────────

export function Propostes({ d, r, num: n, trenca, primera }: PropsSeccio) {
  const items = d.analisi.propostes;
  if (!items.length) return null;
  const url = d.ple.youtubeUrl;
  return (
    <Seccio
      num={n}
      titol="Propostes i mocions"
      compacte={items.length <= 4}
      entradeta="Incloses les presentades fora de l’ordre del dia (precs, propostes verbals)"
      trenca={trenca}
      primera={primera}
    >
      {items.map((p, i) => {
        const qui = p.regidorId ? nomAmbGrup(r, p.regidorId, p.grupId) : p.grupId ? r.nomGrup(p.grupId) : "";
        return (
          <View key={i} style={[s.fila, { paddingVertical: 7, borderBottomWidth: 0.4, borderBottomColor: C.filet2 }]} wrap={false}>
            <View style={s.marge}>
              <Temps s={p.inici} url={url} />
            </View>
            <View style={s.text}>
              <Text style={s.etiquetaBlau}>
                {[p.tipus && p.tipus !== "ALTRE" ? TIPUS_PUNT_LABEL[p.tipus] : null, qui && !r.regidor(p.regidorId) ? `Presenta: ${qui}` : null].filter(Boolean).join("   ·   ")}
              </Text>
              <Text style={[s.titolItem, { marginTop: 3 }]}>{t(p.titol)}</Text>
              {p.resum ? <Text style={[s.cos, { marginTop: 2 }]}>{t(p.resum)}</Text> : null}
              <Cita text={p.cita} url={url} />
              {r.regidor(p.regidorId) ? (
                <View style={{ marginTop: 4 }}>
                  <Persona id={p.regidorId} r={r} grupId={p.grupId} prefix="Presenta" />
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
    </Seccio>
  );
}

// ─── Compromisos i anuncis ───────────────────────────────────────────────────

/** Estat de seguiment amb el mateix llenguatge de símbols que els vots (sense semàfor) */
const ESTAT_SIMBOL: Record<string, SentitVot | "PENDENT"> = {
  PENDENT_VERIFICACIO: "PENDENT",
  EN_CURS: "DIVIDIT",
  PARCIAL: "DIVIDIT",
  COMPLERT: "FAVOR",
  INCOMPLERT: "CONTRA",
  DESCARTAT: "ABSENT",
};

function Estat({ estat, label }: { estat: string; label: string }) {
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

export function Compromisos({ d, r, num: n, trenca, primera }: PropsSeccio) {
  const a = d.analisi;
  const url = d.ple.youtubeUrl;
  if (!d.compromisos.length && !a.compromisos.length && !a.anuncis.length) return null;
  const perText = new Map(a.compromisos.map((c) => [clauText(c.text), c]));
  const usats = new Set<string>();
  const registre = d.compromisos.map((c) => {
    const k = clauText(c.text);
    const ia = perText.get(k);
    if (ia) usats.add(k);
    return { c, ia };
  });
  const senseRegistre = a.compromisos.filter((c) => !usats.has(clauText(c.text)));

  return (
    <Seccio num={n} titol="Compromisos i anuncis" entradeta="Compromisos públics adquirits en la sessió i estat actual del seguiment a Clio" trenca={trenca} primera={primera}>
      {registre.map(({ c, ia }, i) => {
        const autor = c.autorRegidorId ? nomAmbGrup(r, c.autorRegidorId, c.grupId) : c.grupId ? r.nomGrup(c.grupId) : "";
        return (
          <View key={c.numero} style={[s.fila, { paddingVertical: 9, borderTopWidth: i ? 0.4 : 0.6, borderTopColor: i ? C.filet : C.tinta }]} wrap={false}>
            <View style={s.marge}>
              <Text style={[s.etiqueta, { fontSize: 5.8 }]}>Compromís</Text>
              <Text style={{ fontFamily: "Serif", fontWeight: 300, fontSize: 19, color: C.blau, lineHeight: 1.1 }}>{`#${String(c.numero).padStart(3, "0")}`}</Text>
              <View style={{ marginTop: 3 }}>
                <Temps s={ia?.inici} url={url} />
              </View>
            </View>
            <View style={s.text}>
              <Meta parts={[ia ? TIPUS_COMPROMIS_LABEL[ia.tipus] : null, ia?.tema ? t(ia.tema) : null]} style={{ color: C.blau, fontWeight: 500 }} />
              <Text style={[s.cos, { fontSize: 10.2, marginTop: 2 }]}>{t(c.text)}</Text>
              <Cita text={ia?.cita} url={url} />
              <View style={{ flexDirection: "row", marginTop: 6, alignItems: "center", justifyContent: "space-between" }}>
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  {r.regidor(c.autorRegidorId) ? (
                    <Persona id={c.autorRegidorId} r={r} grupId={c.grupId} prefix="Ho assumeix" />
                  ) : (
                    <Meta parts={[autor ? `Ho assumeix ${autor}` : null]} />
                  )}
                  {c.dataPrevista ? <Text style={[s.meta, { marginLeft: 8 }]}>{`·   Termini: ${dataCurta(c.dataPrevista)}`}</Text> : null}
                </View>
                <Estat estat={c.estat} label={c.estatLabel} />
              </View>
            </View>
          </View>
        );
      })}
      {senseRegistre.length ? (
        <>
          {registre.length ? <SubTitol text="Detectats per l’anàlisi" nota="Encara no consten al registre de seguiment" /> : null}
          {senseRegistre.map((c, i) => {
            const autor = c.autorRegidorId ? nomAmbGrup(r, c.autorRegidorId, c.grupId) : c.grupId ? r.nomGrup(c.grupId) : "";
            return (
              <View key={i} style={[s.fila, { paddingVertical: 7, borderBottomWidth: 0.4, borderBottomColor: C.filet2 }]} wrap={false}>
                <View style={s.marge}>
                  <Temps s={c.inici} url={url} />
                </View>
                <View style={s.text}>
                  <Meta parts={[TIPUS_COMPROMIS_LABEL[c.tipus], c.tema ? t(c.tema) : null]} style={{ color: C.blau, fontWeight: 500 }} />
                  <Text style={[s.cos, { marginTop: 2 }]}>{t(c.text)}</Text>
                  <Cita text={c.cita} url={url} />
                  <View style={{ flexDirection: "row", alignItems: "center", marginTop: 3 }}>
                    {r.regidor(c.autorRegidorId) ? (
                      <Persona id={c.autorRegidorId} r={r} grupId={c.grupId} prefix="Ho assumeix" />
                    ) : (
                      <Meta parts={[autor ? `Ho assumeix ${autor}` : null]} />
                    )}
                    {c.dataPrevista ? <Text style={[s.meta, { marginLeft: 8 }]}>{`·   Termini: ${dataCurta(c.dataPrevista)}`}</Text> : null}
                  </View>
                </View>
              </View>
            );
          })}
        </>
      ) : null}
      {a.anuncis.length ? (
        <>
          <SubTitol text="Anuncis" nota="Informacions avançades pel govern o pels grups" />
          {a.anuncis.map((x, i) => {
            const autor = x.autorRegidorId ? nomAmbGrup(r, x.autorRegidorId, x.grupId) : x.grupId ? r.nomGrup(x.grupId) : "";
            return (
              <View key={i} style={[s.fila, { paddingVertical: 6, borderBottomWidth: 0.4, borderBottomColor: C.filet2 }]} wrap={false}>
                <View style={s.marge}>
                  <Temps s={x.inici} url={url} />
                </View>
                <View style={s.text}>
                  <Text style={s.cos}>{t(x.text)}</Text>
                  <Cita text={x.cita} url={url} />
                  {autor ? (
                    <View style={{ marginTop: 3 }}>
                      {r.regidor(x.autorRegidorId) ? <Persona id={x.autorRegidorId} r={r} grupId={x.grupId} prefix="Anuncia" /> : <Text style={s.meta}>{`Anuncia: ${autor}`}</Text>}
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })}
        </>
      ) : null}
    </Seccio>
  );
}

// ─── Temes tractats ──────────────────────────────────────────────────────────

export function Temes({ d, r, num: n, trenca, primera }: PropsSeccio) {
  const items = d.analisi.temes;
  if (!items.length) return null;
  const url = d.ple.youtubeUrl;
  const ambSegons = items.map((x) => ({ ...x, seg: x.segons ?? (x.inici != null && x.fi != null ? Math.max(0, x.fi - x.inici) : undefined) }));
  const max = Math.max(1, ...ambSegons.map((x) => x.seg ?? 0));
  const W = { tema: 140, interval: 64, durada: 48, barra: 70, dom: 52 };
  const wDist = AMPLE - W.tema - W.interval - W.durada - W.barra - W.dom;
  return (
    <Seccio
      num={n}
      titol="Temes tractats"
      compacte={items.length <= 10}
      entradeta="Temps dedicat a cada tema i distribució de la paraula entre grups"
      trenca={trenca}
      primera={primera}
    >
      <View wrap={items.length > 10}>
        <View style={s.taulaCap} wrap={false}>
          <Text style={[s.taulaCapText, { width: W.tema }]}>Tema</Text>
          <Text style={[s.taulaCapText, { width: W.interval }]}>Interval</Text>
          <Text style={[s.taulaCapText, { width: W.durada, textAlign: "right", paddingRight: 8 }]}>Durada</Text>
          <Text style={[s.taulaCapText, { width: W.barra }]}> </Text>
          <Text style={[s.taulaCapText, { width: W.dom, paddingLeft: 10 }]}>Domina</Text>
          <Text style={[s.taulaCapText, { width: wDist, paddingLeft: 10 }]}>Paraula per grup (%)</Text>
        </View>
        {ambSegons.map((x, i) => {
          const pg = Object.entries(x.perGrup ?? {}).sort((a, b) => b[1] - a[1]);
          const totalPg = pg.reduce((a, [, v]) => a + v, 0);
          return (
            <View key={i} style={[s.taulaFila, { alignItems: "flex-start", paddingVertical: 6 }]} wrap={false}>
              <Text style={{ width: W.tema, fontFamily: "Serif", fontWeight: 600, fontSize: 9.2, lineHeight: 1.25, paddingRight: 8 }}>{t(x.titol)}</Text>
              <View style={{ width: W.interval }}>
                {x.inici != null ? (
                  <Text style={{ lineHeight: 1.3 }}>
                    <Link src={enllacVideo(url, x.inici)} style={[s.temps, { fontSize: 6.8 }]}>
                      {marca(x.inici)}
                    </Link>
                    {x.fi != null ? <Text style={[s.tempsGris]}>{` – ${marca(x.fi)}`}</Text> : null}
                  </Text>
                ) : null}
              </View>
              <Text style={[s.dada, { width: W.durada, textAlign: "right", paddingRight: 8 }]}>{x.seg != null ? durada(x.seg) : ""}</Text>
              <View style={{ width: W.barra, paddingTop: 4 }}>{x.seg != null ? <Barra proporcio={x.seg / max} color={C.tinta2} alt={2} fons={false} /> : null}</View>
              <View style={{ width: W.dom, paddingLeft: 10 }}>{x.grupDominant ? <Grup id={x.grupDominant} r={r} /> : null}</View>
              <View style={{ width: wDist, paddingLeft: 10, paddingTop: 2 }}>
                {pg.length ? (
                  <>
                    <BarraApilada alt={5} parts={pg.map(([g, v]) => ({ valor: v, color: r.color(g) }))} />
                    <Text style={[s.meta, { fontSize: 6.4, marginTop: 2 }]}>
                      {pg.map(([g, v]) => `${r.sigles(g)} ${Math.round(totalPg ? (v / totalPg) * 100 : 0)}`).join(" · ")}
                    </Text>
                  </>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </Seccio>
  );
}

// ─── Confrontacions i interaccions ───────────────────────────────────────────

export function Confrontacions({ d, r, num: n, trenca, primera }: PropsSeccio) {
  const a = d.analisi;
  if (!a.confrontacions.length && !a.interaccions.length) return null;
  const url = d.ple.youtubeUrl;
  const conf = [...a.confrontacions].sort((x, y) => y.intensitat - x.intensitat);
  const inter = [...a.interaccions].sort((x, y) => (x.inici ?? 0) - (y.inici ?? 0));
  return (
    <Seccio
      num={n}
      titol="Confrontacions i interaccions"
      compacte={conf.length + inter.length <= 7}
      entradeta="Qui s’ha enfrontat amb qui, amb quina intensitat i per quin motiu"
      trenca={trenca}
      primera={primera}
    >
      {conf.length ? (
        <>
          <View wrap={conf.length > 10}>
            <View style={s.taulaCap} wrap={false}>
              <Text style={[s.taulaCapText, { width: COL_MARGE + MITGER }]}>Vídeo</Text>
              <Text style={[s.taulaCapText, { width: 130 }]}>Grups</Text>
              <Text style={[s.taulaCapText, { flex: 1 }]}>Motiu</Text>
              <Text style={[s.taulaCapText, { width: 96 }]}>Intensitat</Text>
            </View>
            {conf.map((c, i) => (
              <View key={i} style={[s.taulaFila, { paddingVertical: 6, alignItems: "flex-start" }]} wrap={false}>
                <View style={{ width: COL_MARGE + MITGER }}>
                  <Temps s={c.inici} url={url} />
                </View>
                <View style={{ width: 130, flexDirection: "row", alignItems: "center" }}>
                  <Grup id={c.grupA} r={r} mida={7.8} pes={600} color={C.tinta} />
                  <Text style={[s.meta, { marginHorizontal: 6 }]}>i</Text>
                  <Grup id={c.grupB} r={r} mida={7.8} pes={600} color={C.tinta} />
                </View>
                <Text style={[s.cosPetit, { flex: 1, paddingRight: 10, color: C.tinta }]}>{c.tema ? t(c.tema) : "—"}</Text>
                <View style={{ width: 96, flexDirection: "row", alignItems: "flex-end" }}>
                  <Graons valor={c.intensitat} />
                  <Text style={[s.meta, { marginLeft: 6, fontSize: 7 }]}>{intensitatLabel(c.intensitat)}</Text>
                </View>
              </View>
            ))}
          </View>
          {conf.some((c) => c.cita) ? (
            <View style={{ marginTop: 6 }}>
              {conf
                .filter((c) => c.cita)
                .map((c, i) => (
                  <Fila key={i} marge={<Text style={[s.meta, { fontSize: 6.6 }]}>{`${r.sigles(c.grupA)} i ${r.sigles(c.grupB)}`}</Text>}>
                    <Cita text={c.cita} url={url} inici={c.inici} />
                  </Fila>
                ))}
            </View>
          ) : null}
        </>
      ) : null}

      {inter.length ? (
        <>
          <View wrap={inter.length > 8}>
            <SubTitol text="Interaccions entre regidors" nota={inter.length === 1 ? "1 registrada" : `${inter.length} registrades, per ordre cronològic`} />
            {inter.map((x, i) => {
              const de_ = nomAmbGrup(r, x.deRegidorId) || "Regidor/a no identificat/da";
              const a_ = x.aRegidorId ? nomAmbGrup(r, x.aRegidorId) || "Regidor/a no identificat/da" : x.aGrupId ? `grup ${r.sigles(x.aGrupId)}` : "";
              const to = x.to;
              const toText = to
                ? [
                    typeof to.sentiment === "number" ? `to ${sentimentLabel(to.sentiment).toLowerCase()}` : null,
                    typeof to.confrontacio === "number" ? `confrontació ${pct(to.confrontacio)}` : null,
                    typeof to.carregaEmocional === "number" ? `càrrega emocional ${pct(to.carregaEmocional)}` : null,
                    typeof to.formalitat === "number" ? `formalitat ${pct(to.formalitat)}` : null,
                  ]
                : [];
              return (
                <View key={i} style={[s.fila, { paddingVertical: 5, borderBottomWidth: 0.4, borderBottomColor: C.filet2 }]} wrap={false}>
                  <View style={s.marge}>
                    <Temps s={x.inici} url={url} />
                  </View>
                  <View style={s.text}>
                    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
                      <Text style={[s.etiquetaBlau, { width: 74 }]}>{TIPUS_INTERACCIO_LABEL[x.tipus] ?? x.tipus}</Text>
                      <RetratRegidor id={x.deRegidorId} r={r} mida={14} />
                      <Text style={{ fontFamily: "Sans", fontWeight: 600, fontSize: 7.8, color: C.tinta }}>{de_}</Text>
                      {a_ ? <Text style={[s.meta, { marginHorizontal: 6 }]}>a</Text> : null}
                      {a_ ? <RetratRegidor id={x.aRegidorId} r={r} mida={14} /> : null}
                      {a_ ? <Text style={{ fontFamily: "Sans", fontSize: 7.8, color: C.tinta }}>{a_}</Text> : null}
                    </View>
                    <View style={{ marginLeft: 74 + (r.regidor(x.deRegidorId) ? 19 : 0) }}>
                      <Meta parts={toText} style={{ fontSize: 6.9, marginTop: 1 }} />
                      {to?.nota ? <Text style={[s.cosPetit, { fontStyle: "italic", marginTop: 1 }]}>{t(to.nota)}</Text> : null}
                      <Cita text={x.cita} url={url} />
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        </>
      ) : null}
    </Seccio>
  );
}

// ─── Moments clau ────────────────────────────────────────────────────────────

export function MomentsClau({ d, num: n, trenca, primera }: PropsSeccio) {
  const items = [...d.analisi.momentsClau].sort((a, b) => a.inici - b.inici);
  if (!items.length) return null;
  const url = d.ple.youtubeUrl;
  const total = Math.max(d.ple.duradaSegons ?? 0, ...items.map((x) => x.inici + 60));
  const pas = total > 3 * 3600 ? 3600 : total > 5400 ? 1800 : 900;
  const marques = Array.from({ length: Math.floor(total / pas) + 1 }, (_, i) => i * pas);
  const ampleLinia = COL_TEXT;
  return (
    <Seccio num={n} titol="Moments clau" compacte={items.length <= 8} entradeta="Els instants decisius de la sessió, amb enllaç directe al vídeo" trenca={trenca} primera={primera}>
      <Fila wrap={false} marge={<Text style={[s.etiqueta, { marginTop: 14 }]}>Cronologia</Text>}>
        <View style={{ height: 40, position: "relative", width: ampleLinia }}>
          <View style={{ position: "absolute", left: 0, right: 0, top: 20, height: 0.8, backgroundColor: C.tinta }} />
          {marques.map((m) => (
            <View key={m} style={{ position: "absolute", left: (m / total) * ampleLinia, top: 18 }}>
              <View style={{ width: 0.5, height: 5, backgroundColor: C.tinta }} />
              <Text style={{ position: "absolute", top: 8, left: -12, width: 24, textAlign: "center", fontFamily: "Sans", fontSize: 5.8, color: C.gris }}>
                {minSeg(m).replace(/:00$/, "")}
              </Text>
            </View>
          ))}
          {items.map((x, i) => {
            const left = (x.inici / total) * ampleLinia;
            return (
              <View key={i} style={{ position: "absolute", left: left - 6, top: 0, width: 12, alignItems: "center" }}>
                <Text style={{ fontFamily: "Sans", fontWeight: 600, fontSize: 6.4, color: C.blau }}>{i + 1}</Text>
                <View style={{ width: 0.6, height: 8, backgroundColor: C.blau, marginTop: 1 }} />
                <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: C.blau }} />
              </View>
            );
          })}
        </View>
      </Fila>
      {items.map((x, i) => (
        <View key={i} style={[s.fila, { paddingVertical: 6, borderTopWidth: 0.4, borderTopColor: C.filet2, marginTop: i ? 0 : 8 }]} wrap={false}>
          <View style={[s.marge, { flexDirection: "row", alignItems: "flex-start" }]}>
            <Text style={{ width: 16, fontFamily: "Sans", fontWeight: 600, fontSize: 7.4, color: C.blau }}>{i + 1}</Text>
            <Temps s={x.inici} url={url} />
          </View>
          <View style={s.text}>
            <Text style={s.titolItem}>{t(x.titol)}</Text>
            {x.descripcio ? <Text style={[s.cos, { marginTop: 1 }]}>{t(x.descripcio)}</Text> : null}
          </View>
        </View>
      ))}
    </Seccio>
  );
}

// ─── Contradiccions ──────────────────────────────────────────────────────────

export function Contradiccions({ d, r, num: n, trenca, primera }: PropsSeccio) {
  const items = d.analisi.contradiccions;
  if (!items.length) return null;
  const url = d.ple.youtubeUrl;
  return (
    <Seccio
      num={n}
      titol="Contradiccions detectades"
      compacte={items.length <= 2}
      entradeta="Afirmacions incompatibles entre si fetes durant la mateixa sessió"
      trenca={trenca}
      primera={primera}
    >
      {items.map((x, i) => {
        const qui = x.regidorId ? nomAmbGrup(r, x.regidorId, x.grupId) : x.grupId ? r.nomGrup(x.grupId) : "";
        const cites = [
          { cita: x.cita1, inici: x.inici1, label: "Primera afirmació" },
          { cita: x.cita2, inici: x.inici2, label: "Segona afirmació" },
        ].filter((c) => c.cita);
        return (
          <View key={i} style={{ marginTop: i ? 14 : 0, paddingTop: i ? 12 : 0, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet }} wrap={false}>
            <Fila
              marge={
                qui ? (
                  <View>
                    <RetratRegidor id={x.regidorId} r={r} mida={18} style={{ marginBottom: 4 }} />
                    <Text style={[s.metaFort, { lineHeight: 1.35 }]}>{qui}</Text>
                  </View>
                ) : null
              }
            >
              <Text style={s.cos}>{t(x.descripcio)}</Text>
            </Fila>
            {cites.length ? (
              <Fila style={{ marginTop: 8 }}>
                <View style={{ flexDirection: "row" }}>
                  {cites.map((c, k) => (
                    <View key={k} style={{ flex: 1, paddingRight: k === 0 ? 14 : 0 }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 1 }}>
                        <Text style={s.etiqueta}>{c.label}</Text>
                        <Temps s={c.inici} url={url} />
                      </View>
                      <View style={s.cita}>
                        <Text style={s.citaText}>{`«${t(c.cita).replace(/^[«"“]+|[»"”]+$/g, "")}»`}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              </Fila>
            ) : null}
          </View>
        );
      })}
    </Seccio>
  );
}

// ─── Paraules clau ───────────────────────────────────────────────────────────

export function ParaulesClau({ d, r, num: n, trenca, primera }: PropsSeccio) {
  const items = [...d.analisi.paraulesClau].sort((a, b) => (b.freq ?? 0) - (a.freq ?? 0));
  if (!items.length) return null;
  const max = Math.max(1, ...items.map((x) => x.freq ?? 0));
  const ambFreq = items.some((x) => x.freq != null);
  const ambGrups = items.some((x) => x.perGrup && Object.keys(x.perGrup).length);
  return (
    <Seccio num={n} titol="Paraules clau" compacte={items.length <= 14} entradeta="Termes més repetits i qui els ha fet servir" trenca={trenca} primera={primera}>
      <View wrap={items.length > 14}>
        <View style={s.taulaCap} wrap={false}>
          <Text style={[s.taulaCapText, { width: 22 }]}>#</Text>
          <Text style={[s.taulaCapText, { width: 150 }]}>Terme</Text>
          {ambFreq ? <Text style={[s.taulaCapText, { width: 40, textAlign: "right" }]}>Mencions</Text> : null}
          {ambFreq ? <Text style={[s.taulaCapText, { width: 100, paddingLeft: 10 }]}> </Text> : null}
          {ambGrups ? <Text style={[s.taulaCapText, { flex: 1, paddingLeft: 10 }]}>Per grup</Text> : null}
        </View>
        {items.map((x, i) => {
          const pg = Object.entries(x.perGrup ?? {})
            .filter(([, v]) => v > 0)
            .sort((a, b) => b[1] - a[1]);
          return (
            <View key={i} style={[s.taulaFila, { paddingVertical: 4 }]} wrap={false}>
              <Text style={[s.meta, { width: 22 }]}>{i + 1}</Text>
              <Text style={{ width: 150, fontFamily: "Serif", fontStyle: "italic", fontSize: 10, color: C.tinta }}>{t(x.terme)}</Text>
              {ambFreq ? <Text style={[s.dada, { width: 40, textAlign: "right", fontWeight: 600 }]}>{x.freq ?? ""}</Text> : null}
              {ambFreq ? <View style={{ width: 100, paddingLeft: 10 }}>{x.freq ? <Barra proporcio={x.freq / max} color={C.blau} alt={2} fons={false} /> : null}</View> : null}
              {ambGrups ? (
                <View style={{ flex: 1, paddingLeft: 10, flexDirection: "row", flexWrap: "wrap" }}>
                  {pg.map(([g, v]) => (
                    <View key={g} style={{ flexDirection: "row", alignItems: "center", marginRight: 9 }}>
                      <MarcaGrup color={r.color(g)} mida={4.5} style={{ marginRight: 3 }} />
                      <Text style={[s.meta, { fontSize: 7 }]}>{`${r.sigles(g)} ${v}`}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </Seccio>
  );
}

// ─── Nota metodològica ───────────────────────────────────────────────────────

export function NotaMetodologica({ d, num: n, trenca, primera }: PropsSeccio) {
  const a = d.analisi;
  const o = d.origen;
  const fonts = d.ple.teActa
    ? "la transcripció automàtica de l’enregistrament de la sessió, amb els torns atribuïts a cada regidor, i l’acta oficial adjunta, que preval en cas de discrepància sobre les votacions"
    : "la transcripció automàtica de l’enregistrament de la sessió, amb els torns atribuïts a cada regidor. No s’hi ha adjuntat l’acta oficial: les votacions s’han deduït del que s’escolta al vídeo";
  return (
    <Seccio num={n} titol="Nota metodològica" compacte={a.limitacions.length <= 6} trenca={trenca} primera={primera}>
      <Fila marge={<Text style={s.etiqueta}>Fonts</Text>}>
        <Text style={s.cosPetit}>{`Aquest informe s’ha elaborat a partir de ${fonts}.`}</Text>
      </Fila>
      <Fila style={{ marginTop: 10 }} marge={<Text style={s.etiqueta}>Elaboració</Text>}>
        <Text style={s.cosPetit}>
          {`Anàlisi generada per un model d’intel·ligència artificial${o.model ? ` (${o.model})` : ""} i revisada i acceptada per ${o.revisadaPer ? t(o.revisadaPer) : "un administrador"}${o.acceptadaAt ? ` el ${dataHora(o.acceptadaAt)}` : ""}, abans d’incorporar-la a Clio. El temps de paraula, la composició del consistori i el registre de compromisos no són obra de la IA: els calcula Clio a partir de les seves pròpies dades.`}
        </Text>
        <Text style={[s.cosPetit, { marginTop: 5 }]}>
          Les valoracions de to, intensitat i pertinència de les respostes són estimacions qualitatives del model. Cal contrastar amb l’enregistrament qualsevol cita abans de
          fer-la servir en públic: les marques de temps del marge enllacen amb el moment exacte del vídeo.
        </Text>
        {d.analisiV1 ? (
          <Text style={[s.cosPetit, { marginTop: 5, fontStyle: "italic" }]}>
            Aquesta anàlisi segueix un format antic i pot no incloure el detall del debat, les posicions ni els compromisos.
          </Text>
        ) : null}
      </Fila>
      {a.limitacions.length ? (
        <Fila style={{ marginTop: 10 }} marge={<Text style={s.etiqueta}>Limitacions</Text>}>
          <Llista items={a.limitacions} estil={{ fontSize: 8.8, color: C.tinta2 }} />
        </Fila>
      ) : null}
      <Fila style={{ marginTop: 10 }} marge={<Text style={s.etiqueta}>Enregistrament</Text>}>
        <Link src={d.ple.youtubeUrl} style={[s.cosPetit, s.enllac]}>
          {d.ple.youtubeUrl}
        </Link>
      </Fila>
      <Fila style={{ marginTop: 10 }} marge={<Text style={s.etiqueta}>Generació</Text>}>
        <Text style={s.cosPetit}>{`Document generat ${d.generat.per ? `per ${t(d.generat.per)} ` : ""}el ${dataHora(d.generat.at)}. Ús intern i confidencial.`}</Text>
      </Fila>
    </Seccio>
  );
}
