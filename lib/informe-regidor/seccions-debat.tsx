/**
 * Fitxa del regidor/a en PDF — Vots i Debat (com les pestanyes de la fitxa).
 */

import { Text, View } from "@react-pdf/renderer";
import { RESULTAT_LABEL, SENTIT_LABEL, TIPUS_INTERACCIO_LABEL, TIPUS_PUNT_LABEL, type SentitVot } from "../municipi-plens-ia";
import type { FitxaPregunta, FitxaRelacio } from "../municipi-regidor-fitxa";
import { AMPLE, C, s } from "../informe-ple/estils";
import { BarraApilada, Escala, MarcaGrup, SimbolVot } from "../informe-ple/grafics";
import { Fila, RetratRegidor, Seccio, SubTitol } from "../informe-ple/peces";
import { num, respostaLabel, t } from "../informe-ple/util";
import { dataPle, teDebat, teVots } from "./dades";
import { Buit, IMes, Llistat, MargePle, RefPle, Xifres, type Ctx, type PropsSeccio } from "./peces";
import { pctText } from "./seccions-activitat";

const ORDRE_SENTIT: SentitVot[] = ["FAVOR", "CONTRA", "ABSTENCIO", "ABSENT", "DIVIDIT"];
const COLOR_SENTIT: Record<SentitVot, string> = { FAVOR: C.blau, CONTRA: C.tinta, ABSTENCIO: C.blauMig, ABSENT: C.filet2, DIVIDIT: C.gris2 };
const POSTURA: Record<string, string> = { DEFENSA: "Defensa", CRITICA: "Critica", QUESTIONA: "Qüestiona", NEUTRAL: "Neutral" };

const MAX_VOTACIONS = 40;
const MAX_INTERACCIONS = 16;
const MAX_PREGUNTES = 16;
const MAX_POSICIONS = 24;

/** Nom d'un regidor o grup amb les sigles: «Elena Vidal (PSC)» */
function nomRelacio(c: Ctx, id: string | null | undefined, esGrup = false): string {
  if (!id) return "No identificat";
  if (esGrup) return c.r.nomGrup(id);
  const reg = c.r.regidor(id);
  if (!reg) return "Regidor/a no identificat/da";
  const g = c.r.grup(reg.grupId);
  return g ? `${reg.nom} (${c.r.sigles(g.id)})` : reg.nom;
}

function Sentit({ sentit, nota }: { sentit: SentitVot; nota?: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <SimbolVot sentit={sentit} mida={7} />
      <Text style={[s.dada, { marginLeft: 4 }]}>{SENTIT_LABEL[sentit]}</Text>
      {nota ? <Text style={[s.meta, { marginLeft: 3, fontSize: 6.4 }]}>{nota}</Text> : null}
    </View>
  );
}

// ─── Vots ────────────────────────────────────────────────────────────────────

export function SeccioVots({ c, num: n, primera }: PropsSeccio) {
  const f = c.d.fitxa;
  const v = f.vots;
  if (!teVots(f)) {
    return (
      <Seccio num={n} titol="Vots" primera={primera} compacte>
        <Buit text="Cap ple del seu mandat té encara l’anàlisi IA acceptada: els vots surten de les votacions que hi detecta (i de l’acta, si n’hi ha)." />
      </Seccio>
    );
  }
  const darreres = v.darreres.slice(0, MAX_VOTACIONS);
  const W = { data: 52, punt: 214, vot: 82, res: 62 };
  return (
    <Seccio num={n} titol="Vots" entradeta="Vot individual si l’anàlisi el registra; si no, el del seu grup aquell dia" primera={primera}>
      <Xifres
        items={[
          { etiqueta: "Votacions", valor: num(v.votacions), detall: `${num(v.individuals)} amb vot individual registrat` },
          { etiqueta: "Coincidència amb el grup", valor: pctText(v.coincidenciaGrup), detall: "Sense comptar absències" },
          { etiqueta: "Trencaments de disciplina", valor: num(v.trencaments.length), detall: "Vots diferents del seu grup", alerta: v.trencaments.length > 0 },
          { etiqueta: "Absències", valor: num(v.perSentit.ABSENT), detall: v.votacions ? pctText((v.perSentit.ABSENT / v.votacions) * 100) : undefined },
        ]}
      />

      {v.votacions ? (
        <View wrap={false}>
          <SubTitol text="Sentit dels vots" nota={`${num(v.votacions)} votacions`} />
          <BarraApilada alt={10} parts={ORDRE_SENTIT.map((x) => ({ valor: v.perSentit[x], color: COLOR_SENTIT[x] }))} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 6 }}>
            {ORDRE_SENTIT.filter((x) => v.perSentit[x] > 0).map((x) => (
              <View key={x} style={{ flexDirection: "row", alignItems: "center", marginRight: 16 }}>
                <SimbolVot sentit={x} mida={7} />
                <Text style={[s.meta, { marginLeft: 4, color: C.tinta2 }]}>{`${SENTIT_LABEL[x]}  ${v.perSentit[x]} (${pctText((v.perSentit[x] / v.votacions) * 100)})`}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {v.trencaments.length ? (
        <Llistat titol="Trencaments de disciplina de grup" nota={`${v.trencaments.length}`} items={v.trencaments} render={(x, i) => (
          <Fila key={i} style={{ paddingVertical: 6, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet2 }} wrap={false} marge={<MargePle c={c} refm={x} />}>
            <Text style={s.titolItem}>{t(x.punt)}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
              <Text style={[s.etiqueta, { marginRight: 5 }]}>Grup</Text>
              <Sentit sentit={x.sentitGrup} />
              <Text style={[s.etiquetaBlau, { marginLeft: 14, marginRight: 5 }]}>El seu vot</Text>
              <Sentit sentit={x.sentitPropi} />
              <Text style={[s.meta, { marginLeft: 14 }]}>{`Resultat: ${RESULTAT_LABEL[x.resultat] ?? x.resultat}`}</Text>
            </View>
          </Fila>
        )} />
      ) : (
        <>
          <SubTitol text="Trencaments de disciplina de grup" />
          <Buit text="Sempre ha votat igual que el seu grup." />
        </>
      )}

      {darreres.length ? (
        <>
          <Llistat
            titol="Darreres votacions"
            nota="Més recent primer"
            cap={
          <View style={s.taulaCap}>
            <Text style={[s.taulaCapText, { width: W.data }]}>Ple</Text>
            <Text style={[s.taulaCapText, { width: W.punt }]}>Punt</Text>
            <Text style={[s.taulaCapText, { width: W.vot }]}>Vot</Text>
            <Text style={[s.taulaCapText, { width: W.res }]}>Resultat</Text>
            <Text style={[s.taulaCapText, { flex: 1, textAlign: "right" }]}>Vídeo</Text>
          </View>
            }
            items={darreres}
            render={(x, i) => (
            <View key={i} style={[s.taulaFila, { alignItems: "flex-start", paddingVertical: 3.6 }]} wrap={false}>
              <Text style={[s.meta, { width: W.data, fontSize: 7 }]}>{dataPle(c.ple(x.pleId))}</Text>
              <Text style={[s.dada, { width: W.punt, paddingRight: 8, lineHeight: 1.3 }]}>{t(x.punt)}</Text>
              <View style={{ width: W.vot }}>
                <Sentit sentit={x.sentit} nota={x.individual ? "ind." : undefined} />
              </View>
              <Text style={[s.dada, { width: W.res, color: C.gris }]}>{RESULTAT_LABEL[x.resultat] ?? x.resultat}</Text>
              <View style={{ flex: 1, alignItems: "flex-end" }}>{x.inici != null ? <RefPle c={c} refm={x} ambData={false} /> : null}</View>
            </View>
            )}
          />
          <Text style={[s.meta, { marginTop: 4, fontSize: 6.6 }]}>«ind.»: vot individual registrat (no el del grup).</Text>
        </>
      ) : null}

      <Llistat titol="Propostes presentades" nota={`${f.propostes.length}`} items={f.propostes} render={(x, i) => (
            <Fila key={i} style={{ paddingVertical: 5, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet2 }} wrap={false} marge={<MargePle c={c} refm={x} />}>
              <Text style={s.etiquetaBlau}>{[x.tipus && x.tipus !== "ALTRE" ? TIPUS_PUNT_LABEL[x.tipus] : "Proposta", x.resultat ? RESULTAT_LABEL[x.resultat] ?? x.resultat : null].filter(Boolean).join("   ·   ")}</Text>
              <Text style={[s.cos, { marginTop: 2 }]}>{t(x.titol)}</Text>
            </Fila>
      )} />
    </Seccio>
  );
}

// ─── Debat ───────────────────────────────────────────────────────────────────

function TaulaRelacions({ c, titol, items }: { c: Ctx; titol: string; items: FitxaRelacio[] }) {
  const max = Math.max(1, ...items.map((x) => x.n));
  return (
    <View>
      <View style={s.taulaCap} wrap={false}>
        <Text style={[s.taulaCapText, { flex: 1 }]}>{titol}</Text>
        <Text style={[s.taulaCapText, { width: 24, textAlign: "right" }]}>N</Text>
        <Text style={[s.taulaCapText, { width: 64, paddingLeft: 8 }]}>Tipus</Text>
        <Text style={[s.taulaCapText, { width: 50, textAlign: "right" }]}>Confr.</Text>
      </View>
      {items.slice(0, 8).map((x) => {
        const altres = Math.max(0, x.n - x.retrets - x.acords);
        return (
          <View key={x.id} style={[s.taulaFila, { paddingVertical: 3.4 }]} wrap={false}>
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", paddingRight: 4 }}>
              {x.esGrup ? <MarcaGrup color={c.r.color(x.id)} mida={6} style={{ marginRight: 6 }} /> : <RetratRegidor id={x.id} r={c.r} mida={14} style={{ marginRight: 6 }} />}
              <Text style={[s.dada, { flex: 1, fontSize: 7.6 }]}>{nomRelacio(c, x.id, x.esGrup)}</Text>
            </View>
            <Text style={[s.dada, { width: 24, textAlign: "right", fontWeight: 600 }]}>{x.n}</Text>
            <View style={{ width: 64, paddingLeft: 8 }}>
              <View style={{ width: `${(x.n / max) * 100}%` }}>
                <BarraApilada
                  alt={4}
                  parts={[
                    { valor: x.retrets, color: C.tinta },
                    { valor: x.acords, color: C.blau },
                    { valor: altres, color: C.filet },
                  ]}
                />
              </View>
            </View>
            <Text style={[s.meta, { width: 50, textAlign: "right" }]}>{x.confrontacio == null ? "—" : pctText(x.confrontacio * 100)}</Text>
          </View>
        );
      })}
      {items.length > 8 ? <Text style={[s.meta, { marginTop: 3, fontSize: 6.6 }]}>{`I ${items.length - 8} més.`}</Text> : null}
    </View>
  );
}

function Pregunta({ c, q, direccio, primera }: { c: Ctx; q: FitxaPregunta; direccio: "FETA" | "REBUDA"; primera?: boolean }) {
  return (
    <Fila style={{ paddingVertical: 6, borderTopWidth: primera ? 0 : 0.4, borderTopColor: C.filet2 }} wrap={false} marge={<MargePle c={c} refm={q} />}>
      <Text style={s.meta}>{direccio === "FETA" ? `A ${nomRelacio(c, q.altreRegidorId)}` : `De ${nomRelacio(c, q.altreRegidorId)}`}</Text>
      <View style={{ flexDirection: "row", marginTop: 2 }}>
        <Text style={{ width: 16, fontFamily: "Sans", fontWeight: 600, fontSize: 8, color: C.blau, marginTop: 1.4 }}>P.</Text>
        <Text style={[s.cos, { flex: 1, fontWeight: 600 }]}>{t(q.pregunta)}</Text>
      </View>
      <View style={{ flexDirection: "row", marginTop: 2 }}>
        <Text style={{ width: 16, fontFamily: "Sans", fontWeight: 600, fontSize: 8, color: C.tinta2, marginTop: 1.4 }}>R.</Text>
        <View style={{ flex: 1 }}>
          {q.resposta ? <Text style={s.cosPetit}>{t(q.resposta)}</Text> : <Text style={[s.cosPetit, { fontStyle: "italic", color: C.gris }]}>No es va respondre durant la sessió.</Text>}
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 2 }}>
            {q.resposta ? (
              <Text style={[s.etiqueta, { color: q.satisfactoria === true ? C.blau : q.satisfactoria === false ? C.tinta : C.gris, marginRight: 10 }]}>
                {q.satisfactoria === false ? "— " : ""}
                {respostaLabel(q.satisfactoria, true)}
              </Text>
            ) : null}
            {q.respostaInici != null ? <RefPle c={c} refm={{ pleId: q.pleId, inici: q.respostaInici }} ambData={false} /> : null}
          </View>
        </View>
      </View>
    </Fila>
  );
}

function compteTipus(m: Record<string, number>): string {
  return Object.entries(m)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${TIPUS_INTERACCIO_LABEL[k] ?? k} ${v}`)
    .join("  ·  ");
}

export function SeccioDebat({ c, num: n, primera }: PropsSeccio) {
  const f = c.d.fitxa;
  if (!teDebat(f)) {
    return (
      <Seccio num={n} titol="Debat" primera={primera} compacte>
        <Buit text="Les preguntes, les interaccions i les posicions surten de l’anàlisi IA de cada ple. Encara no n’hi ha cap d’acceptada amb dades seves." />
      </Seccio>
    );
  }
  const p = f.preguntes;
  const it = f.interaccions;
  const retretsFets = (it.perTipusFetes.RETRET ?? 0) + (it.perTipusFetes.INTERRUPCIO ?? 0) + (it.perTipusFetes["AL·LUSIO"] ?? 0);
  const items = [...it.items].sort((a, b) => (b.confrontacio ?? 0) - (a.confrontacio ?? 0)).slice(0, MAX_INTERACCIONS);
  const postures = Object.entries(f.perPostura).sort((a, b) => b[1] - a[1]);

  return (
    <Seccio num={n} titol="Debat" entradeta="Amb qui interactua, amb quin to, quines preguntes fa i rep i quina posició pren" primera={primera}>
      <Xifres
        items={[
          { etiqueta: "Preguntes fetes", valor: num(p.fetes.length), detall: p.pctSatisfFetes != null ? `${pctText(p.pctSatisfFetes)} amb resposta satisfactòria` : "Sense valoració" },
          { etiqueta: "Preguntes rebudes", valor: num(p.rebudes.length), detall: p.pctSatisfRebudes != null ? `Respon bé el ${pctText(p.pctSatisfRebudes)}` : "Sense valoració" },
          { etiqueta: "Interaccions que inicia", valor: num(it.fetes), detall: `${num(retretsFets)} retrets, interrupcions o al·lusions` },
          { etiqueta: "Interaccions que rep", valor: num(it.rebudes), detall: `+ ${num(it.rebudesGrup)} adreçades al seu grup` },
        ]}
      />

      {it.objectius.length || it.origens.length ? (
        <View wrap={false}>
          <SubTitol text="Amb qui debat" nota="Barres: negre = retrets, blau = acords, gris = altres · confrontació mitjana" />
          <View style={{ flexDirection: "row" }}>
            <View style={{ width: (AMPLE - 22) / 2 }}>{it.objectius.length ? <TaulaRelacions c={c} titol="A qui s’adreça" items={it.objectius} /> : <Buit columna={false} text="No consta que s’adreci a ningú." />}</View>
            <View style={{ width: (AMPLE - 22) / 2, marginLeft: 22 }}>
              {it.origens.length ? <TaulaRelacions c={c} titol="Qui se li adreça" items={it.origens} /> : <Buit columna={false} text="No consta que ningú s’hi adreci directament." />}
            </View>
          </View>
          <Fila style={{ marginTop: 10 }} marge={<Text style={s.etiqueta}>Per tipus</Text>}>
            {Object.keys(it.perTipusFetes).length ? <Text style={s.cosPetit}>{`Inicia: ${compteTipus(it.perTipusFetes)}`}</Text> : null}
            {Object.keys(it.perTipusRebudes).length ? <Text style={s.cosPetit}>{`Rep: ${compteTipus(it.perTipusRebudes)}`}</Text> : null}
          </Fila>
        </View>
      ) : null}

      {items.length ? (
        <>
          <Llistat titol="Interaccions destacades" nota="De més a menys confrontació" items={items} render={(x, i) => (
            <Fila key={i} style={{ paddingVertical: 5, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet2 }} wrap={false} marge={<MargePle c={c} refm={x} />}>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
                <Text style={[s.etiquetaBlau, { marginRight: 8 }]}>{`${x.direccio === "FETA" ? "Inicia" : "Rep"} · ${TIPUS_INTERACCIO_LABEL[x.tipus] ?? x.tipus}`}</Text>
                <Text style={[s.meta, { color: C.tinta2, marginRight: 10 }]}>
                  {x.direccio === "FETA" ? "a " : "de "}
                  {x.altreRegidorId ? nomRelacio(c, x.altreRegidorId) : x.altreGrupId ? c.r.nomGrup(x.altreGrupId) : "no identificat"}
                </Text>
                {x.confrontacio != null ? (
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <Text style={[s.meta, { fontSize: 6.6, marginRight: 3 }]}>confrontació</Text>
                    <Escala valor={x.confrontacio} amplada={46} />
                  </View>
                ) : null}
              </View>
              {x.cita ? (
                <View style={[s.cita, { marginTop: 3 }]}>
                  <Text style={[s.citaText, { fontSize: 8.8 }]}>{`«${t(x.cita).replace(/^[«"“]+|[»"”]+$/g, "")}»`}</Text>
                </View>
              ) : null}
            </Fila>
          )} />
          <IMes total={it.items.length} mostrats={items.length} que="interaccions" />
        </>
      ) : null}

      {p.fetes.length ? (
        <>
          <Llistat titol="Preguntes que fa" nota={`${p.fetes.length}${p.pctSatisfFetes != null ? ` · ${pctText(p.pctSatisfFetes)} amb resposta satisfactòria` : ""}`} items={p.fetes.slice(0, MAX_PREGUNTES)} render={(q, i) => <Pregunta key={i} c={c} q={q} direccio="FETA" primera={i === 0} />} />
          <IMes total={p.fetes.length} mostrats={MAX_PREGUNTES} que="preguntes" />
        </>
      ) : null}

      {p.rebudes.length ? (
        <>
          <Llistat titol="Preguntes que rep" nota={`${p.rebudes.length}${p.pctSatisfRebudes != null ? ` · respon satisfactòriament el ${pctText(p.pctSatisfRebudes)}` : ""}`} items={p.rebudes.slice(0, MAX_PREGUNTES)} render={(q, i) => <Pregunta key={i} c={c} q={q} direccio="REBUDA" primera={i === 0} />} />
          <IMes total={p.rebudes.length} mostrats={MAX_PREGUNTES} que="preguntes" />
        </>
      ) : null}

      {f.posicions.length ? (
        <>
          <Llistat
            titol="Posicions en els punts de l’ordre del dia"
            nota={postures.map(([k, v]) => `${POSTURA[k] ?? k} ${v}`).join(" · ")}
            items={f.posicions.slice(0, MAX_POSICIONS)}
            render={(x, i) => (
            <Fila key={i} style={{ paddingVertical: 5, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet2 }} wrap={false} marge={<MargePle c={c} refm={x} />}>
              <Text style={s.etiquetaBlau}>{[POSTURA[x.postura] ?? x.postura, x.tipus && x.tipus !== "ALTRE" ? TIPUS_PUNT_LABEL[x.tipus] : null].filter(Boolean).join("   ·   ")}</Text>
              <Text style={[s.titolItem, { marginTop: 2, fontSize: 9.8 }]}>{t(x.punt)}</Text>
              {x.arguments.length ? <Text style={[s.cosPetit, { marginTop: 2 }]}>{x.arguments.map((a) => t(a)).join(" · ")}</Text> : null}
              {x.cita ? (
                <View style={[s.cita, { marginTop: 3 }]}>
                  <Text style={[s.citaText, { fontSize: 8.8 }]}>{`«${t(x.cita).replace(/^[«"“]+|[»"”]+$/g, "")}»`}</Text>
                </View>
              ) : null}
            </Fila>
          )} />
          <IMes total={f.posicions.length} mostrats={MAX_POSICIONS} que="posicions" />
        </>
      ) : null}
    </Seccio>
  );
}
