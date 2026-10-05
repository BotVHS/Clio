/**
 * PDF de les conclusions d'un ple — document (@react-pdf/renderer).
 *
 * Reutilitza el sistema visual v2 (lib/informe-comu) dels informes de
 * preparació: capçalera corrent, seccions amb icona, requadres i taules. Una
 * sola part contínua amb les seccions de SECCIONS_CONCLUSIONS; les buides no surten.
 */

import type { ReactElement, ReactNode } from "react";
import { Document, Link, Page, Text, View } from "@react-pdf/renderer";
import { C, v2, TONS, type NomTo } from "../informe-comu/estils";
import {
  CapcaleraPeuV2,
  CapSeccio,
  Casella,
  GraellaKpi,
  Kpi,
  Marcador,
  Paragraf,
  Rail,
  Requadre,
  Sub,
  Taula,
  Targeta,
  TextLiteral,
  Vinyetes,
  Xip,
  Xips,
  type Paginacio,
} from "../informe-comu/peces";
import type { NomIcona } from "../informe-comu/icones";
import { registraFonts } from "../informe-ple/fonts";
import { dataLlarga, retalla, t } from "../informe-ple/util";
import {
  ACCIO_RECOMANADA_LABEL,
  CANAL_COMUNICACIO_LABEL,
  COLOR_PRIORITAT,
  COLOR_SEMAFOR,
  PREVISIO_VOT_LABEL,
  PRIORITAT_LABEL,
  RECOMANACIO_VOT_LABEL,
  SEMAFOR_LABEL,
  TIPUS_PLE_LABEL,
} from "../municipi-preparacio";
import {
  ACTITUD_GRUP_LABEL,
  ALINEACIO_VOT_LABEL,
  BALANC_LABEL,
  COLOR_ACTITUD_GRUP,
  COLOR_ALINEACIO_VOT,
  COLOR_BALANC,
  COLOR_ENCERT_PREVISIO,
  COLOR_ESTAT_ALIANCA,
  COLOR_ESTAT_FORMULACIO,
  COLOR_ESTAT_RISC,
  COLOR_GESTIO_REPLICA,
  COLOR_RESULTAT_ESMENA,
  COLOR_RESULTAT_PUNT,
  COLOR_VALORACIO_RESPOSTA,
  COLOR_VOT_REAL,
  DIMENSIONS_ACTUACIO,
  DIMENSIO_ACTUACIO_LABEL,
  ENCERT_PREVISIO_LABEL,
  ESTAT_ALIANCA_LABEL,
  ESTAT_FORMULACIO_LABEL,
  ESTAT_RISC_LABEL,
  GESTIO_REPLICA_LABEL,
  RESULTAT_ESMENA_LABEL,
  RESULTAT_PUNT_LABEL,
  SECCIONS_CONCLUSIONS,
  TIPUS_LLICO_LABEL,
  TIPUS_PECA_LABEL,
  TO_INTERVENCIO_LABEL,
  VALORACIO_RESPOSTA_LABEL,
  VOT_REAL_LABEL,
  calcularPrecisio,
  colorNota,
  fmtMinut,
  ordenarSeguiment,
  type ClauSeccioConclusions,
  type CitaPle,
  type VotGrupReal,
} from "../municipi-conclusions";
import { nomQui, urlMinut, type ConclusionsPdfDades } from "./dades";

registraFonts();

type D = ConclusionsPdfDades;

function Minut({ d, s }: { d: D; s: number | undefined }) {
  if (s == null) return null;
  const url = urlMinut(d, s);
  const txt = `min ${fmtMinut(s)}`;
  return url ? (
    <Link src={url} style={[v2.meta, v2.enllac]}>
      {txt}
    </Link>
  ) : (
    <Text style={v2.meta}>{txt}</Text>
  );
}

function Cites({ d, cites }: { d: D; cites: CitaPle[] }) {
  if (!cites.length) return null;
  return (
    <View>
      {cites.map((c, i) => (
        <View key={i} style={{ marginTop: 5 }} wrap={false}>
          <TextLiteral text={`«${t(c.text)}»`} />
          <View style={{ flexDirection: "row", marginTop: 2, paddingLeft: 9 }}>
            <Text style={v2.meta}>{[nomQui(d, c.qui), c.puntNumero ? `punt ${c.puntNumero}` : ""].filter(Boolean).join(" · ")} </Text>
            <Minut d={d} s={c.inici} />
          </View>
          {c.context ? <Text style={[v2.meta, { paddingLeft: 9 }]}>{t(c.context)}</Text> : null}
        </View>
      ))}
    </View>
  );
}

function TaulaVots({ d, vots }: { d: D; vots: VotGrupReal[] }) {
  if (!vots.length) return null;
  return (
    <Taula
      columnes={[
        { titol: "Grup", w: 2 },
        { titol: "Vot real", w: 1.4 },
        { titol: "Previst", w: 1.4 },
        { titol: "Previsió", w: 1.4 },
      ]}
      files={vots.map((v) => [
        nomQui(d, { grupId: v.grupId, nom: v.nom }) + (v.vots != null ? ` (${v.vots})` : ""),
        <Xip key="r" to={COLOR_VOT_REAL[v.vot]} text={VOT_REAL_LABEL[v.vot]} mida="xs" />,
        v.previst ? PREVISIO_VOT_LABEL[v.previst] : "—",
        <Xip key="e" to={COLOR_ENCERT_PREVISIO[v.encert]} text={ENCERT_PREVISIO_LABEL[v.encert]} mida="xs" />,
      ])}
    />
  );
}

// ─── Seccions ─────────────────────────────────────────────────────────────────

function ResumExecutiu({ d }: { d: D }) {
  const r = d.conclusions.resumExecutiu;
  if (!r) return null;
  const vg = r.valoracioGlobal;
  return (
    <View>
      <Text style={[v2.h2, { fontSize: 15 }]}>{t(r.titular)}</Text>
      {vg ? (
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
          {vg.nota != null ? <Xip to={colorNota(vg.nota)} text={`Nota ${vg.nota.toLocaleString("ca-ES")}/10`} mida="md" ple /> : null}
          <Xip to={COLOR_SEMAFOR[vg.semafor]} text={SEMAFOR_LABEL[vg.semafor]} mida="md" style={{ marginLeft: 6 }} />
        </View>
      ) : null}
      <Paragraf text={t(vg?.explicacio)} />
      {r.claus.length ? (
        <>
          <Sub text="Claus del ple" />
          <Vinyetes items={r.claus.map(t)} />
        </>
      ) : null}
      {r.balanc.length ? (
        <>
          <Sub text="Balanç" />
          {r.balanc.map((b, i) => (
            <View key={i} style={{ flexDirection: "row", marginTop: 4 }} wrap={false}>
              <Xip to={COLOR_BALANC[b.tipus]} text={BALANC_LABEL[b.tipus]} mida="xs" style={{ marginRight: 6, width: 52 }} />
              <View style={{ flex: 1 }}>
                <Text style={v2.cos}>
                  {t(b.titol)}
                  {b.puntNumero ? ` (punt ${b.puntNumero})` : ""}
                </Text>
                {b.descripcio ? <Text style={v2.meta}>{t(b.descripcio)}</Text> : null}
              </View>
            </View>
          ))}
        </>
      ) : null}
      <Paragraf etiqueta="Resultats" text={t(r.resultatsResum)} />
      {r.fraseXarxes ? (
        <Requadre to="sky" icona="megaphone" titol="Frase per a xarxes" presencia={60}>
          <Text style={v2.cos}>{t(r.fraseXarxes)}</Text>
        </Requadre>
      ) : null}
    </View>
  );
}

function DadesPle({ d }: { d: D }) {
  const x = d.conclusions.dadesPle;
  if (!x) return null;
  const absents = x.assistencia.filter((a) => !a.present || a.parcial);
  const kpis: ReactElement[] = [];
  if (x.data) kpis.push(<Kpi key="d" valor={dataLlarga(x.data)} etiqueta="Data" />);
  if (x.horaInici || x.horaFi) kpis.push(<Kpi key="h" valor={[x.horaInici, x.horaFi].filter(Boolean).join("–")} etiqueta="Horari" />);
  if (x.duradaMinuts != null) kpis.push(<Kpi key="m" valor={`${x.duradaMinuts} min`} etiqueta="Durada" />);
  if (x.tipusPle) kpis.push(<Kpi key="t" valor={TIPUS_PLE_LABEL[x.tipusPle]} etiqueta="Tipus" />);
  return (
    <View>
      {kpis.length ? <GraellaKpi perFila={4}>{kpis}</GraellaKpi> : null}
      {x.presidencia ? <Paragraf etiqueta="Presidència" text={nomQui(d, x.presidencia)} /> : null}
      {absents.length ? (
        <>
          <Sub text="Absències i sortides" />
          <Vinyetes items={absents.map((a) => t([nomQui(d, { regidorId: a.regidorId, grupId: a.grupId, nom: a.nom }), a.present ? a.parcial : "absent", a.motiu].filter(Boolean).join(" — ")))} />
        </>
      ) : null}
      {x.incidencies.length ? (
        <>
          <Sub text="Incidències" />
          {x.incidencies.map((inc, i) => (
            <View key={i} style={{ flexDirection: "row", marginTop: 3 }} wrap={false}>
              <Text style={[v2.cos, { flex: 1 }]}>• {t(inc.descripcio)} </Text>
              <Minut d={d} s={inc.inici} />
            </View>
          ))}
        </>
      ) : null}
      {x.canvisOrdreDia.length ? (
        <>
          <Sub text="Canvis a l'ordre del dia" />
          <Vinyetes items={x.canvisOrdreDia.map(t)} />
        </>
      ) : null}
      <Paragraf etiqueta="Ambient" text={t(x.ambient)} />
    </View>
  );
}

function Punts({ d, p }: { d: D; p: Paginacio }) {
  return (
    <View>
      {d.conclusions.punts.map((x, i) => {
        const nv = x.nostreVot;
        return (
          <Rail key={i} color={TONS[COLOR_RESULTAT_PUNT[x.resultat]].solid} style={{ marginTop: i ? 16 : 0 }}>
            <View wrap={false}>
              <Marcador clau={`punt-${i}`} p={p} />
              <Text style={v2.h3}>
                {x.numero ? `${x.numero}. ` : ""}
                {t(x.titol)}
              </Text>
              <Xips style={{ marginTop: 4 }}>
                <Xip to={COLOR_RESULTAT_PUNT[x.resultat]} text={RESULTAT_PUNT_LABEL[x.resultat]} ple />
                {x.recompte ? (
                  <Xip to="slate" text={`${x.recompte.aFavor ?? "?"} sí · ${x.recompte.enContra ?? "?"} no · ${x.recompte.abstencions ?? "?"} abst.`} />
                ) : null}
                {x.encertResultat !== "SENSE_PREVISIO" ? <Xip to={COLOR_ENCERT_PREVISIO[x.encertResultat]} text={`Resultat: ${ENCERT_PREVISIO_LABEL[x.encertResultat]}`} /> : null}
                {nv ? <Xip to={COLOR_ALINEACIO_VOT[nv.alineacio]} text={ALINEACIO_VOT_LABEL[nv.alineacio]} /> : null}
              </Xips>
            </View>
            {nv ? (
              <Paragraf
                etiqueta="El nostre vot"
                text={t(
                  `${VOT_REAL_LABEL[nv.real]}${nv.recomanat ? ` (recomanat: ${RECOMANACIO_VOT_LABEL[nv.recomanat]})` : ""}${nv.explicacio ? `. ${nv.explicacio}` : ""}${nv.valoracio ? ` ${nv.valoracio}` : ""}`
                )}
              />
            ) : null}
            {x.votsGrups.length ? (
              <>
                <Sub text="Vots per grup" />
                <TaulaVots d={d} vots={x.votsGrups} />
              </>
            ) : null}
            {x.esmenes.length ? (
              <>
                <Sub text="Esmenes" />
                {x.esmenes.map((e, k) => (
                  <View key={k} style={{ flexDirection: "row", marginTop: 3 }} wrap={false}>
                    <Xip to={COLOR_RESULTAT_ESMENA[e.resultat]} text={RESULTAT_ESMENA_LABEL[e.resultat]} mida="xs" style={{ marginRight: 6 }} />
                    <Text style={[v2.cos, { flex: 1 }]}>
                      {e.propia ? "[Nostra] " : e.presentadaPer ? `[${nomQui(d, e.presentadaPer)}] ` : ""}
                      {t(e.text)}
                    </Text>
                  </View>
                ))}
              </>
            ) : null}
            <Paragraf etiqueta="Debat clau" text={t(x.debatClau)} />
            {x.intervencionsNostres.length ? (
              <>
                <Sub text="Què hem dit" />
                <Vinyetes items={x.intervencionsNostres.map(t)} />
              </>
            ) : null}
            <Cites d={d} cites={x.cites} />
            <Paragraf etiqueta="Valoració" text={t(x.valoracio)} />
            {x.oportunitats.length ? (
              <>
                <Sub text="Oportunitats" to={TONS.emerald} />
                <Vinyetes items={x.oportunitats.map(t)} color={TONS.emerald.solid} />
              </>
            ) : null}
          </Rail>
        );
      })}
    </View>
  );
}

function Precisio({ d }: { d: D }) {
  const pr = d.conclusions.precisioPrevisions;
  const calc = calcularPrecisio(d.conclusions);
  const pct = pr?.percentatgeEncert ?? calc.percentatge;
  if (!pr && pct == null) return null;
  const kpis: ReactElement[] = [];
  if (pct != null) kpis.push(<Kpi key="g" valor={`${Math.round(pct)} %`} etiqueta="Encert de vots previstos" nota={pr?.total ?? calc.total ? `${pr?.encerts ?? calc.encerts} de ${pr?.total ?? calc.total}` : null} to="marca" />);
  if (pr?.percentatgeResultats != null) kpis.push(<Kpi key="r" valor={`${Math.round(pr.percentatgeResultats)} %`} etiqueta="Encert de resultats" />);
  if (pr?.percentatgeNostreVot != null) kpis.push(<Kpi key="n" valor={`${Math.round(pr.percentatgeNostreVot)} %`} etiqueta="Vot recomanat seguit" />);
  const perGrup = pr?.perGrup.length ? pr.perGrup : calc.perGrup.map((g) => ({ grupId: g.grupId ?? undefined, nom: g.nom ?? undefined, encerts: g.encerts, total: g.total, percentatge: g.percentatge ?? undefined, comentari: undefined }));
  return (
    <View>
      {kpis.length ? <GraellaKpi perFila={3}>{kpis}</GraellaKpi> : null}
      <Paragraf text={t(pr?.valoracio)} />
      {perGrup.length ? (
        <>
          <Sub text="Per grup" />
          <Taula
            columnes={[
              { titol: "Grup", w: 2 },
              { titol: "Encerts", w: 1, alinea: "right" },
              { titol: "%", w: 0.8, alinea: "right" },
              { titol: "Comentari", w: 4 },
            ]}
            files={perGrup.map((g) => [
              nomQui(d, { grupId: g.grupId, nom: g.nom }),
              g.total != null ? `${g.encerts ?? 0}/${g.total}` : "—",
              g.percentatge != null ? `${Math.round(g.percentatge)}` : "—",
              t(g.comentari) || "",
            ])}
          />
        </>
      ) : null}
      {pr?.sorpreses.length ? (
        <>
          <Sub text="Sorpreses" to={TONS.amber} />
          {pr.sorpreses.map((s, i) => (
            <Targeta key={i}>
              <Text style={v2.cos}>
                {s.puntNumero ? `Punt ${s.puntNumero} · ` : ""}
                {nomQui(d, s.qui) ? `${nomQui(d, s.qui)}: ` : ""}
                {t(s.descripcio)}
              </Text>
              <Text style={v2.meta}>
                {[s.previst ? `Previst: ${PREVISIO_VOT_LABEL[s.previst]}` : "", s.real ? `Real: ${VOT_REAL_LABEL[s.real]}` : ""].filter(Boolean).join(" · ")}
              </Text>
              {s.perque ? <Text style={[v2.cos, { marginTop: 3 }]}>{t(s.perque)}</Text> : null}
            </Targeta>
          ))}
        </>
      ) : null}
      {pr?.llicons.length ? (
        <>
          <Sub text="Per afinar les previsions" />
          <Vinyetes items={pr.llicons.map(t)} />
        </>
      ) : null}
    </View>
  );
}

function Actuacio({ d }: { d: D }) {
  return (
    <View>
      {d.conclusions.actuacioRegidors.map((a, i) => {
        const nom = nomQui(d, { regidorId: a.regidorId, nom: a.nom }) || "Regidor/a";
        const notes = a.notes;
        return (
          <View key={i} style={{ marginTop: i ? 18 : 0 }}>
            <View wrap={false}>
              <Text style={v2.h3}>{t(nom)}</Text>
              <Xips style={{ marginTop: 4 }}>
                {notes?.global != null ? <Xip to={colorNota(notes.global)} text={`Nota ${notes.global.toLocaleString("ca-ES")}/10`} ple /> : null}
                {a.nombreIntervencions != null ? <Xip to="slate" text={`${a.nombreIntervencions} intervencions`} /> : null}
                {a.tempsParlatSegons != null ? <Xip to="slate" text={`${fmtMinut(a.tempsParlatSegons)} de paraula`} /> : null}
                {a.to ? <Xip to="violet" text={TO_INTERVENCIO_LABEL[a.to]} /> : null}
                {!a.present ? <Xip to="rose" text="Absent" /> : null}
              </Xips>
            </View>
            <Paragraf text={t(a.resum)} />
            {notes && DIMENSIONS_ACTUACIO.some((k) => notes[k] != null) ? (
              <>
                <Sub text="Notes per dimensions" />
                <Taula
                  columnes={[
                    { titol: "Dimensió", w: 3 },
                    { titol: "Nota", w: 1, alinea: "right" },
                  ]}
                  files={DIMENSIONS_ACTUACIO.filter((k) => notes[k] != null).map((k) => [DIMENSIO_ACTUACIO_LABEL[k], `${notes[k]!.toLocaleString("ca-ES")}`])}
                />
                <Paragraf text={t(a.notesComentari)} />
              </>
            ) : null}
            {a.puntsForts.length || a.puntsMillorar.length ? (
              <View style={{ flexDirection: "row", marginTop: 4 }}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Sub text="Punts forts" to={TONS.emerald} />
                  <Vinyetes items={a.puntsForts.map(t)} color={TONS.emerald.solid} />
                </View>
                <View style={{ flex: 1 }}>
                  <Sub text="A millorar" to={TONS.amber} />
                  <Vinyetes items={a.puntsMillorar.map(t)} color={TONS.amber.solid} />
                </View>
              </View>
            ) : null}
            {a.missatgesClau.length ? (
              <>
                <Sub text="Missatges clau" />
                {a.missatgesClau.map((m, k) => (
                  <View key={k} style={{ flexDirection: "row", marginTop: 3 }} wrap={false}>
                    <Casella feta={m.haPassat} />
                    <Text style={[v2.cos, { flex: 1, marginLeft: 5 }]}>{t(m.missatge)} </Text>
                    <Minut d={d} s={m.inici} />
                  </View>
                ))}
              </>
            ) : null}
            {a.argumentsNoUsats.length ? (
              <>
                <Sub text="Arguments preparats no usats" to={TONS.amber} />
                <Vinyetes items={a.argumentsNoUsats.map((x) => t(`${x.argument}${x.puntNumero ? ` (punt ${x.puntNumero})` : ""}${x.perQueImportava ? ` — ${x.perQueImportava}` : ""}`))} />
              </>
            ) : null}
            {a.repliques.length ? (
              <>
                <Sub text="Rèpliques rebudes" />
                {a.repliques.map((r, k) => (
                  <Targeta key={k}>
                    <Xips>
                      <Xip to={COLOR_GESTIO_REPLICA[r.gestio]} text={GESTIO_REPLICA_LABEL[r.gestio]} mida="xs" />
                      {r.de ? <Xip to="slate" text={nomQui(d, r.de)} mida="xs" /> : null}
                    </Xips>
                    <Text style={[v2.cos, { marginTop: 3 }]}>{t(r.atac)}</Text>
                    {r.resposta ? <Text style={v2.meta}>Resposta: {t(r.resposta)}</Text> : null}
                    {r.millorResposta ? <Text style={[v2.meta, { color: TONS.emerald.text }]}>Millor resposta: {t(r.millorResposta)}</Text> : null}
                  </Targeta>
                ))}
              </>
            ) : null}
            {a.errors.length ? (
              <>
                <Sub text="Errors i relliscades" to={TONS.rose} />
                <Vinyetes items={a.errors.map((e) => t(`${e.descripcio}${e.comCorregir ? ` → ${e.comCorregir}` : ""}`))} color={TONS.rose.solid} />
              </>
            ) : null}
            <Cites d={d} cites={a.cites} />
            {a.recomanacions.length ? (
              <Requadre to="emerald" icona="lightbulb" titol="Recomanacions">
                {a.recomanacions.map((r, k) => (
                  <Text key={k} style={[v2.cos, { marginTop: k ? 3 : 0 }]}>
                    • [{PRIORITAT_LABEL[r.prioritat]}] {t(r.text)}
                    {r.dimensio ? ` (${DIMENSIO_ACTUACIO_LABEL[r.dimensio]})` : ""}
                  </Text>
                ))}
              </Requadre>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function PreguntesPrecs({ d }: { d: D }) {
  return (
    <View>
      {d.conclusions.preguntesPrecs.map((q, i) => (
        <Targeta key={i}>
          <Xips>
            <Xip to="slate" text={q.tipus === "PREC" ? "Prec" : "Pregunta"} mida="xs" />
            <Xip to={COLOR_ESTAT_FORMULACIO[q.formulacio]} text={ESTAT_FORMULACIO_LABEL[q.formulacio]} mida="xs" />
            <Xip to={COLOR_VALORACIO_RESPOSTA[q.valoracio]} text={VALORACIO_RESPOSTA_LABEL[q.valoracio]} mida="xs" />
            {!q.preparada ? <Xip to="sky" text="No preparada" mida="xs" /> : null}
          </Xips>
          <Text style={[v2.cos, { marginTop: 4 }]}>{t(q.text)}</Text>
          {q.resposta ? (
            <Text style={[v2.meta, { marginTop: 2 }]}>
              Resposta{q.respostaPer ? ` (${nomQui(d, q.respostaPer)})` : ""}: {t(q.resposta)}
            </Text>
          ) : null}
          {q.respostaLiteral ? <TextLiteral text={`«${t(q.respostaLiteral)}»`} mida={8.6} /> : null}
          {q.compromisObtingut ? <Text style={[v2.meta, { color: TONS.emerald.text }]}>Compromís: {t(q.compromisObtingut)}</Text> : null}
          {q.seguiment?.necessari ? (
            <Text style={[v2.meta, { color: TONS.amber.text }]}>
              Seguiment{q.seguiment.accio ? ` (${ACCIO_RECOMANADA_LABEL[q.seguiment.accio]})` : ""}: {t(q.seguiment.text) || "cal fer-ne seguiment"}
              {q.seguiment.termini ? ` · ${q.seguiment.termini}` : ""}
            </Text>
          ) : null}
        </Targeta>
      ))}
    </View>
  );
}

function Mocions({ d }: { d: D }) {
  return (
    <View>
      {d.conclusions.mocions.map((m, i) => (
        <Rail key={i} color={TONS[COLOR_RESULTAT_PUNT[m.resultat]].solid} style={{ marginTop: i ? 14 : 0 }}>
          <Text style={v2.h3}>{t(m.titol)}</Text>
          <Xips style={{ marginTop: 4 }}>
            <Xip to={COLOR_RESULTAT_PUNT[m.resultat]} text={RESULTAT_PUNT_LABEL[m.resultat]} ple />
            {m.propia ? <Xip to="marca" text="Pròpia" /> : m.presentadaPer ? <Xip to="slate" text={nomQui(d, m.presentadaPer)} /> : null}
            {m.nostreVot ? <Xip to={COLOR_VOT_REAL[m.nostreVot.real]} text={`Nostre vot: ${VOT_REAL_LABEL[m.nostreVot.real]}`} /> : null}
            {m.balanc ? <Xip to={COLOR_BALANC[m.balanc]} text={BALANC_LABEL[m.balanc]} /> : null}
          </Xips>
          <TaulaVots d={d} vots={m.votsGrups} />
          {m.aliancesReals.length ? (
            <Paragraf etiqueta="Majories reals" text={m.aliancesReals.map((a) => `${a.grups.map((g) => nomQui(d, g)).join(" + ")}${a.descripcio ? `: ${t(a.descripcio)}` : ""}`).join(" · ")} />
          ) : null}
          <Paragraf etiqueta="Trampa" text={t(m.trampaEvitada)} />
          <Paragraf etiqueta="Valoració" text={t(m.valoracio)} />
          <Paragraf etiqueta="Impacte" text={t(m.impacte)} />
        </Rail>
      ))}
    </View>
  );
}

function AltresGrups({ d }: { d: D }) {
  return (
    <View>
      {d.conclusions.altresGrups.map((g, i) => (
        <Targeta key={i}>
          <Xips>
            <Xip to="slate" text={nomQui(d, { grupId: g.grupId, nom: g.nom }) || "Grup"} mida="sm" />
            <Xip to={COLOR_ACTITUD_GRUP[g.actitudAmbNosaltres]} text={`Amb nosaltres: ${ACTITUD_GRUP_LABEL[g.actitudAmbNosaltres]}`} mida="sm" />
          </Xips>
          <Paragraf text={t(g.comportament)} />
          {g.canvisPosicio.length ? (
            <Vinyetes items={g.canvisPosicio.map((c) => t(`${c.puntNumero ? `Punt ${c.puntNumero}: ` : ""}${c.abans ? `${c.abans} → ` : ""}${c.ara}`))} />
          ) : null}
          {g.regidorsDestacats.length ? <Vinyetes items={g.regidorsDestacats.map((r) => t(`${nomQui(d, r)}: ${r.paper}`))} /> : null}
          <Cites d={d} cites={g.cites} />
        </Targeta>
      ))}
      {d.conclusions.aliances.length ? (
        <>
          <Sub text="Aliances" />
          {d.conclusions.aliances.map((a, i) => (
            <View key={i} style={{ flexDirection: "row", marginTop: 4 }} wrap={false}>
              <Xip to={COLOR_ESTAT_ALIANCA[a.estat]} text={ESTAT_ALIANCA_LABEL[a.estat]} mida="xs" style={{ marginRight: 6, width: 70 }} />
              <Text style={[v2.cos, { flex: 1 }]}>
                {a.grups.map((g) => nomQui(d, g)).join(" + ")}
                {a.punts.length ? ` (punts ${a.punts.join(", ")})` : ""}
                {a.descripcio ? `. ${t(a.descripcio)}` : ""}
                {a.implicacions ? ` ${t(a.implicacions)}` : ""}
              </Text>
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

function Contradiccions({ d }: { d: D }) {
  const c = d.conclusions;
  return (
    <View>
      {c.contradiccionsGovern.map((x, i) => (
        <Targeta key={i}>
          <Text style={v2.h3}>{t(x.titol)}</Text>
          <View style={{ flexDirection: "row", marginTop: 3 }}>
            <Text style={[v2.cos, { flex: 1 }]}>Diu: {t(x.dit.text)} </Text>
            <Minut d={d} s={x.dit.inici} />
          </View>
          {x.fet ? <Text style={v2.cos}>Fet: {t(x.fet.text)}</Text> : null}
          {x.argument ? <Text style={[v2.meta, { color: TONS.emerald.text, marginTop: 2 }]}>Argument: {t(x.argument)}</Text> : null}
        </Targeta>
      ))}
      {c.atacsRebuts.length ? (
        <>
          <Sub text="Atacs rebuts" to={TONS.rose} />
          {c.atacsRebuts.map((a, i) => (
            <Targeta key={i}>
              <Xips>
                <Xip to={COLOR_GESTIO_REPLICA[a.gestio]} text={GESTIO_REPLICA_LABEL[a.gestio]} mida="xs" />
                {a.de ? <Xip to="slate" text={nomQui(d, a.de)} mida="xs" /> : null}
              </Xips>
              <View style={{ flexDirection: "row", marginTop: 3 }}>
                <Text style={[v2.cos, { flex: 1 }]}>{t(a.descripcio)} </Text>
                <Minut d={d} s={a.inici} />
              </View>
              {a.comRespondreAra ? <Text style={[v2.meta, { color: TONS.emerald.text }]}>Com respondre ara: {t(a.comRespondreAra)}</Text> : null}
            </Targeta>
          ))}
        </>
      ) : null}
    </View>
  );
}

function CompromisosNous({ d }: { d: D }) {
  const l = d.conclusions.compromisosNous;
  if (!l.length) return null;
  return (
    <Taula
      columnes={[
        { titol: "Compromís", w: 4 },
        { titol: "Qui", w: 1.6 },
        { titol: "Quan", w: 1.2 },
        { titol: "Prioritat", w: 1 },
      ]}
      files={l.map((x) => [
        t(`${x.text}${x.puntNumero ? ` (punt ${x.puntNumero})` : ""}${x.inici != null ? ` · min ${fmtMinut(x.inici)}` : ""}`),
        nomQui(d, x.qui) || "—",
        x.dataPrevista ?? "—",
        <Xip key="p" to={COLOR_PRIORITAT[x.prioritat]} text={PRIORITAT_LABEL[x.prioritat]} mida="xs" />,
      ])}
    />
  );
}

function Riscos({ d }: { d: D }) {
  return (
    <View>
      {d.conclusions.riscosPrevistos.map((r, i) => (
        <View key={i} style={{ flexDirection: "row", marginTop: 5 }} wrap={false}>
          <Xip to={COLOR_ESTAT_RISC[r.estat]} text={ESTAT_RISC_LABEL[r.estat]} mida="xs" style={{ marginRight: 6, width: 82 }} />
          <View style={{ flex: 1 }}>
            <Text style={v2.cos}>{t(r.titol)}</Text>
            {r.descripcio || r.gestio ? <Text style={v2.meta}>{t([r.descripcio, r.gestio].filter(Boolean).join(" "))}</Text> : null}
            {r.llico ? <Text style={[v2.meta, { color: TONS.emerald.text }]}>Lliçó: {t(r.llico)}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

function Comunicacio({ d }: { d: D }) {
  const c = d.conclusions.comunicacio;
  if (!c) return null;
  return (
    <View>
      <Paragraf etiqueta="Missatge central" text={t(c.missatgeCentral)} />
      {c.peces.map((x, i) => (
        <Targeta key={i}>
          <Xips>
            <Xip to="violet" text={TIPUS_PECA_LABEL[x.tipus]} mida="xs" />
            <Xip to="slate" text={CANAL_COMUNICACIO_LABEL[x.canal]} mida="xs" />
            <Xip to={COLOR_PRIORITAT[x.prioritat]} text={PRIORITAT_LABEL[x.prioritat]} mida="xs" />
            {x.inici != null ? <Xip to="sky" text={`${fmtMinut(x.inici)}${x.fi != null ? `–${fmtMinut(x.fi)}` : ""}`} mida="xs" /> : null}
          </Xips>
          {x.titol ? <Text style={[v2.h3, { marginTop: 3 }]}>{t(x.titol)}</Text> : null}
          <TextLiteral text={t(x.text)} mida={8.8} />
          {x.quan || x.suggerimentVisual ? <Text style={v2.meta}>{t([x.quan, x.suggerimentVisual].filter(Boolean).join(" · "))}</Text> : null}
        </Targeta>
      ))}
      {c.titularsPremsa.length ? (
        <>
          <Sub text="Titulars" />
          <Vinyetes items={c.titularsPremsa.map(t)} />
        </>
      ) : null}
      {c.notaPremsa ? (
        <Requadre to="marca" icona="fileText" titol="Nota de premsa">
          <Text style={v2.h3}>{t(c.notaPremsa.titular)}</Text>
          {c.notaPremsa.subtitol ? <Text style={v2.meta}>{t(c.notaPremsa.subtitol)}</Text> : null}
          {c.notaPremsa.cos ? <Text style={[v2.cos, { marginTop: 4 }]}>{t(c.notaPremsa.cos)}</Text> : null}
        </Requadre>
      ) : null}
      {c.evitar.length ? (
        <>
          <Sub text="Què evitar" to={TONS.rose} />
          <Vinyetes items={c.evitar.map(t)} color={TONS.rose.solid} />
        </>
      ) : null}
    </View>
  );
}

function Seguiment({ d }: { d: D }) {
  const l = ordenarSeguiment(d.conclusions.seguiment);
  return (
    <View>
      {l.map((x, i) => (
        <View key={i} style={{ flexDirection: "row", marginTop: 5 }} wrap={false}>
          <Casella feta={x.fet} />
          <View style={{ flex: 1, marginLeft: 6 }}>
            <Text style={v2.cos}>{t(x.titol)}</Text>
            <Text style={v2.meta}>
              {[ACCIO_RECOMANADA_LABEL[x.tipus], PRIORITAT_LABEL[x.prioritat], x.responsable || nomQui(d, { regidorId: x.regidorId }), x.termini, x.properPle ? "Proper ple" : ""]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {x.descripcio ? <Text style={v2.meta}>{t(x.descripcio)}</Text> : null}
            {x.textProposat ? <TextLiteral text={t(x.textProposat)} mida={8.6} /> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

function Llicons({ d }: { d: D }) {
  const c = d.conclusions;
  return (
    <View>
      {c.llicons.map((l, i) => (
        <View key={i} style={{ flexDirection: "row", marginTop: 4 }} wrap={false}>
          <Xip to="indigo" text={TIPUS_LLICO_LABEL[l.tipus]} mida="xs" style={{ marginRight: 6, width: 72 }} />
          <View style={{ flex: 1 }}>
            <Text style={v2.cos}>{t(l.text)}</Text>
            {l.recomanacio ? <Text style={[v2.meta, { color: TONS.emerald.text }]}>{t(l.recomanacio)}</Text> : null}
          </View>
        </View>
      ))}
      {c.recomanacionsProperPle.length ? (
        <>
          <Sub text="Per al proper ple" />
          <Vinyetes items={c.recomanacionsProperPle.map(t)} />
        </>
      ) : null}
    </View>
  );
}

function Limitacions({ d }: { d: D }) {
  return <Vinyetes items={d.conclusions.limitacions.map(t)} color={C.gris} />;
}

function Fonts({ d }: { d: D }) {
  return (
    <Vinyetes
      items={d.conclusions.fontsConsultades.map((f) => t([f.tipus, f.titol, f.id, f.inici != null ? `min ${fmtMinut(f.inici)}` : ""].filter(Boolean).join(" · ")))}
      color={C.gris}
    />
  );
}

const SECCIONS: Record<ClauSeccioConclusions, { C: (p: { d: D; p: Paginacio }) => ReactNode; icona: NomIcona; te: (d: D) => boolean }> = {
  resumExecutiu: { C: ResumExecutiu, icona: "sparkles", te: (d) => !!d.conclusions.resumExecutiu },
  dadesPle: { C: DadesPle, icona: "landmark", te: (d) => !!d.conclusions.dadesPle },
  punts: { C: Punts, icona: "listChecks", te: (d) => d.conclusions.punts.length > 0 },
  precisioPrevisions: { C: Precisio, icona: "chartColumn", te: (d) => !!d.conclusions.precisioPrevisions || calcularPrecisio(d.conclusions).total > 0 },
  actuacioRegidors: { C: Actuacio, icona: "user", te: (d) => d.conclusions.actuacioRegidors.length > 0 },
  preguntesPrecs: { C: PreguntesPrecs, icona: "pregunta", te: (d) => d.conclusions.preguntesPrecs.length > 0 },
  mocions: { C: Mocions, icona: "fileText", te: (d) => d.conclusions.mocions.length > 0 },
  altresGrups: { C: AltresGrups, icona: "users", te: (d) => d.conclusions.altresGrups.length > 0 || d.conclusions.aliances.length > 0 },
  aliances: { C: () => null, icona: "users", te: () => false }, // dins d'«Altres grups»
  contradiccionsGovern: { C: Contradiccions, icona: "split", te: (d) => d.conclusions.contradiccionsGovern.length > 0 || d.conclusions.atacsRebuts.length > 0 },
  atacsRebuts: { C: () => null, icona: "shieldAlert", te: () => false }, // dins de «Contradiccions»
  compromisosNous: { C: CompromisosNous, icona: "handshake", te: (d) => d.conclusions.compromisosNous.length > 0 },
  riscosPrevistos: { C: Riscos, icona: "shieldAlert", te: (d) => d.conclusions.riscosPrevistos.length > 0 },
  comunicacio: { C: Comunicacio, icona: "megaphone", te: (d) => !!d.conclusions.comunicacio },
  seguiment: { C: Seguiment, icona: "clipboardList", te: (d) => d.conclusions.seguiment.length > 0 },
  llicons: { C: Llicons, icona: "lightbulb", te: (d) => d.conclusions.llicons.length > 0 || d.conclusions.recomanacionsProperPle.length > 0 },
  limitacions: { C: Limitacions, icona: "triangleAlert", te: (d) => d.conclusions.limitacions.length > 0 },
  fontsConsultades: { C: Fonts, icona: "link", te: (d) => d.conclusions.fontsConsultades.length > 0 },
};

const TITOL_SECCIO: Partial<Record<ClauSeccioConclusions, string>> = {
  altresGrups: "Altres grups i aliances",
  contradiccionsGovern: "Contradiccions del govern i atacs rebuts",
};

export function ConclusionsDocument({ dades: d, p }: { dades: D; p: Paginacio }) {
  const titol = t(d.preparacio.titol);
  const municipi = t(d.municipi.nom);
  const data = d.preparacio.dataPle ? dataLlarga(d.preparacio.dataPle) : "";
  const seccions = SECCIONS_CONCLUSIONS.filter((s) => SECCIONS[s.clau].te(d));
  const etiquetes = new Map<string, string>();
  for (const s of seccions) {
    etiquetes.set(`sec-${s.clau}`, TITOL_SECCIO[s.clau] ?? s.titol);
    if (s.clau === "punts") d.conclusions.punts.forEach((x, k) => etiquetes.set(`punt-${k}`, `Punt ${x.numero ?? k + 1} · ${retalla(t(x.titol), 56)}`));
  }
  const claus = Array.from(etiquetes.keys());
  const to: NomTo = d.conclusions.resumExecutiu?.valoracioGlobal ? COLOR_SEMAFOR[d.conclusions.resumExecutiu.valoracioGlobal.semafor] : "marca";

  return (
    <Document title={`Conclusions del ple · ${titol} · ${municipi}`} author="Clio" subject={`Conclusions del ple${data ? ` del ${data}` : ""}`} creator="Clio" producer="Clio" language="ca">
      <Page size="A4" style={v2.pagina} wrap>
        <CapcaleraPeuV2
          document="Conclusions del ple"
          context={(pagina) => etiquetes.get(p.actiu(claus, pagina) ?? "") ?? "Conclusions"}
          peu={[municipi, retalla(titol, 48), data].filter(Boolean).join("  ·  ")}
        />
        <View wrap={false} style={{ marginBottom: 20 }}>
          <Text style={v2.kicker}>Conclusions del ple · {municipi}</Text>
          <Text style={[v2.h1, { marginTop: 4 }]}>{titol}</Text>
          {data ? <Text style={[v2.entradeta, { marginTop: 6 }]}>Ple del {data}</Text> : null}
          <View style={{ height: 3, backgroundColor: TONS[to].solid, marginTop: 10, width: 60 }} />
          <Text style={[v2.meta, { marginTop: 8 }]}>
            Versió {d.versio.numero} de {d.versio.total} · {d.versio.origen === "MCP" ? "IA externa (MCP)" : "IA de Clio"}
            {d.versio.model ? ` · ${d.versio.model}` : ""} · generat el {dataLlarga(d.generat.at.slice(0, 10))}
            {d.generat.per ? ` per ${d.generat.per}` : ""}
          </Text>
          {d.versio.avisos.length ? <Text style={[v2.meta, { color: TONS.amber.text }]}>{d.versio.avisos.length} avisos de validació: revisa les referències a l’app.</Text> : null}
        </View>
        {seccions.map((s, j) => {
          const def = SECCIONS[s.clau];
          return (
            <View key={s.clau}>
              <CapSeccio titol={TITOL_SECCIO[s.clau] ?? s.titol} icona={def.icona} id={`sec-${s.clau}`} primera={j === 0} marcador={<Marcador clau={`sec-${s.clau}`} p={p} />} />
              <def.C d={d} p={p} />
            </View>
          );
        })}
      </Page>
    </Document>
  );
}
