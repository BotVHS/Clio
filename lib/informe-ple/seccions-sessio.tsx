/**
 * Informe PDF — seccions de context: resum executiu, to del debat, composició i temps de paraula.
 */

import { Text, View } from "@react-pdf/renderer";
import type { AnalisiPle } from "../municipi-plens-ia";
import type { InformeDades, InformeRegidor } from "./dades";
import { AMPLE, C, COL_MARGE, MITGER, s } from "./estils";
import { Barra, BarraApilada, Escala, Hemicicle, MarcaGrup } from "./grafics";
import { Fila, RetratRegidor, Seccio, SubTitol } from "./peces";
import { dataLlarga, durada, filesVot, minSeg, nivellLabel, num, pct, sentimentLabel, t, type Resolutor } from "./util";

export interface PropsSeccio {
  d: InformeDades;
  r: Resolutor;
  num: string;
  trenca?: boolean;
  primera?: boolean;
}

const COLOR_ALTRES = "#b9b3a9";
const COLOR_NO_ID = "#e4dfd6";

function paragrafs(text: string): string[] {
  return text
    .split(/\n\s*\n|\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function signe(v: number, decimals = 2): string {
  const x = v.toFixed(decimals).replace(".", ",");
  return v > 0 ? `+${x}` : v < 0 ? `−${x.slice(1)}` : x;
}

// ─── 01 · Resum executiu ─────────────────────────────────────────────────────

export function ResumExecutiu({ d, r, num: n, trenca, primera }: PropsSeccio) {
  const a = d.analisi;
  const ps = paragrafs(a.resum);
  const files = filesVot(a);
  const compta = (res: string) => files.filter((f) => f.resultat === res).length;
  const aprovats = compta("APROVAT");
  const rebutjats = compta("REBUTJAT");
  const altres = files.length - aprovats - rebutjats;
  const unanimes = files.filter((f) => f.unanimitat).length;
  const nCompromisos = Math.max(d.compromisos.length, a.compromisos.length);
  const nAcords = a.acords.length || a.punts.filter((p) => p.acord).length;
  const tp = d.tempsParaula;
  const identificat = tp ? tp.totalSegons - tp.noIdentificatSegons : 0;

  const votacionsText = files.length
    ? [
        aprovats && `${aprovats} ${aprovats === 1 ? "aprovada" : "aprovades"}`,
        rebutjats && `${rebutjats} ${rebutjats === 1 ? "rebutjada" : "rebutjades"}`,
        altres && `${altres} amb un altre resultat`,
      ]
        .filter(Boolean)
        .join(", ")
    : "";

  const xifres: { valor: string; etiqueta: string; nota?: string }[] = [
    a.punts.length ? { valor: String(a.punts.length), etiqueta: a.punts.length === 1 ? "punt de l’ordre del dia" : "punts de l’ordre del dia" } : null,
    files.length ? { valor: String(files.length), etiqueta: files.length === 1 ? "votació" : "votacions", nota: votacionsText } : null,
    files.length ? { valor: String(unanimes), etiqueta: unanimes === 1 ? "votació per unanimitat" : "votacions per unanimitat" } : null,
    nAcords ? { valor: String(nAcords), etiqueta: nAcords === 1 ? "acord adoptat" : "acords adoptats" } : null,
    nCompromisos ? { valor: String(nCompromisos), etiqueta: nCompromisos === 1 ? "compromís públic registrat" : "compromisos públics registrats" } : null,
    a.preguntes.length ? { valor: String(a.preguntes.length), etiqueta: a.preguntes.length === 1 ? "pregunta al govern" : "preguntes al govern" } : null,
  ].filter(Boolean) as { valor: string; etiqueta: string; nota?: string }[];

  const fitxa: [string, string][] = [
    d.ple.dataCelebracio ? ["Data", dataLlarga(d.ple.dataCelebracio, true)] : null,
    d.ple.subtitol ? ["Sessió", t(d.ple.subtitol)] : null,
    d.ple.duradaSegons ? ["Durada", `${durada(d.ple.duradaSegons)} (${minSeg(d.ple.duradaSegons)})`] : null,
    tp && tp.totalSegons ? ["Temps de paraula atribuït", `${minSeg(identificat)} · ${pct(identificat / tp.totalSegons)} de la parla`] : null,
    d.grups.length ? ["Grups al consistori", `${d.grups.filter((g) => g.escons > 0).length} · ${d.grups.reduce((x, g) => x + g.escons, 0)} regidors`] : null,
    ["Fonts", d.ple.teActa ? "Vídeo de la sessió i acta oficial" : "Vídeo de la sessió"],
  ].filter(Boolean) as [string, string][];

  return (
    <Seccio num={n} titol="Resum executiu" trenca={trenca} primera={primera}>
      {ps.length ? (
        <Fila marge={<Text style={s.etiquetaBlau}>En síntesi</Text>}>
          <Text style={s.entradeta}>{t(ps[0])}</Text>
          {ps.slice(1).map((p, i) => (
            <Text key={i} style={[s.cos, { marginTop: 7 }]}>
              {t(p)}
            </Text>
          ))}
        </Fila>
      ) : null}
      {d.ple.descripcio ? (
        <Fila style={{ marginTop: 12 }} marge={<Text style={s.etiqueta}>Descripció</Text>}>
          <Text style={s.cosPetit}>{t(d.ple.descripcio)}</Text>
        </Fila>
      ) : null}

      {xifres.length ? (
        <View style={{ marginTop: 24 }} wrap={false}>
          <Fila
            marge={
              <View>
                <Text style={s.etiqueta}>La sessió</Text>
                <Text style={s.etiqueta}>en xifres</Text>
              </View>
            }
          >
            <View style={{ flexDirection: "row", borderTopWidth: 0.6, borderTopColor: C.tinta }}>
              {[xifres.slice(0, Math.ceil(xifres.length / 2)), xifres.slice(Math.ceil(xifres.length / 2))].map((col, ci) => (
                <View key={ci} style={{ flex: 1, paddingRight: ci === 0 ? 16 : 0 }}>
                  {col.map((x, i) => (
                    <View key={i} style={{ flexDirection: "row", alignItems: "flex-start", paddingVertical: 5, borderBottomWidth: 0.4, borderBottomColor: C.filet2 }}>
                      <Text style={{ width: 34, fontFamily: "Serif", fontWeight: 300, fontSize: 21, lineHeight: 1, color: C.blau }}>{x.valor}</Text>
                      <View style={{ flex: 1, paddingTop: 2 }}>
                        <Text style={{ fontFamily: "Serif", fontSize: 9.4, lineHeight: 1.3, color: C.tinta }}>{x.etiqueta}</Text>
                        {x.nota ? <Text style={{ fontFamily: "Serif", fontStyle: "italic", fontSize: 8.2, lineHeight: 1.3, color: C.gris }}>{x.nota}</Text> : null}
                      </View>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </Fila>
        </View>
      ) : null}

      <View style={{ marginTop: 22 }} wrap={false}>
        <Fila marge={<Text style={s.etiqueta}>Fitxa</Text>}>
          {fitxa.map(([k, v]) => (
            <View key={k} style={{ flexDirection: "row", paddingVertical: 3.2, borderBottomWidth: 0.4, borderBottomColor: C.filet2 }}>
              <Text style={[s.meta, { width: 128 }]}>{k}</Text>
              <Text style={[s.cosPetit, { flex: 1, color: C.tinta }]}>{v}</Text>
            </View>
          ))}
        </Fila>
      </View>

      <ToDebat d={d} r={r} />
    </Seccio>
  );
}

// ─── To del debat ────────────────────────────────────────────────────────────

type ToDiscurs = NonNullable<NonNullable<AnalisiPle["to"]>["global"]>;

const INDICADORS: { clau: keyof ToDiscurs; label: string; divergent?: boolean; extrems: [string, string] }[] = [
  { clau: "sentiment", label: "Sentiment", divergent: true, extrems: ["negatiu", "positiu"] },
  { clau: "confrontacio", label: "Confrontació", extrems: ["baixa", "alta"] },
  { clau: "carregaEmocional", label: "Càrrega emocional", extrems: ["baixa", "alta"] },
  { clau: "formalitat", label: "Formalitat", extrems: ["col·loquial", "formal"] },
];

function valorText(clau: keyof ToDiscurs, v: number): string {
  return clau === "sentiment" ? `${sentimentLabel(v)} (${signe(v)})` : `${nivellLabel(v)} (${pct(v)})`;
}

function ToDebat({ d, r }: { d: InformeDades; r: Resolutor }) {
  const to = d.analisi.to;
  if (!to) return null;
  const g = to.global;
  const indicadorsGlobals = g ? INDICADORS.filter((x) => typeof g[x.clau] === "number") : [];
  const perGrup = Object.entries(to.perGrup ?? {}).sort(([a], [b]) => d.grups.findIndex((x) => x.id === a) - d.grups.findIndex((x) => x.id === b));
  const perRegidor = Object.entries(to.perRegidor ?? {});
  if (!indicadorsGlobals.length && !g?.nota && !perGrup.length && !perRegidor.length) return null;

  return (
    <View>
      <SubTitol text="To del debat" nota="Valoració de la IA sobre el conjunt de les intervencions" />
      {g ? (
        <Fila
          marge={
            <View>
              <Text style={s.etiqueta}>Conjunt</Text>
              <Text style={s.etiqueta}>de la sessió</Text>
            </View>
          }
          wrap={false}
        >
          {g.nota ? <Text style={[s.cos, { fontStyle: "italic", marginBottom: 8 }]}>{t(g.nota)}</Text> : null}
          {indicadorsGlobals.map((x) => {
            const v = g[x.clau] as number;
            return (
              <View key={x.clau} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 3, borderBottomWidth: 0.4, borderBottomColor: C.filet2 }}>
                <Text style={[s.metaFort, { width: 98 }]}>{x.label}</Text>
                <Text style={[s.meta, { width: 40, textAlign: "right", paddingRight: 4, fontSize: 6.6, color: C.gris2 }]}>{x.extrems[0]}</Text>
                <Escala valor={v} min={x.divergent ? -1 : 0} max={1} divergent={x.divergent} amplada={110} />
                <Text style={[s.meta, { width: 44, paddingLeft: 4, fontSize: 6.6, color: C.gris2 }]}>{x.extrems[1]}</Text>
                <Text style={[s.cosPetit, { flex: 1, textAlign: "right", color: C.tinta }]}>{valorText(x.clau, v)}</Text>
              </View>
            );
          })}
        </Fila>
      ) : null}
      {perGrup.length ? <TaulaTo titol="Per grup" files={perGrup.map(([id, v]) => ({ id, nom: r.sigles(id), color: r.color(id), nomLlarg: r.nomGrup(id), to: v }))} /> : null}
      {perRegidor.length ? (
        <TaulaTo
          titol="Per regidor"
          files={perRegidor.map(([id, v]) => ({
            id,
            nom: r.nomRegidor(id),
            color: r.color(r.regidor(id)?.grupId),
            nomLlarg: r.grupDe(id) ? r.sigles(r.grupDe(id)!.id) : "",
            to: v,
          }))}
          regidors
          r={r}
        />
      ) : null}
    </View>
  );
}

function TaulaTo({
  titol,
  files,
  regidors = false,
  r,
}: {
  titol: string;
  files: { id: string; nom: string; nomLlarg: string; color: string; to: ToDiscurs }[];
  regidors?: boolean;
  r?: Resolutor;
}) {
  const colNom = regidors ? 150 : 150;
  const colInd = (AMPLE - colNom) / 4;
  return (
    <View style={{ marginTop: 16 }} wrap={files.length > 12}>
      <View style={s.taulaCap} wrap={false} minPresenceAhead={40}>
        <Text style={[s.taulaCapText, { width: colNom }]}>{titol}</Text>
        {INDICADORS.map((x) => (
          <Text key={x.clau} style={[s.taulaCapText, { width: colInd }]}>
            {x.label}
          </Text>
        ))}
      </View>
      {files.map((f) => (
        <View key={f.id} wrap={false} style={{ borderBottomWidth: 0.4, borderBottomColor: C.filet2, paddingVertical: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{ width: colNom, flexDirection: "row", alignItems: "center", paddingRight: 6 }}>
              {regidors && r ? <RetratRegidor id={f.id} r={r} mida={13} /> : <MarcaGrup color={f.color} mida={5.5} />}
              <Text style={[s.metaFort, { color: C.tinta }]}>{f.nom}</Text>
              {regidors && f.nomLlarg ? <Text style={[s.meta, { marginLeft: 4 }]}>{f.nomLlarg}</Text> : null}
              {!regidors ? <Text style={[s.meta, { marginLeft: 5, fontSize: 6.6, maxWidth: colNom - 50 }]}>{f.nomLlarg}</Text> : null}
            </View>
            {INDICADORS.map((x) => {
              const v = f.to[x.clau];
              return (
                <View key={x.clau} style={{ width: colInd, flexDirection: "row", alignItems: "center" }}>
                  {typeof v === "number" ? (
                    <>
                      <Escala valor={v} min={x.divergent ? -1 : 0} divergent={x.divergent} amplada={colInd - 34} />
                      <Text style={[s.meta, { marginLeft: 3, fontSize: 6.8, color: C.tinta2 }]}>{x.clau === "sentiment" ? signe(v) : pct(v)}</Text>
                    </>
                  ) : (
                    <Text style={s.tempsGris}>—</Text>
                  )}
                </View>
              );
            })}
          </View>
          {f.to.nota ? <Text style={[s.cosPetit, { fontStyle: "italic", marginLeft: colNom, marginTop: 2, fontSize: 8.2 }]}>{t(f.to.nota)}</Text> : null}
        </View>
      ))}
    </View>
  );
}

// ─── Composició del consistori ───────────────────────────────────────────────

const ORDRE_ROL = (r: InformeRegidor) => (/alcald/i.test(r.rol) && !/tin/i.test(r.rol) ? 0 : /tin/i.test(r.rol) ? 1 : r.portaveu ? 2 : 3);

export function Composicio({ d, r, num: n, trenca, primera }: PropsSeccio) {
  const grups = d.grups.filter((g) => g.escons > 0);
  const total = grups.reduce((a, g) => a + g.escons, 0);
  if (!total && !d.regidors.length) return null;
  const govern = grups.filter((g) => g.govern);
  const oposicio = grups.filter((g) => !g.govern);
  const escGovern = govern.reduce((a, g) => a + g.escons, 0);
  const majoria = Math.floor(total / 2) + 1;
  const llistaSigles = (gs: typeof grups) => {
    const x = gs.map((g) => r.sigles(g.id));
    return x.length > 1 ? `${x.slice(0, -1).join(", ")} i ${x[x.length - 1]}` : (x[0] ?? "");
  };
  const frase =
    total && govern.length
      ? `El govern (${llistaSigles(govern)}) sumava ${escGovern} dels ${total} regidors del consistori; la majoria absoluta és de ${majoria}. ${
          escGovern >= majoria
            ? "El govern disposava de majoria absoluta."
            : `Al govern li faltaven ${majoria - escGovern} ${majoria - escGovern === 1 ? "vot" : "vots"} per a la majoria absoluta.`
        }`
      : total
        ? `El consistori comptava amb ${total} regidors; la majoria absoluta és de ${majoria}.`
        : "";

  const perGrup = d.grups
    .map((g) => ({ g, membres: d.regidors.filter((x) => x.grupId === g.id).sort((a, b) => ORDRE_ROL(a) - ORDRE_ROL(b) || a.nom.localeCompare(b.nom, "ca")) }))
    .filter((x) => x.membres.length);
  const sensGrup = d.regidors.filter((x) => !x.grupId || !r.grup(x.grupId));

  const filaGrup = (g: (typeof grups)[number]) => (
    <View key={g.id} style={[s.taulaFila, { paddingVertical: 3.6 }]}>
      <MarcaGrup color={g.color} mida={6} />
      <Text style={[s.dada, { flex: 1, paddingRight: 6 }]}>{t(g.nom)}</Text>
      <Text style={[s.meta, { width: 34 }]}>{r.sigles(g.id)}</Text>
      <Text style={{ fontFamily: "Serif", fontWeight: 600, fontSize: 10, width: 22, textAlign: "right", color: C.tinta }}>{g.escons}</Text>
    </View>
  );

  return (
    <Seccio num={n} titol="Composició del consistori" entradeta="Grups municipals i regidors el dia de la sessió" trenca={trenca} primera={primera}>
      {total ? (
        <View wrap={false} style={{ flexDirection: "row", alignItems: "flex-end" }}>
          <View style={{ width: COL_MARGE + MITGER + 190, alignItems: "flex-start" }}>
            <View style={{ position: "relative" }}>
              <Hemicicle segments={grups.map((g) => ({ color: g.color, escons: g.escons }))} amplada={240} />
              <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" }}>
                <Text style={{ fontFamily: "Serif", fontWeight: 300, fontSize: 26, lineHeight: 1, color: C.tinta }}>{total}</Text>
                <Text style={[s.etiqueta, { marginTop: 2 }]}>regidors</Text>
              </View>
            </View>
          </View>
          <View style={{ flex: 1, paddingLeft: 14 }}>
            {govern.length ? (
              <>
                <View style={[s.taulaCap, { borderBottomWidth: 0.6 }]}>
                  <Text style={[s.taulaCapText, { flex: 1, color: C.blau }]}>Govern</Text>
                  <Text style={[s.taulaCapText, { width: 22, textAlign: "right" }]}>{escGovern}</Text>
                </View>
                {govern.map(filaGrup)}
              </>
            ) : null}
            {oposicio.length ? (
              <>
                <View style={[s.taulaCap, { borderBottomWidth: 0.6, marginTop: govern.length ? 12 : 0 }]}>
                  <Text style={[s.taulaCapText, { flex: 1 }]}>Oposició</Text>
                  <Text style={[s.taulaCapText, { width: 22, textAlign: "right" }]}>{total - escGovern}</Text>
                </View>
                {oposicio.map(filaGrup)}
              </>
            ) : null}
          </View>
        </View>
      ) : null}
      {frase ? (
        <Fila style={{ marginTop: 14 }}>
          <Text style={s.cos}>{frase}</Text>
        </Fila>
      ) : null}

      {perGrup.length ? (
        <>
          <View>
            <SubTitol text="Regidors per grup" nota="Composició el dia de la sessió" />
            <View style={{ flexDirection: "row", flexWrap: "wrap", marginLeft: COL_MARGE + MITGER }}>
              {perGrup.map(({ g, membres }) => (
                <View key={g.id} style={{ width: "50%", paddingRight: 16, marginBottom: 12 }} wrap={false}>
                  <View style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 0.4, borderBottomColor: C.filet, paddingBottom: 3, marginBottom: 3 }}>
                    <MarcaGrup color={g.color} mida={6} />
                    <Text style={[s.metaFort, { color: C.tinta, flex: 1 }]}>{t(g.nom)}</Text>
                    <Text style={s.meta}>{g.govern ? "Govern" : "Oposició"}</Text>
                  </View>
                  {membres.map((m) => (
                    <View key={m.id} style={{ paddingVertical: 1.5, flexDirection: "row", alignItems: "center" }}>
                      <RetratRegidor id={m.id} r={r} mida={16} style={{ marginRight: 7 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: "Serif", fontSize: 9, color: C.tinta, lineHeight: 1.25 }}>
                          {m.nom}
                          {m.portaveu ? <Text style={{ fontFamily: "Sans", fontSize: 6.2, color: C.blau, letterSpacing: 0.8 }}>{"   PORTAVEU"}</Text> : null}
                        </Text>
                        {m.carrec || !/^regidor/i.test(m.rol) ? <Text style={[s.meta, { fontSize: 6.9, lineHeight: 1.25 }]}>{t(m.carrec || m.rol)}</Text> : null}
                      </View>
                    </View>
                  ))}
                </View>
              ))}
              {sensGrup.length ? (
                <View style={{ width: "50%", paddingRight: 16, marginBottom: 12 }} wrap={false}>
                  <View style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 0.4, borderBottomColor: C.filet, paddingBottom: 3, marginBottom: 3 }}>
                    <MarcaGrup color={COLOR_ALTRES} mida={6} />
                    <Text style={[s.metaFort, { color: C.tinta }]}>Altres intervinents</Text>
                  </View>
                  {sensGrup.map((m) => (
                    <View key={m.id} style={{ paddingVertical: 1.5, flexDirection: "row", alignItems: "center" }}>
                      <RetratRegidor id={m.id} r={r} mida={16} style={{ marginRight: 7 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: "Serif", fontSize: 9, color: C.tinta, lineHeight: 1.25 }}>{m.nom}</Text>
                        <Text style={[s.meta, { fontSize: 6.9, lineHeight: 1.25 }]}>{t(m.carrec || m.rol)}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </View>
        </>
      ) : null}
    </Seccio>
  );
}

// ─── Temps de paraula ────────────────────────────────────────────────────────

export function TempsParaula({ d, r, num: n, trenca, primera }: PropsSeccio) {
  const tp = d.tempsParaula;
  if (!tp || !tp.totalSegons) return null;
  const identificat = tp.perGrup.reduce((a, x) => a + x.segons, 0);
  const totalEscons = d.grups.reduce((a, g) => a + g.escons, 0);
  const segonsDe = new Map(tp.perGrup.map((x) => [x.grupId ?? "__altres", x.segons]));
  const filesGrup = [
    ...d.grups
      .filter((g) => g.escons > 0 || segonsDe.has(g.id))
      .map((g) => ({ id: g.id, nom: t(g.nom), sigles: r.sigles(g.id), color: g.color, segons: segonsDe.get(g.id) ?? 0, escons: g.escons })),
    ...(segonsDe.has("__altres") ? [{ id: "__altres", nom: "Altres intervinents", sigles: "", color: COLOR_ALTRES, segons: segonsDe.get("__altres") ?? 0, escons: 0 }] : []),
    // Grups citats al temps que no són a la llista
    ...tp.perGrup
      .filter((x) => x.grupId && !r.grup(x.grupId))
      .map((x) => ({ id: x.grupId!, nom: "Grup no identificat", sigles: "", color: COLOR_ALTRES, segons: x.segons, escons: 0 })),
  ].sort((a, b) => b.segons - a.segons || b.escons - a.escons);
  const maxG = Math.max(1, ...filesGrup.map((x) => x.segons));
  const parlen = new Set(tp.perRegidor.map((x) => x.regidorId));
  const callats = d.regidors.filter((x) => x.grupId && r.grup(x.grupId) && !parlen.has(x.id));
  const maxR = Math.max(1, ...tp.perRegidor.map((x) => x.segons));

  const W = { nom: 168, temps: 46, pct: 48, barra: 112, esc: 52, dif: 57 };

  return (
    <Seccio num={n} titol="Temps de paraula" entradeta="Mesurat per Clio sobre la transcripció, a partir dels torns atribuïts a cada regidor" trenca={trenca} primera={primera}>
      <Fila>
        <Text style={s.cos}>
          {`De ${minSeg(tp.totalSegons)} de parla registrada, ${minSeg(identificat)} (${pct(identificat / tp.totalSegons)}) s’han pogut atribuir a un intervinent concret.`}
          {tp.noIdentificatSegons ? ` La resta, ${minSeg(tp.noIdentificatSegons)}, correspon a veus no identificades.` : ""}
          {" Els percentatges següents es calculen sobre el temps atribuït."}
        </Text>
      </Fila>

      <View style={{ marginTop: 14 }} wrap={false}>
        <BarraApilada alt={9} parts={[...filesGrup.map((x) => ({ valor: x.segons, color: x.color })), { valor: tp.noIdentificatSegons, color: COLOR_NO_ID }]} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 5 }}>
          {filesGrup
            .filter((x) => x.segons > 0)
            .map((x) => (
              <View key={x.id} style={{ flexDirection: "row", alignItems: "center", marginRight: 12 }}>
                <MarcaGrup color={x.color} mida={5} style={{ marginRight: 3 }} />
                <Text style={[s.meta, { fontSize: 6.8 }]}>{x.sigles || x.nom}</Text>
              </View>
            ))}
          {tp.noIdentificatSegons ? (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <MarcaGrup color={COLOR_NO_ID} mida={5} style={{ marginRight: 3 }} />
              <Text style={[s.meta, { fontSize: 6.8 }]}>No identificat</Text>
            </View>
          ) : null}
        </View>
      </View>

      <SubTitol text="Per grup" nota="Temps i pes relatiu respecte dels escons" />
      <View style={s.taulaCap} wrap={false}>
        <Text style={[s.taulaCapText, { width: W.nom }]}>Grup</Text>
        <Text style={[s.taulaCapText, { width: W.temps, textAlign: "right" }]}>Temps</Text>
        <Text style={[s.taulaCapText, { width: W.pct, textAlign: "right" }]}>% temps</Text>
        <Text style={[s.taulaCapText, { width: W.barra, paddingLeft: 12 }]}> </Text>
        <Text style={[s.taulaCapText, { width: W.esc, textAlign: "right" }]}>% escons</Text>
        <Text style={[s.taulaCapText, { width: W.dif, textAlign: "right" }]}>Diferència</Text>
      </View>
      {filesGrup.map((x) => {
        const pT = identificat ? x.segons / identificat : 0;
        const pE = totalEscons ? x.escons / totalEscons : 0;
        const dif = (pT - pE) * 100;
        return (
          <View key={x.id} style={s.taulaFila} wrap={false}>
            <View style={{ width: W.nom, flexDirection: "row", alignItems: "center", paddingRight: 6 }}>
              <MarcaGrup color={x.color} mida={6} />
              <Text style={[s.dada, { flex: 1 }]}>{x.nom}</Text>
            </View>
            <Text style={[s.dada, { width: W.temps, textAlign: "right" }]}>{minSeg(x.segons)}</Text>
            <Text style={[s.dada, { width: W.pct, textAlign: "right", fontWeight: 600 }]}>{pct(pT, 1)}</Text>
            <View style={{ width: W.barra, paddingLeft: 12 }}>
              <Barra proporcio={x.segons / maxG} color={x.color} alt={3.5} fons={false} />
            </View>
            <Text style={[s.dada, { width: W.esc, textAlign: "right", color: C.gris }]}>{x.escons ? pct(pE, 1) : "—"}</Text>
            <Text style={[s.dada, { width: W.dif, textAlign: "right", color: x.escons ? (dif >= 0 ? C.blau : C.tinta) : C.gris2 }]}>
              {x.escons ? `${dif >= 0 ? "+" : "−"}${Math.abs(dif).toFixed(1).replace(".", ",")} pp` : "—"}
            </Text>
          </View>
        );
      })}
      <Text style={[s.meta, { marginTop: 5, fontSize: 6.8 }]}>
        pp: punts percentuals. Una diferència positiva indica que el grup ha parlat més del que li correspondria pel seu pes al consistori.
      </Text>

      {tp.perRegidor.length ? (
        <>
          <SubTitol text="Per regidor" nota={`${tp.perRegidor.length} intervinents identificats`} />
          <View style={s.taulaCap} wrap={false}>
            <Text style={[s.taulaCapText, { width: 22 }]}>#</Text>
            <Text style={[s.taulaCapText, { width: 170 }]}>Intervinent</Text>
            <Text style={[s.taulaCapText, { width: 60 }]}>Grup</Text>
            <Text style={[s.taulaCapText, { width: 50, textAlign: "right" }]}>Temps</Text>
            <Text style={[s.taulaCapText, { width: 46, textAlign: "right" }]}>%</Text>
            <Text style={[s.taulaCapText, { flex: 1 }]}> </Text>
          </View>
          {tp.perRegidor.map((x, i) => {
            const reg = r.regidor(x.regidorId);
            const g = r.grup(reg?.grupId);
            return (
              <View key={x.regidorId} style={[s.taulaFila, { paddingVertical: 3.6 }]} wrap={false}>
                <Text style={[s.meta, { width: 22 }]}>{i + 1}</Text>
                <View style={{ width: 170, paddingRight: 6, flexDirection: "row", alignItems: "center" }}>
                  <RetratRegidor id={x.regidorId} r={r} mida={15} style={{ marginRight: 7 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: "Serif", fontSize: 9, color: C.tinta, lineHeight: 1.25 }}>{reg?.nom ?? "Regidor/a no identificat/da"}</Text>
                    {reg && (reg.carrec || !/^regidor/i.test(reg.rol)) ? <Text style={[s.meta, { fontSize: 6.6, lineHeight: 1.25 }]}>{t(reg.carrec || reg.rol)}</Text> : null}
                  </View>
                </View>
                <View style={{ width: 60 }}>{g ? <Text style={[s.meta]}>{r.sigles(g.id)}</Text> : <Text style={s.tempsGris}>—</Text>}</View>
                <Text style={[s.dada, { width: 50, textAlign: "right" }]}>{minSeg(x.segons)}</Text>
                <Text style={[s.dada, { width: 46, textAlign: "right", color: C.gris }]}>{identificat ? pct(x.segons / identificat, 1) : ""}</Text>
                <View style={{ flex: 1, paddingLeft: 14, flexDirection: "row", alignItems: "center" }}>
                  <MarcaGrup color={g?.color ?? COLOR_ALTRES} mida={3.5} style={{ marginRight: 2 }} />
                  <View style={{ flex: 1 }}>
                    <Barra proporcio={x.segons / maxR} color={C.tinta2} alt={1.6} fons={false} />
                  </View>
                </View>
              </View>
            );
          })}
          {callats.length ? (
            <Fila
              style={{ marginTop: 10 }}
              marge={
                <View>
                  <Text style={s.etiqueta}>Sense</Text>
                  <Text style={s.etiqueta}>intervencions</Text>
                </View>
              }
            >
              <Text style={s.cosPetit}>
                {callats.map((x) => `${x.nom} (${r.sigles(x.grupId)})`).join(", ")}
                {`. ${callats.length === 1 ? "No consta cap intervenció atribuïda a aquest regidor" : `No consta cap intervenció atribuïda a aquests ${num(callats.length)} regidors`}; pot ser que algun torn no s’hagi pogut identificar.`}
              </Text>
            </Fila>
          ) : null}
        </>
      ) : null}
    </Seccio>
  );
}
