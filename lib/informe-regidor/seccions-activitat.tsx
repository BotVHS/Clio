/**
 * Fitxa del regidor/a en PDF — Resum i Activitat (com les pestanyes de la fitxa).
 */

import { Text, View } from "@react-pdf/renderer";
import type { FitxaEsdeveniment } from "../municipi-regidor-fitxa";
import { AMPLE, C, COL_MARGE, COL_TEXT, MITGER, s } from "../informe-ple/estils";
import { Barra, MarcaGrup } from "../informe-ple/grafics";
import { Fila, Seccio, SubTitol } from "../informe-ple/peces";
import { dataCurta, durada, num, t } from "../informe-ple/util";
import { avisosQualitat, columnesTemps, dataPle, mesCurt, perRevisar, type InformeRegidorPle } from "./dades";
import { Columnes, Linies } from "./grafics";
import { Buit, EtiquetaMarge, IMes, Llistat, MargePle, RefPle, Xifres, type Ctx, type PropsSeccio } from "./peces";

/** «Ple de juny de 2026» (o el títol del vídeo) */
export function nomPle(p: InformeRegidorPle | undefined): string {
  return t(p?.titolPeriode ?? p?.titol ?? "Ple");
}

export function pctText(v: number | null | undefined, decimals = 0): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${v.toFixed(decimals).replace(".", ",")} %`;
}

function signe(v: number, decimals = 2): string {
  const x = Math.abs(v).toFixed(decimals).replace(".", ",");
  return v > 0 ? `+${x}` : v < 0 ? `−${x}` : x;
}

// ─── Peces compartides ───────────────────────────────────────────────────────

function GraficTemps({ c, alt = 84 }: { c: Ctx; alt?: number }) {
  const f = c.d.fitxa;
  const cols = columnesTemps(f);
  if (!cols.length) return <Buit text="Encara no hi ha cap ple transcrit dins del seu mandat." />;
  return (
    <Columnes
      alt={alt}
      items={cols.map((x) => ({
        valor: x.segons,
        color: c.r.color(x.grupId),
        atenuat: !x.enMandat,
        etiqueta: mesCurt(c.ple(x.pleId)),
        sobre: x.segons > 0 ? String(Math.round(x.segons / 60)) : "",
      }))}
      referencia={f.activitat.mitjanaConsistoriPerPle || null}
      referenciaLabel={`Mitjana del consistori per ple: ${durada(f.activitat.mitjanaConsistoriPerPle)}${cols.some((x) => !x.enMandat) ? " · columnes atenuades: fora del seu mandat" : ""}`}
    />
  );
}

function TemesBarres({ c, max }: { c: Ctx; max: number }) {
  const f = c.d.fitxa;
  const temes = f.temes.slice(0, max);
  if (!temes.length) return <Text style={[s.cosPetit, { fontStyle: "italic", color: C.gris }]}>Cal l’anàlisi IA dels plens (temes amb minuts) per repartir el temps per tema.</Text>;
  const top = temes[0].segons || 1;
  const total = f.temes.reduce((a, x) => a + x.segons, 0) || 1;
  return (
    <View>
      {temes.map((x) => (
        <View key={x.tema} style={{ paddingVertical: 3, borderBottomWidth: 0.4, borderBottomColor: C.filet2 }} wrap={false}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
            <Text style={[s.dada, { flex: 1, paddingRight: 6 }]}>{t(x.tema)}</Text>
            <Text style={[s.meta, { color: C.tinta2 }]}>
              <Text style={{ fontWeight: 600, color: C.tinta }}>{durada(x.segons)}</Text>
              {`  ·  ${pctText((x.segons / total) * 100)}  ·  ${x.plens} ${x.plens === 1 ? "ple" : "plens"}`}
            </Text>
          </View>
          <View style={{ marginTop: 2.5 }}>
            <Barra proporcio={x.segons / top} alt={2.5} />
          </View>
        </View>
      ))}
    </View>
  );
}

function filaCronologia(c: Ctx, e: FitxaEsdeveniment, i: number) {
        const consistori = e.tipus !== "PLE";
  const p = c.ple(e.pleId);
  return (
    <View key={i} style={s.fila} wrap={false}>
      <View style={[s.marge, { paddingTop: 1 }]}>
        <Text style={[s.meta, { fontSize: 7, color: C.tinta2 }]}>{e.data ? dataCurta(e.data) : "Sense data"}</Text>
      </View>
      <View style={[s.text, { borderLeftWidth: 0.6, borderLeftColor: C.filet, paddingLeft: 11, paddingBottom: 8, position: "relative" }]}>
        <View
          style={{
            position: "absolute",
            left: -3.3,
            top: 2.5,
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: consistori ? C.blau : e.destacat ? C.tinta : C.blanc,
            borderWidth: 0.8,
            borderColor: consistori ? C.blau : C.tinta2,
          }}
        />
        <View style={{ flexDirection: "row", alignItems: "flex-end", flexWrap: "wrap" }}>
          <Text style={{ fontFamily: "Serif", fontWeight: 600, fontSize: 9.4, color: consistori ? C.blau : C.tinta, lineHeight: 1.3 }}>{e.tipus === "PLE" ? nomPle(p) : t(e.titol)}</Text>
          {e.destacat && e.tipus === "PLE" ? <Text style={[s.etiqueta, { color: C.tinta, marginLeft: 8, marginBottom: 1.5 }]}>A revisar</Text> : null}
        </View>
        {e.fets.length || (p && e.inici != null) ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginTop: 1 }}>
            {e.fets.length ? <Text style={[s.meta, { marginRight: 8 }]}>{e.fets.map((x) => t(x)).join("  ·  ")}</Text> : null}
            {p && e.inici != null ? <RefPle c={c} refm={{ pleId: p.id, inici: e.inici }} ambData={false} /> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Cronologia({ c, titol, nota, items }: { c: Ctx; titol: string; nota?: string; items: FitxaEsdeveniment[] }) {
  return <Llistat titol={titol} nota={nota} items={items} render={(e, i) => filaCronologia(c, e, i)} />;
}

// ─── Resum ───────────────────────────────────────────────────────────────────

export function SeccioResum({ c, num: n, primera }: PropsSeccio) {
  const f = c.d.fitxa;
  const a = f.activitat;
  const avisos = avisosQualitat(f);
  const revisar = perRevisar(f);
  const cites = f.citesClau.slice(0, 3);
  const recents = [...f.cronologia].reverse().slice(0, 4);
  const xifres = [
    { etiqueta: "Plens amb intervenció", valor: `${num(a.plensAmbParaula)} / ${num(a.plensMandat)}`, detall: `Assistència activa ${pctText(a.assistenciaActiva)}` },
    { etiqueta: "Temps de paraula", valor: durada(a.segons) || "0 s", detall: `${durada(a.segonsPerPle) || "0 s"} per ple` },
    { etiqueta: "Posició al consistori", valor: a.rangPerPle ? `${a.rangPerPle.posicio}a / ${a.rangPerPle.de}` : "—", detall: "Per temps per ple del mandat" },
    { etiqueta: "Quota del temps del grup", valor: pctText(a.pctTempsGrup), detall: `${pctText(a.pctTempsConsistori, 1)} del consistori` },
    { etiqueta: "Coincidència amb el grup", valor: pctText(f.vots.coincidenciaGrup), detall: `${num(f.vots.votacions)} votacions` },
    {
      etiqueta: "Preguntes fetes",
      valor: num(f.preguntes.fetes.length),
      detall: f.preguntes.pctSatisfFetes != null ? `${pctText(f.preguntes.pctSatisfFetes)} ben respostes` : `${num(f.preguntes.rebudes.length)} rebudes`,
    },
    { etiqueta: "Compromisos", valor: num(f.compromisos.items.length), detall: f.compromisos.pctCompliment != null ? `Compliment ${pctText(f.compromisos.pctCompliment)}` : "Sense avaluar" },
    { etiqueta: "Interaccions", valor: num(f.interaccions.fetes + f.interaccions.rebudes), detall: `${num(f.interaccions.fetes)} iniciades · ${num(f.interaccions.rebudes)} rebudes` },
  ];

  return (
    <Seccio num={n} titol="Resum" entradeta="Els indicadors principals de la seva activitat als plens" primera={primera}>
      <Xifres items={xifres} />
      {avisos.length ? (
        <Fila style={{ marginTop: 12 }} marge={<Text style={s.etiqueta}>Qualitat</Text>}>
          {avisos.map((x) => (
            <Text key={x} style={[s.cosPetit, { fontStyle: "italic", color: C.gris }]}>
              {x}
            </Text>
          ))}
        </Fila>
      ) : null}

      <View wrap={false}>
        <SubTitol text="Temps de paraula per ple" nota="Calculat per Clio · color del grup que tenia aquell dia · minuts sobre cada columna" />
        <GraficTemps c={c} />
      </View>

      <View style={{ flexDirection: "row", marginTop: 4 }} wrap={false}>
        <View style={{ width: (AMPLE - 24) * 0.42 }}>
          <SubTitol text="Per revisar" />
          {revisar.map((x) => (
            <View key={x.text} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 3.5, borderBottomWidth: 0.4, borderBottomColor: C.filet2 }}>
              <Text style={{ width: 26, fontFamily: "Serif", fontWeight: x.n ? 600 : 300, fontSize: 13, lineHeight: 1, color: x.n ? C.blau : C.gris2 }}>{x.n}</Text>
              <Text style={[s.cosPetit, { flex: 1, color: x.n ? C.tinta : C.gris }]}>{x.text}</Text>
            </View>
          ))}
        </View>
        <View style={{ flex: 1, marginLeft: 24 }}>
          <SubTitol text="Temes on més parla" nota="Calculat per Clio" />
          <TemesBarres c={c} max={6} />
        </View>
      </View>

      <Llistat
        titol="Cites clau"
        nota="Seleccionades per l’anàlisi transversal"
        items={cites}
        render={(x, i) => (
          <Fila key={i} style={{ marginTop: i ? 8 : 0 }} wrap={false} marge={<MargePle c={c} refm={x.ref} />}>
            <View style={[s.cita, { marginTop: 0 }]}>
              <Text style={s.citaText}>{`«${t(x.cita).replace(/^[«"“]+|[»"”]+$/g, "")}»`}</Text>
            </View>
            {x.tema ? <Text style={[s.meta, { marginLeft: 10.4, marginTop: 1 }]}>{t(x.tema)}</Text> : null}
          </Fila>
        )}
      />

      <Cronologia c={c} titol="Activitat recent" nota="Més recent primer" items={recents} />
    </Seccio>
  );
}

// ─── Activitat ───────────────────────────────────────────────────────────────

const MAX_CRONOLOGIA = 40;

export function SeccioActivitat({ c, num: n, primera }: PropsSeccio) {
  const f = c.d.fitxa;
  const a = f.activitat;
  const files = f.serie.filter((x) => x.enMandat || x.segons > 0);
  const ambTo = f.serie.filter((x) => x.to && (x.to.sentiment != null || x.to.confrontacio != null || x.to.formalitat != null));
  const maxN = Math.max(1, ...f.paraulesClau.map((p) => p.n));
  const crono = [...f.cronologia].reverse();
  const W = { ple: 196, temps: 52, pct: 50, pos: 56, torns: 40 };

  return (
    <Seccio num={n} titol="Activitat" entradeta="Temps de paraula, temes, to i cronologia, calculats sobre els torns atribuïts a la transcripció" primera={primera}>
      <Xifres
        items={[
          { etiqueta: "Intervencions de 20 s o més", valor: num(a.intervencions), detall: `${num(a.interjeccions)} interjeccions · ${num(a.torns)} torns` },
          { etiqueta: "Durada mitjana del torn", valor: durada(a.mitjanaTorn) || "—", detall: a.tornMesLlarg ? `Màxim: ${durada(a.tornMesLlarg.durada)}` : undefined },
          { etiqueta: "Ritme", valor: a.ritme == null ? "—" : `${num(a.ritme)} p/min`, detall: `${num(a.paraules)} paraules en total` },
          { etiqueta: "Temps per ple", valor: durada(a.segonsPerPle) || "—", detall: `Mitjana del consistori: ${durada(a.mitjanaConsistoriPerPle) || "—"}` },
        ]}
      />
      {a.tornMesLlarg ? (
        <Fila style={{ marginTop: 10 }} marge={<Text style={s.etiqueta}>Torn més llarg</Text>}>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
            <Text style={[s.cosPetit, { marginRight: 8 }]}>{`${durada(a.tornMesLlarg.durada)} al ${nomPle(c.ple(a.tornMesLlarg.pleId)).replace(/^Ple /, "ple ")}`}</Text>
            <RefPle c={c} refm={{ pleId: a.tornMesLlarg.pleId, inici: a.tornMesLlarg.inici }} />
          </View>
        </Fila>
      ) : null}

      {files.length ? (
        <Llistat
          titol="Detall per ple"
          nota="Més recent primer · la marca de temps obre el vídeo al seu primer torn"
          cap={
          <View style={s.taulaCap}>
            <Text style={[s.taulaCapText, { width: W.ple }]}>Ple</Text>
            <Text style={[s.taulaCapText, { width: W.temps, textAlign: "right" }]}>Temps</Text>
            <Text style={[s.taulaCapText, { width: W.pct, textAlign: "right" }]}>% del ple</Text>
            <Text style={[s.taulaCapText, { width: W.pos, textAlign: "right" }]}>Posició</Text>
            <Text style={[s.taulaCapText, { width: W.torns, textAlign: "right" }]}>Torns</Text>
            <Text style={[s.taulaCapText, { flex: 1, textAlign: "right" }]}>Primer torn</Text>
          </View>
          }
          items={[...files].reverse()}
          render={(x) => {
            const p = c.ple(x.pleId);
            return (
              <View key={x.pleId} style={[s.taulaFila, { paddingVertical: 3.6 }]} wrap={false}>
                <View style={{ width: W.ple, paddingRight: 6, flexDirection: "row", alignItems: "center" }}>
                  <MarcaGrup color={c.r.color(x.grupId)} mida={5} style={{ marginRight: 5 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.dada, { color: x.enMandat ? C.tinta : C.gris }]}>{nomPle(p)}</Text>
                    <Text style={[s.meta, { fontSize: 6.6, lineHeight: 1.2 }]}>{`${dataPle(p)}${x.enMandat ? "" : " · fora del seu mandat"}`}</Text>
                  </View>
                </View>
                <Text style={[s.dada, { width: W.temps, textAlign: "right", fontWeight: 600 }]}>{x.segons ? durada(x.segons) : "—"}</Text>
                <Text style={[s.dada, { width: W.pct, textAlign: "right" }]}>{x.segons ? pctText(x.pctPle, 1) : "—"}</Text>
                <Text style={[s.dada, { width: W.pos, textAlign: "right", color: C.gris }]}>{x.posicio ? `${x.posicio}a / ${x.parlants}` : "—"}</Text>
                <Text style={[s.dada, { width: W.torns, textAlign: "right" }]}>{x.torns || "—"}</Text>
                <View style={{ flex: 1, alignItems: "flex-end" }}>{x.primerTorn != null ? <RefPle c={c} refm={{ pleId: x.pleId, inici: x.primerTorn }} ambData={false} /> : null}</View>
              </View>
            );
          }}
        />
      ) : (
        <>
          <SubTitol text="Detall per ple" />
          <Buit text="Sense plens dins del seu mandat." />
        </>
      )}

      <View style={{ flexDirection: "row" }} wrap={false}>
        <View style={{ flex: 1 }}>
          <SubTitol text="Temps per tema" nota="Solapament amb els temes de cada ple" />
          <TemesBarres c={c} max={12} />
        </View>
        <View style={{ flex: 1, marginLeft: 24 }}>
          <SubTitol text="Paraules clau" nota="Més característiques que la resta" />
          {f.paraulesClau.length ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {f.paraulesClau.slice(0, 30).map((p) => (
                <View key={p.terme} style={{ flexDirection: "row", alignItems: "flex-end", marginRight: 9, marginBottom: 4 }}>
                  <Text style={{ fontFamily: "Serif", fontSize: 8 + Math.round((p.n / maxN) * 5), color: C.blau, lineHeight: 1.2 }}>{t(p.terme)}</Text>
                  <Text style={{ fontFamily: "Sans", fontSize: 5.8, color: C.gris2, marginLeft: 2, marginBottom: 1.5 }}>{p.n}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={[s.cosPetit, { fontStyle: "italic", color: C.gris }]}>Encara no hi ha prou text transcrit per extreure’n paraules clau.</Text>
          )}
        </View>
      </View>

      <View wrap={false}>
        <SubTitol text="Evolució del to" nota={`Valoració de la IA a cada ple · ${f.to.plens} ${f.to.plens === 1 ? "ple" : "plens"} amb dades`} />
        {ambTo.length >= 2 ? (
          <View style={{ flexDirection: "row" }}>
            <View style={{ width: COL_MARGE }}>
              {[
                ["Sentiment", f.to.sentiment == null ? "—" : signe(f.to.sentiment)],
                ["Confrontació", f.to.confrontacio == null ? "—" : pctText(f.to.confrontacio * 100)],
                ["Formalitat", f.to.formalitat == null ? "—" : pctText(f.to.formalitat * 100)],
                ["Càrrega emocional", f.to.carregaEmocional == null ? "—" : pctText(f.to.carregaEmocional * 100)],
              ].map(([k, v]) => (
                <View key={k} style={{ marginBottom: 5 }}>
                  <Text style={[s.etiqueta, { fontSize: 5.8 }]}>{k}</Text>
                  <Text style={{ fontFamily: "Serif", fontSize: 11, color: C.tinta, lineHeight: 1.15 }}>{v}</Text>
                </View>
              ))}
              <Text style={[s.meta, { fontSize: 6.2 }]}>Mitjanes del període</Text>
            </View>
            <View style={{ marginLeft: MITGER }}>
              <Linies
                amplada={COL_TEXT}
                etiquetes={ambTo.map((x) => mesCurt(c.ple(x.pleId)))}
                series={[
                  { label: "Sentiment (−1…1 reescalat a 0…1)", color: C.blau, valors: ambTo.map((x) => (x.to!.sentiment == null ? null : (x.to!.sentiment + 1) / 2)) },
                  { label: "Confrontació", color: C.tinta, dash: "3 1.6", valors: ambTo.map((x) => x.to!.confrontacio) },
                  { label: "Formalitat", color: C.blauMig, dash: "1 1.4", valors: ambTo.map((x) => x.to!.formalitat) },
                ]}
              />
            </View>
          </View>
        ) : (
          <Buit text="Cal el to per regidor de com a mínim dos plens amb anàlisi IA per dibuixar-ne l’evolució." />
        )}
      </View>

      <Cronologia c={c} titol="Cronologia" nota="Alta, canvis de grup, plens i baixa · més recent primer" items={crono.slice(0, MAX_CRONOLOGIA)} />
      <IMes total={crono.length} mostrats={MAX_CRONOLOGIA} que="esdeveniments" />
      <Fila style={{ marginTop: 4 }} marge={<EtiquetaMarge linies={["Nota"]} />}>
        <Text style={s.meta}>Tots els temps es calculen a partir dels torns atribuïts a la transcripció de cada ple.</Text>
      </Fila>
    </Seccio>
  );
}
