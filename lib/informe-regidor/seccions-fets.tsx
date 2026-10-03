/**
 * Fitxa del regidor/a en PDF — Compromisos i fets, Documents i Annex.
 */

import { Link, Text, View } from "@react-pdf/renderer";
import { ESTAT_COMPROMIS, ESTAT_COMPROMIS_LABEL, TIPUS_COMPROMIS_LABEL, VEREDICTE, type Veredicte } from "../municipi-plens-ia";
import { TIPUS_DOCUMENT_REGIDOR_LABEL } from "../municipi-regidor-perfil";
import { C, s } from "../informe-ple/estils";
import { BarraApilada, Graons } from "../informe-ple/grafics";
import { Estat, Fila, Seccio, SubTitol } from "../informe-ple/peces";
import { dataCurta, dataHora, durada, num, t } from "../informe-ple/util";
import { dataPle, teFets } from "./dades";
import { Buit, IMes, Llistat, MargePle, RefPle, Refs, Xifres, type PropsSeccio } from "./peces";
import { nomPle, pctText } from "./seccions-activitat";

const VEREDICTE_LABEL: Record<Veredicte, string> = { FALS: "Fals", ENGANYOS: "Enganyós", PARCIAL: "Parcialment cert", CERT: "Cert", INVERIFICABLE: "Inverificable" };
/** Tons sobris (sempre amb el text al costat) */
const VEREDICTE_COLOR: Record<Veredicte, string> = { FALS: "#9b2226", ENGANYOS: "#c8693a", PARCIAL: "#d9a441", CERT: C.blau, INVERIFICABLE: C.filet };
const TIPUS_CONTRADICCIO_LABEL: Record<string, string> = {
  DISCURS_VS_VOT: "Diu una cosa i en vota una altra",
  DISCURS_VS_DISCURS: "Canvi de discurs",
  VOT_VS_VOT: "Canvi de vot",
  PROMESA_VS_FET: "Promesa incomplerta",
};
const US_CITA_LABEL: Record<string, string> = { ATAC: "Per atacar", DEFENSA: "Per defensar-nos", CONTRADICCIO: "Contradicció", TITULAR: "Titular" };
const TIPUS_ALERTA_LABEL: Record<string, string> = {
  RUPTURA_ALIANCA: "Ruptura d’aliança",
  PIC_CONFRONTACIO: "Pic de confrontació",
  COMPROMIS_VENCUT: "Compromís vençut",
  CANVI_VOT: "Canvi de vot",
  DESCENS_SINTONIA: "Descens de sintonia",
  TEMA_EMERGENT: "Tema emergent",
  DISSIDENCIA: "Dissidència",
  ALTRE: "Alerta",
};
const PRIORITAT_LABEL: Record<string, string> = { ALT: "Prioritat alta", MITJA: "Prioritat mitjana", BAIX: "Prioritat baixa" };

const MAX_COMPROMISOS = 40;
const MAX_VERIFICACIONS = 30;

function cometes(x: string): string {
  return `«${t(x).replace(/^[«"“]+|[»"”]+$/g, "")}»`;
}

// ─── Compromisos i fets ──────────────────────────────────────────────────────

export function SeccioFets({ c, num: n, primera }: PropsSeccio) {
  const f = c.d.fitxa;
  if (!teFets(f)) {
    return (
      <Seccio num={n} titol="Compromisos i fets" primera={primera} compacte>
        <Buit text="No consta cap compromís, contradicció ni afirmació verificada d’aquest regidor/a." />
      </Seccio>
    );
  }
  const cp = f.compromisos;
  const ver = f.verificacions;
  const nVer = ver.items.length;
  const falsos = ver.perVeredicte.FALS + ver.perVeredicte.ENGANYOS;
  const compromisos = cp.items.slice(0, MAX_COMPROMISOS);
  const verificacions = [...ver.items].sort((a, b) => VEREDICTE.indexOf(a.veredicte) - VEREDICTE.indexOf(b.veredicte)).slice(0, MAX_VERIFICACIONS);
  const contradiccions = [...f.contradiccions].sort((a, b) => (b.gravetat ?? 0) - (a.gravetat ?? 0));

  return (
    <Seccio num={n} titol="Compromisos i fets" entradeta="Compromisos amb el seguiment, contradiccions i verificació de les seves afirmacions" primera={primera}>
      <Xifres
        items={[
          { etiqueta: "Compromisos", valor: num(cp.items.length), detall: `${num(cp.items.filter((x) => x.vencut).length)} vençuts i oberts` },
          { etiqueta: "Grau de compliment", valor: pctText(cp.pctCompliment), detall: "(complerts + ½ parcials) / avaluats" },
          { etiqueta: "Afirmacions verificades", valor: num(nVer), detall: nVer ? `${num(ver.perVeredicte.CERT)} certes` : "Cap encara" },
          { etiqueta: "Falses o enganyoses", valor: num(falsos), detall: nVer ? pctText((falsos / nVer) * 100) : undefined, alerta: falsos > 0 },
        ]}
      />

      {cp.items.length ? (
        <>
          <Llistat
            titol="Compromisos"
            nota={ESTAT_COMPROMIS.filter((e) => cp.perEstat[e])
              .map((e) => `${ESTAT_COMPROMIS_LABEL[e]} ${cp.perEstat[e]}`)
              .join(" · ")}
            items={compromisos}
            render={(x, i) => (
            <Fila key={x.id} style={{ paddingVertical: 6, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet2 }} wrap={false} marge={<MargePle c={c} refm={x} />}>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
                <Estat estat={x.estat} label={ESTAT_COMPROMIS_LABEL[x.estat]} />
                {x.vencut ? <Text style={[s.etiqueta, { color: C.tinta, marginLeft: 10 }]}>Vençut</Text> : null}
                <Text style={[s.meta, { marginLeft: 10 }]}>
                  {[`Núm. ${x.numero}`, x.tipus && x.tipus !== "ALTRE" ? TIPUS_COMPROMIS_LABEL[x.tipus] : null, x.tema ? t(x.tema) : null, x.dataPrevista ? `Previst: ${dataCurta(x.dataPrevista)}` : null]
                    .filter(Boolean)
                    .join("  ·  ")}
                </Text>
              </View>
              <Text style={[s.cos, { marginTop: 3, fontWeight: 600 }]}>{t(x.text)}</Text>
              {x.cita ? (
                <View style={[s.cita, { marginTop: 3 }]}>
                  <Text style={[s.citaText, { fontSize: 8.8 }]}>{cometes(x.cita)}</Text>
                </View>
              ) : null}
            </Fila>
            )}
          />
          <IMes total={cp.items.length} mostrats={compromisos.length} que="compromisos" />
        </>
      ) : null}

      <Llistat
        titol="Contradiccions"
        nota="Dins d’un ple o entre plens · de més a menys greus"
        items={contradiccions}
        render={(x, i) => {
            const cites = [
              { label: "Primer moment", m: x.a },
              { label: "Segon moment", m: x.b },
            ].filter((y): y is { label: string; m: NonNullable<typeof x.b> } => !!y.m);
            return (
              <View key={i} style={{ marginTop: i ? 12 : 0, paddingTop: i ? 10 : 0, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet }} wrap={false}>
                <Fila
                  marge={
                    <View>
                      <Text style={s.etiqueta}>{x.origen === "TRANSVERSAL" ? "Entre plens" : "En un ple"}</Text>
                      {x.gravetat != null ? (
                        <View style={{ flexDirection: "row", alignItems: "flex-end", marginTop: 3 }}>
                          <Graons valor={x.gravetat} />
                          <Text style={[s.meta, { fontSize: 6.4, marginLeft: 3 }]}>gravetat</Text>
                        </View>
                      ) : null}
                    </View>
                  }
                >
                  <Text style={s.etiquetaBlau}>{[x.tipus ? TIPUS_CONTRADICCIO_LABEL[x.tipus] ?? x.tipus : null, x.explotable ? "Explotable" : null].filter(Boolean).join("   ·   ") || "Contradicció"}</Text>
                  <Text style={[s.titolItem, { marginTop: 2 }]}>{t(x.titol)}</Text>
                  {x.nota ? <Text style={[s.cosPetit, { marginTop: 2 }]}>{t(x.nota)}</Text> : null}
                </Fila>
                {cites.length ? (
                  <Fila style={{ marginTop: 6 }}>
                    <View style={{ flexDirection: "row" }}>
                      {cites.map((y, k) => (
                        <View key={k} style={{ flex: 1, paddingRight: k === 0 ? 14 : 0 }}>
                          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 1 }}>
                            <Text style={s.etiqueta}>{y.label}</Text>
                            <RefPle c={c} refm={y.m} />
                          </View>
                          <View style={s.cita}>
                            <Text style={[s.citaText, { fontSize: 8.8 }]}>{y.m.text || y.m.cita ? cometes((y.m.text || y.m.cita)!) : "—"}</Text>
                          </View>
                        </View>
                      ))}
                    </View>
                  </Fila>
                ) : null}
              </View>
            );
        }}
      />

      {nVer ? (
        <>
          <Llistat
            titol="Verificació de fets"
            nota="Afirmacions seves contrastades a l’anàlisi transversal"
            cap={
          <View>
            <BarraApilada alt={9} parts={VEREDICTE.map((v) => ({ valor: ver.perVeredicte[v], color: VEREDICTE_COLOR[v] }))} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 5, marginBottom: 6 }}>
              {VEREDICTE.filter((v) => ver.perVeredicte[v]).map((v) => (
                <View key={v} style={{ flexDirection: "row", alignItems: "center", marginRight: 14 }}>
                  <View style={{ width: 6, height: 6, backgroundColor: VEREDICTE_COLOR[v], marginRight: 4 }} />
                  <Text style={[s.meta, { color: C.tinta2 }]}>{`${VEREDICTE_LABEL[v]} ${ver.perVeredicte[v]}`}</Text>
                </View>
              ))}
            </View>
          </View>
            }
            items={verificacions}
            render={(x, i) => (
            <Fila key={i} style={{ paddingVertical: 6, borderTopWidth: 0.4, borderTopColor: C.filet2 }} wrap={false} marge={<MargePle c={c} refm={x.ref} />}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <View style={{ width: 6, height: 6, backgroundColor: VEREDICTE_COLOR[x.veredicte], marginRight: 5 }} />
                <Text style={[s.etiqueta, { color: x.veredicte === "CERT" ? C.blau : C.tinta }]}>{VEREDICTE_LABEL[x.veredicte]}</Text>
                <Text style={[s.meta, { marginLeft: 10 }]}>{[`confiança ${pctText(x.confianca * 100)}`, x.tema ? t(x.tema) : null].filter(Boolean).join("  ·  ")}</Text>
              </View>
              <Text style={[s.cos, { marginTop: 3, fontWeight: 600 }]}>{cometes(x.afirmacio)}</Text>
              {x.evidencia ? <Text style={[s.cosPetit, { marginTop: 2 }]}>{t(x.evidencia)}</Text> : null}
              {x.dadaCorrecta ? <Text style={[s.meta, { marginTop: 2, color: C.tinta2 }]}>{`Dada correcta: ${t(x.dadaCorrecta)}`}</Text> : null}
            </Fila>
            )}
          />
          <IMes total={nVer} mostrats={verificacions.length} que="afirmacions verificades" />
        </>
      ) : null}

      <Llistat
        titol="Cites clau"
        nota="Seleccionades per l’anàlisi transversal"
        items={f.citesClau}
        render={(x, i) => (
            <Fila key={i} style={{ marginTop: i ? 8 : 0 }} wrap={false} marge={<MargePle c={c} refm={x.ref} />}>
              <View style={[s.cita, { marginTop: 0 }]}>
                <Text style={s.citaText}>{cometes(x.cita)}</Text>
              </View>
              <Text style={[s.meta, { marginLeft: 10.4, marginTop: 1 }]}>{[US_CITA_LABEL[x.us] ?? x.us, x.tema ? t(x.tema) : null, `impacte ${pctText(x.impacte * 100)}`].filter(Boolean).join("  ·  ")}</Text>
            </Fila>
        )}
      />

      <Llistat
        titol="Alertes i oportunitats"
        nota="Segons l’anàlisi transversal"
        items={[...f.alertes.map((x) => ({ alerta: x, oportunitat: null })), ...f.oportunitats.map((x) => ({ alerta: null, oportunitat: x }))]}
        render={({ alerta: x, oportunitat }, i) =>
          x ? (
            <Fila key={`a${i}`} style={{ paddingVertical: 4, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet2 }} wrap={false} marge={<Text style={s.etiqueta}>{TIPUS_ALERTA_LABEL[x.tipus] ?? "Alerta"}</Text>}>
              <Text style={s.cos}>{t(x.text)}</Text>
              <Refs c={c} refs={x.refs} etiqueta="" />
            </Fila>
          ) : oportunitat ? (
            <Fila
              key={`o${i}`}
              style={{ paddingVertical: 4, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet2 }}
              wrap={false}
              marge={<Text style={s.etiquetaBlau}>Oportunitat</Text>}
            >
              <Text style={[s.cos, { fontWeight: 600 }]}>{t(oportunitat.titol)}</Text>
              <Text style={s.cosPetit}>{t(oportunitat.accio)}</Text>
              <Text style={s.meta}>{[PRIORITAT_LABEL[oportunitat.prioritat] ?? null, oportunitat.tema ? t(oportunitat.tema) : null].filter(Boolean).join("  ·  ")}</Text>
              <Refs c={c} refs={oportunitat.refs} etiqueta="" />
            </Fila>
          ) : null
        }
      />

      <Llistat
        titol="Anuncis"
        nota={`${f.anuncis.length}`}
        items={f.anuncis}
        render={(x, i) => (
            <Fila key={i} style={{ paddingVertical: 4, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet2 }} wrap={false} marge={<MargePle c={c} refm={x} />}>
              <Text style={s.cos}>{t(x.text)}</Text>
            </Fila>
        )}
      />
    </Seccio>
  );
}

// ─── Documents ───────────────────────────────────────────────────────────────

function midaText(b: number | null): string {
  if (!b) return "";
  return b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} kB`;
}

function formatDoc(mime: string | null): string {
  if (!mime) return "Fitxer";
  if (mime.includes("pdf")) return "PDF";
  if (mime.includes("word")) return "DOCX";
  if (mime.includes("markdown")) return "Markdown";
  if (mime.startsWith("text/")) return "Text";
  return "Fitxer";
}

export function SeccioDocuments({ c, num: n, primera }: PropsSeccio) {
  const docs = c.d.documents;
  if (!docs.length) return null;
  const W = { tipus: 84, data: 56, origen: 80 };
  return (
    <Seccio num={n} titol="Documents" entradeta="Documents adjunts a la fitxa (només la llista; el text el llegeix l’anàlisi de personalitat)" primera={primera}>
      <View style={s.taulaCap} wrap={false} minPresenceAhead={40}>
        <Text style={[s.taulaCapText, { width: W.tipus }]}>Tipus</Text>
        <Text style={[s.taulaCapText, { flex: 1 }]}>Document</Text>
        <Text style={[s.taulaCapText, { width: W.data }]}>Data</Text>
        <Text style={[s.taulaCapText, { width: W.origen, textAlign: "right" }]}>Origen</Text>
      </View>
      {docs.map((x, i) => (
        <View key={i} style={[s.taulaFila, { alignItems: "flex-start", paddingVertical: 4.5 }]} wrap={false}>
          <Text style={[s.etiqueta, { width: W.tipus, marginTop: 1.5 }]}>{TIPUS_DOCUMENT_REGIDOR_LABEL[x.tipus] ?? x.tipus}</Text>
          <View style={{ flex: 1, paddingRight: 8 }}>
            {x.url ? (
              <Link src={x.url} style={[s.dada, s.enllac]}>
                {t(x.nom)}
              </Link>
            ) : (
              <Text style={s.dada}>{t(x.nom)}</Text>
            )}
            {x.url && !x.fitxer ? <Text style={[s.meta, { fontSize: 6.4, lineHeight: 1.25 }]}>{x.url.length > 90 ? `${x.url.slice(0, 89)}…` : x.url}</Text> : null}
            {x.notes ? <Text style={[s.cosPetit, { fontSize: 8, marginTop: 1 }]}>{t(x.notes)}</Text> : null}
          </View>
          <Text style={[s.meta, { width: W.data, color: C.tinta2 }]}>{x.data ? dataCurta(x.data) : "—"}</Text>
          <Text style={[s.meta, { width: W.origen, textAlign: "right" }]}>{x.fitxer ? [formatDoc(x.mimeType), midaText(x.mida)].filter(Boolean).join(" · ") : "Enllaç"}</Text>
        </View>
      ))}
    </Seccio>
  );
}

// ─── Annex: plens analitzats i nota metodològica ─────────────────────────────

export function SeccioAnnex({ c, num: n, primera }: PropsSeccio) {
  const f = c.d.fitxa;
  const perPle = new Map(f.serie.map((x) => [x.pleId, x]));
  const ambIA = c.d.personalitat?.perfil;
  const W = { n: 22, data: 60, temps: 56, ia: 64 };
  return (
    <Seccio num={n} titol="Annex" entradeta="Plens analitzats i nota metodològica" primera={primera}>
      {c.d.plens.length ? (
        <>
          <Llistat
            titol="Plens analitzats"
            nota={`${c.d.plens.length} plens transcrits · ${f.qualitat.plensAmbAnalisi} amb l’anàlisi IA acceptada`}
            cap={
          <View style={s.taulaCap}>
            <Text style={[s.taulaCapText, { width: W.n }]}>#</Text>
            <Text style={[s.taulaCapText, { width: W.data }]}>Data</Text>
            <Text style={[s.taulaCapText, { flex: 1 }]}>Sessió</Text>
            <Text style={[s.taulaCapText, { width: W.temps, textAlign: "right" }]}>Parla</Text>
            <Text style={[s.taulaCapText, { width: W.ia, textAlign: "right" }]}>Anàlisi IA</Text>
          </View>
            }
            items={c.d.plens}
            render={(p, i) => {
            const x = perPle.get(p.id);
            return (
              <View key={p.id} style={[s.taulaFila, { paddingVertical: 3.4 }]} wrap={false}>
                <Text style={[s.meta, { width: W.n }]}>{i + 1}</Text>
                <Text style={[s.meta, { width: W.data, color: C.tinta2 }]}>{dataPle(p)}</Text>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Link src={p.videoUrl} style={[s.dada, s.enllac]}>
                    {nomPle(p)}
                  </Link>
                  {p.titol && p.titolPeriode && p.titol.trim().toLowerCase() !== p.titolPeriode.trim().toLowerCase() ? (
                    <Text style={[s.meta, { fontSize: 6.6, lineHeight: 1.2 }]}>{t(p.titol)}</Text>
                  ) : null}
                </View>
                <Text style={[s.dada, { width: W.temps, textAlign: "right", color: x?.segons ? C.tinta : C.gris2 }]}>{x?.segons ? durada(x.segons) : x?.enMandat === false ? "fora" : "—"}</Text>
                <Text style={[s.meta, { width: W.ia, textAlign: "right" }]}>{x?.teAnalisi ? "Sí" : "No"}</Text>
              </View>
            );
            }}
          />
          <Text style={[s.meta, { marginTop: 4, fontSize: 6.6 }]}>«Parla»: temps de paraula seu en aquell ple; «fora»: ple fora del seu mandat. El títol enllaça amb el vídeo.</Text>
        </>
      ) : (
        <>
          <SubTitol text="Plens analitzats" />
          <Buit text="Encara no hi ha cap ple transcrit." />
        </>
      )}

      <View wrap={false}>
        <SubTitol text="Nota metodològica" />
        <Fila marge={<Text style={s.etiqueta}>Dades de Clio</Text>}>
          <Text style={s.cosPetit}>
            El temps de paraula, l’assistència, els rànquings, els temes i les paraules clau els calcula Clio a partir dels torns de la transcripció atribuïts a cada regidor. Un torn mal atribuït o no
            identificat pot alterar lleugerament les xifres.
          </Text>
        </Fila>
        <Fila style={{ marginTop: 8 }} marge={<Text style={s.etiqueta}>Anàlisi IA</Text>}>
          <Text style={s.cosPetit}>
            {`Els vots, les preguntes, les interaccions, el to, les posicions i els compromisos surten de les anàlisis IA de cada ple revisades i acceptades per l’equip; la verificació de fets, les contradiccions entre plens i les cites clau, de l’anàlisi transversal${f.qualitat.transversal.disponible ? (f.qualitat.transversal.dataTall ? ` vigent (dades fins al ${dataCurta(f.qualitat.transversal.dataTall)})` : " vigent") : ", que encara no hi és"}.`}
            {ambIA ? " El perfil de personalitat és una estimació d’un model d’IA sobre la conducta pública, no cap diagnòstic." : ""}
          </Text>
        </Fila>
        <Fila style={{ marginTop: 8 }} marge={<Text style={s.etiqueta}>Evidències</Text>}>
          <Text style={s.cosPetit}>Cada referència indica la data del ple i el moment del vídeo (h:mm:ss) i enllaça amb l’enregistrament. Cal contrastar-hi qualsevol cita abans de fer-la servir en públic.</Text>
        </Fila>
        <Fila style={{ marginTop: 8 }} marge={<Text style={s.etiqueta}>Generació</Text>}>
          <Text style={s.cosPetit}>{`Document generat ${c.d.generat.per ? `per ${t(c.d.generat.per)} ` : ""}el ${dataHora(c.d.generat.at)} amb les dades calculades el ${dataHora(f.generatAt)}. Ús intern i confidencial.`}</Text>
          {c.d.urlFitxa ? (
            <Link src={c.d.urlFitxa} style={[s.cosPetit, s.enllac, { marginTop: 2 }]}>
              {c.d.urlFitxa}
            </Link>
          ) : null}
        </Fila>
      </View>
    </Seccio>
  );
}
