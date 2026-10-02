/**
 * Informe PDF — el nucli: debat punt per punt, matriu de vots i acords.
 */

import { Link, Text, View } from "@react-pdf/renderer";
import { POSTURA_LABEL, RESULTAT_LABEL, SENTIT_LABEL, TIPUS_PUNT_LABEL, type AnalisiPle, type SentitVot } from "../municipi-plens-ia";
import { enllacVideo } from "./dades";
import { AMPLE, C, COL_MARGE, COL_TEXT, ESCALA_BLAU, MITGER, s } from "./estils";
import { LlegendaVots, MarcaGrup, SimbolVot } from "./grafics";
import { Cita, Fila, Llista, Meta, nomAmbGrup, RetratRegidor, Seccio, SubTitol, Temps } from "./peces";
import type { PropsSeccio } from "./seccions-sessio";
import { coincidencia, durada, FONT_VOT_LABEL, filesVot, marca, ORDRE_POSTURA, retalla, SENTIT_CURT, t, type FilaVot, type Resolutor } from "./util";

type Punt = AnalisiPle["punts"][number];
type Votacio = NonNullable<Punt["votacio"]>;

const SENTITS_LLEGENDA: { sentit: SentitVot; label: string }[] = (["FAVOR", "CONTRA", "ABSTENCIO", "ABSENT", "DIVIDIT"] as const).map((x) => ({
  sentit: x,
  label: SENTIT_LABEL[x],
}));

function colorResultat(res: string) {
  return res === "APROVAT" ? C.blau : C.tinta;
}

// ─── Debat punt per punt ─────────────────────────────────────────────────────

export function DebatPerPunts({ d, r, num: n, trenca, primera }: PropsSeccio) {
  const a = d.analisi;
  const url = d.ple.youtubeUrl;
  if (!a.punts.length) {
    if (!a.votacions.length && !a.acords.length) return null;
    return (
      <Seccio
        num={n}
        titol="Votacions de la sessió"
        entradeta="L’anàlisi no detalla el debat punt per punt; es recullen les votacions identificades"
        trenca={trenca}
        primera={primera}
      >
        {a.votacions.map((v, i) => (
          <View key={i} style={{ marginTop: i ? 16 : 0, paddingTop: i ? 12 : 0, borderTopWidth: i ? 0.4 : 0, borderTopColor: C.filet }} wrap={false}>
            <Fila marge={<Temps s={v.inici} url={url} />}>
              <Text style={s.titolItem}>{t(v.punt)}</Text>
            </Fila>
            <BlocVotacio v={{ ...v, vots: v.vots ?? {} } as Votacio} d={d} r={r} url={url} senseTemps />
          </View>
        ))}
      </Seccio>
    );
  }
  return (
    <Seccio num={n} titol="Ordre del dia i debat" entradeta="Cada punt amb les posicions dels grups, la votació i l’acord resultant" trenca={trenca} primera={primera}>
      {d.ple.ordreDia.length ? (
        <Fila
          marge={
            <View>
              <Text style={s.etiqueta}>Ordre del dia</Text>
              <Text style={s.etiqueta}>oficial</Text>
            </View>
          }
          style={{ marginBottom: 10 }}
        >
          {d.ple.ordreDia.map((x, i) => (
            <View key={i} style={{ flexDirection: "row", paddingVertical: 1.4 }}>
              <Text style={[s.meta, { width: 18, color: C.blau, fontWeight: 600 }]}>{i + 1}</Text>
              <Text style={[s.cosPetit, { flex: 1 }]}>{t(x)}</Text>
            </View>
          ))}
        </Fila>
      ) : null}
      {a.punts.map((p, i) => (
        <PuntDebat key={i} p={p} primer={i === 0 && !d.ple.ordreDia.length} index={i} d={d} r={r} />
      ))}
    </Seccio>
  );
}

function PuntDebat({ p, primer, index, d, r }: { p: Punt; primer: boolean; index: number; d: InformeDadesP; r: Resolutor }) {
  const url = d.ple.youtubeUrl;
  const proposant = p.proposantRegidorId ? nomAmbGrup(r, p.proposantRegidorId, p.proposantGrupId) : p.proposantGrupId ? r.nomGrup(p.proposantGrupId) : "";
  const grups = ORDRE_POSTURA.map((k) => ({ k, items: p.posicions.filter((x) => x.postura === k) })).filter((x) => x.items.length);
  const dur = p.inici != null && p.fi != null && p.fi > p.inici ? durada(p.fi - p.inici) : "";

  return (
    <View style={{ marginTop: primer ? 0 : 26 }}>
      {/* Capçalera del punt (l'espaiador permet que minPresenceAhead la passi a la pàgina següent) */}
      <View style={{ height: 0 }} />
      <View style={[s.fila, primer ? {} : { paddingTop: 14, borderTopWidth: 0.5, borderTopColor: C.tinta }]} wrap={false} minPresenceAhead={90}>
        <View style={s.marge}>
          <Text style={{ fontFamily: "Serif", fontWeight: 300, fontSize: 30, lineHeight: 1, color: C.blau, marginTop: -2 }}>{p.numero ?? String(index + 1)}</Text>
          {p.inici != null ? (
            <View style={{ marginTop: 8 }}>
              <Temps s={p.inici} url={url} fins={p.fi} />
              {dur ? <Text style={[s.tempsGris, { marginTop: 1 }]}>{dur}</Text> : null}
            </View>
          ) : null}
        </View>
        <View style={s.text}>
          <Text style={s.etiquetaBlau}>
            {[p.tipus && p.tipus !== "ALTRE" ? TIPUS_PUNT_LABEL[p.tipus] : null, proposant ? `Proposa: ${proposant}` : null].filter(Boolean).join("   ·   ") ||
              `Punt ${p.numero ?? index + 1}`}
          </Text>
          <Text style={{ fontFamily: "Serif", fontWeight: 600, fontSize: 14, lineHeight: 1.25, color: C.tinta, marginTop: 4 }}>{t(p.titol)}</Text>
          {p.resum ? <Text style={[s.cos, { marginTop: 6 }]}>{t(p.resum)}</Text> : null}
        </View>
      </View>

      {/* Posicions */}
      {grups.map(({ k, items }) => (
        <View key={k} style={{ marginTop: 12 }}>
          {items.map((x, j) => {
            const g = x.grupId ? r.grup(x.grupId) : r.grupDe(x.regidorId);
            const reg = r.regidor(x.regidorId);
            return (
              <View key={j} style={{ marginTop: j ? 8 : 0 }} wrap={false}>
                {j === 0 ? (
                  <Fila>
                    <View style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 0.4, borderBottomColor: C.filet, paddingBottom: 2.5, marginBottom: 5 }}>
                      <Text style={[s.etiqueta, { color: k === "DEFENSA" ? C.blau : k === "CRITICA" ? C.tinta : C.gris }]}>{POSTURA_LABEL[k]}</Text>
                      <Text style={[s.meta, { marginLeft: 6, fontSize: 6.6 }]}>{items.length}</Text>
                    </View>
                  </Fila>
                ) : null}
                <View style={s.fila}>
                  <View style={[s.marge, { paddingTop: 1 }]}>
                    <Temps s={x.inici} url={url} />
                  </View>
                  <View style={s.text}>
                    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 2 }}>
                      {reg ? <RetratRegidor id={reg.id} r={r} mida={16} style={{ marginRight: 6 }} /> : <MarcaGrup color={g?.color ?? C.filet} mida={5.5} />}
                      <Text style={{ fontFamily: "Sans", fontWeight: 600, fontSize: 7.8, color: C.tinta }}>{reg?.nom ?? (g ? g.nom : "Regidor/a no identificat/da")}</Text>
                      {reg && g ? <Text style={[s.meta, { marginLeft: 5 }]}>{r.sigles(g.id)}</Text> : null}
                      {reg?.carrec ? <Text style={[s.meta, { marginLeft: 5, color: C.gris2 }]}>{`· ${t(reg.carrec)}`}</Text> : null}
                    </View>
                    {x.arguments.length ? <Llista items={x.arguments} /> : null}
                    <Cita text={x.cita} url={url} />
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      ))}

      {/* Votació i acord, sempre junts */}
      <View wrap={false}>
        {p.votacio ? <BlocVotacio v={p.votacio} d={d} r={r} url={url} /> : null}

        {p.acord ? (
          <View style={[s.fila, { marginTop: 12 }]} wrap={false}>
            <View style={s.marge}>
              <Text style={[s.etiquetaBlau, { marginTop: 1.5 }]}>Acord</Text>
            </View>
            <View style={[s.text, { borderTopWidth: 0.4, borderTopColor: C.filet, paddingTop: 5 }]}>
              <Text style={[s.cos, { fontWeight: 600, color: C.tinta }]}>{t(p.acord)}</Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

type InformeDadesP = PropsSeccio["d"];

function BlocVotacio({ v, d, r, url, senseTemps = false }: { v: Votacio; d: InformeDadesP; r: Resolutor; url: string; senseTemps?: boolean }) {
  const ids = [...d.grups.map((g) => g.id).filter((id) => v.vots[id]), ...Object.keys(v.vots).filter((id) => !r.grup(id))];
  const individuals = Object.entries(v.votsIndividuals ?? {});
  const amp = Math.min(62, COL_TEXT / Math.max(1, Math.min(ids.length, 8)));
  return (
    <View style={[s.fila, { marginTop: senseTemps ? 6 : 14 }]} wrap={false}>
      <View style={s.marge}>
        <Text style={[s.etiqueta, { marginTop: 1.5 }]}>Votació</Text>
        {!senseTemps && v.inici != null ? (
          <View style={{ marginTop: 3 }}>
            <Temps s={v.inici} url={url} />
          </View>
        ) : null}
      </View>
      <View style={[s.text, { borderTopWidth: 0.4, borderTopColor: C.filet, paddingTop: 5 }]}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", flexWrap: "wrap" }}>
          <Text style={{ fontFamily: "Serif", fontWeight: 600, fontSize: 11.5, color: colorResultat(v.resultat), lineHeight: 1.2 }}>
            {RESULTAT_LABEL[v.resultat] ?? v.resultat}
          </Text>
          {v.unanimitat ? <Text style={{ fontFamily: "Serif", fontStyle: "italic", fontSize: 10, color: C.tinta2, marginLeft: 6, lineHeight: 1.25 }}>per unanimitat</Text> : null}
          {v.detall ? (
            <Text style={{ fontFamily: "Serif", fontStyle: "italic", fontSize: 9.2, color: C.gris, marginLeft: 8, lineHeight: 1.3, flexShrink: 1 }}>{t(v.detall)}</Text>
          ) : null}
        </View>
        {ids.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 7 }}>
            {ids.map((id) => {
              const sv = v.vots[id];
              return (
                <View key={id} style={{ width: amp, paddingRight: 6, marginBottom: 4 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 0.4, borderBottomColor: C.filet2, paddingBottom: 2 }}>
                    <MarcaGrup color={r.color(id)} mida={5} style={{ marginRight: 3 }} />
                    <Text style={{ fontFamily: "Sans", fontWeight: 600, fontSize: 6.8, color: C.tinta2 }}>{r.grup(id) ? r.sigles(id) : "Grup no identificat"}</Text>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", marginTop: 3 }}>
                    <SimbolVot sentit={sv} mida={6.5} />
                    <Text style={{ fontFamily: "Sans", fontSize: 6.8, color: sv === "FAVOR" ? C.blau : C.tinta, marginLeft: 3 }}>{sv ? SENTIT_CURT[sv] : ""}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}
        {individuals.length ? (
          <View style={{ marginTop: 4 }}>
            <Text style={[s.meta, { color: C.tinta2, fontWeight: 600, marginBottom: 2 }]}>Trenquen la disciplina de grup</Text>
            {individuals.map(([rid, sv]) => (
              <View key={rid} style={{ flexDirection: "row", alignItems: "center", marginTop: 2 }}>
                <RetratRegidor id={rid} r={r} mida={13} />
                <Text style={[s.meta, { color: C.tinta2 }]}>{nomAmbGrup(r, rid) || "Regidor/a no identificat/da"}</Text>
                <View style={{ marginLeft: 8, marginRight: 3 }}>
                  <SimbolVot sentit={sv} mida={6} />
                </View>
                <Text style={[s.meta, { color: sv === "FAVOR" ? C.blau : C.tinta }]}>{SENTIT_LABEL[sv]}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <Meta style={{ marginTop: 3 }} parts={[v.font ? `Font: ${FONT_VOT_LABEL[v.font] ?? v.font}` : null]} />
        <Cita text={v.cita} url={url} />
      </View>
    </View>
  );
}

// ─── Matriu de vots ──────────────────────────────────────────────────────────

export function MatriuVots({ d, r, num: n, trenca, primera }: PropsSeccio) {
  const files = filesVot(d.analisi);
  if (!files.length) return null;
  const url = d.ple.youtubeUrl;
  const grups = d.grups.filter((g) => files.some((f) => f.vots[g.id]));
  if (!grups.length) return null;
  const nG = grups.length;
  const colNum = 22;
  const colRes = 62;
  const colTemps = 40;
  const colG = Math.min(40, Math.max(28, (AMPLE - colNum - colRes - colTemps - 170) / nG));
  const colPunt = AMPLE - colNum - colRes - colTemps - colG * nG;
  const llargTitol = Math.round(colPunt / 3.2) * 2;
  const trencaments = files.flatMap((f) => Object.entries(f.votsIndividuals ?? {}).map(([rid, sv]) => ({ f, rid, sv })));
  const compta = (gid: string, sv: SentitVot) => files.filter((f) => f.vots[gid] === sv).length;
  const sentitsUsats = SENTITS_LLEGENDA.filter(
    (x) => files.some((f) => Object.values(f.vots).includes(x.sentit)) || x.sentit === "FAVOR" || x.sentit === "CONTRA" || x.sentit === "ABSTENCIO",
  );

  return (
    <Seccio num={n} titol="Matriu de vots" entradeta="Sentit del vot de cada grup en totes les votacions de la sessió" trenca={trenca} primera={primera}>
      <View style={{ marginBottom: 10 }}>
        <LlegendaVots sentits={sentitsUsats} />
      </View>
      <View style={[s.taulaCap, { paddingBottom: 5 }]} wrap={false} fixed={false}>
        <Text style={[s.taulaCapText, { width: colNum }]}>Núm.</Text>
        <Text style={[s.taulaCapText, { width: colPunt }]}>Punt</Text>
        {grups.map((g) => (
          <View key={g.id} style={{ width: colG, alignItems: "center" }}>
            <View style={{ width: colG - 10, height: 2, backgroundColor: g.color, marginBottom: 3 }} />
            <Text style={[s.taulaCapText, { color: C.tinta, letterSpacing: 0.4 }]}>{r.sigles(g.id)}</Text>
          </View>
        ))}
        <Text style={[s.taulaCapText, { width: colRes, paddingLeft: 8 }]}>Resultat</Text>
        <Text style={[s.taulaCapText, { width: colTemps, textAlign: "right" }]}>Vídeo</Text>
      </View>
      {files.map((f, i) => {
        const trenquen = new Set(
          Object.keys(f.votsIndividuals ?? {})
            .map((rid) => r.regidor(rid)?.grupId)
            .filter(Boolean) as string[],
        );
        return (
          <View key={i} style={[s.taulaFila, { paddingVertical: 5 }]} wrap={false}>
            <Text style={{ width: colNum, fontFamily: "Sans", fontWeight: 600, fontSize: 7.6, color: C.blau }}>{f.numero ?? i + 1}</Text>
            <Text style={{ width: colPunt, fontFamily: "Serif", fontSize: 8.6, lineHeight: 1.3, color: C.tinta, paddingRight: 8 }}>{retalla(t(f.titol), llargTitol)}</Text>
            {grups.map((g) => (
              <View key={g.id} style={{ width: colG, alignItems: "center", flexDirection: "row", justifyContent: "center" }}>
                <SimbolVot sentit={f.vots[g.id]} mida={7.5} />
                {trenquen.has(g.id) ? <Text style={{ fontFamily: "Sans", fontSize: 6.5, color: C.blau, marginLeft: 1, marginTop: -4 }}>*</Text> : null}
              </View>
            ))}
            <View style={{ width: colRes, paddingLeft: 8 }}>
              <Text style={{ fontFamily: "Sans", fontWeight: 600, fontSize: 7.2, color: colorResultat(f.resultat) }}>{RESULTAT_LABEL[f.resultat] ?? f.resultat}</Text>
              {f.unanimitat ? <Text style={[s.meta, { fontSize: 6.4, marginTop: -1 }]}>unanimitat</Text> : null}
            </View>
            <View style={{ width: colTemps, alignItems: "flex-end" }}>
              {f.inici != null ? (
                <Link src={enllacVideo(url, f.inici)} style={[s.temps, { fontSize: 6.8 }]}>
                  {marca(f.inici)}
                </Link>
              ) : null}
            </View>
          </View>
        );
      })}
      <View wrap={false}>
        {(["FAVOR", "CONTRA", "ABSTENCIO"] as const).map((sv, k) => (
          <View key={sv} style={[k === 0 ? s.taulaPeu : { flexDirection: "row", alignItems: "center", paddingTop: 2.5 }]}>
            <View style={{ width: colNum + colPunt, flexDirection: "row", alignItems: "center" }}>
              <SimbolVot sentit={sv} mida={6} />
              <Text style={[s.meta, { marginLeft: 5, fontSize: 7 }]}>{`Total ${SENTIT_LABEL[sv].toLowerCase()}`}</Text>
            </View>
            {grups.map((g) => {
              const x = compta(g.id, sv);
              return (
                <Text key={g.id} style={{ width: colG, textAlign: "center", fontFamily: "Sans", fontWeight: x ? 600 : 400, fontSize: 7.4, color: x ? C.tinta : C.gris2 }}>
                  {x}
                </Text>
              );
            })}
          </View>
        ))}
      </View>
      {trencaments.length ? (
        <View style={{ marginTop: 10 }}>
          {files
            .filter((f) => Object.keys(f.votsIndividuals ?? {}).length)
            .map((f, i) => (
              <Text key={i} style={[s.meta, { fontSize: 7 }]}>
                {`* Punt ${f.numero ?? files.indexOf(f) + 1}. Vots que trenquen la disciplina de grup: `}
                {Object.entries(f.votsIndividuals ?? {})
                  .map(([rid, sv]) => `${nomAmbGrup(r, rid) || "regidor/a no identificat/da"}, ${SENTIT_LABEL[sv].toLowerCase()}`)
                  .join("; ")}
                .
              </Text>
            ))}
        </View>
      ) : null}

      <Afinitat files={files} grups={grups} r={r} />
    </Seccio>
  );
}

function Afinitat({ files, grups, r }: { files: FilaVot[]; grups: PropsSeccio["d"]["grups"]; r: Resolutor }) {
  if (grups.length < 2 || files.length < 2) return null;
  const colNom = 150;
  const cel = Math.min(48, (AMPLE - COL_MARGE - MITGER - colNom) / grups.length);
  return (
    <View wrap={false} style={{ marginTop: 26 }}>
      <SubTitol text="Afinitat de vot entre grups" nota="Percentatge de votacions en què dos grups han votat en el mateix sentit" />
      <View style={s.fila}>
        <View style={s.marge}>
          <Text style={[s.meta, { fontSize: 6.8, lineHeight: 1.45 }]}>{`Calculat sobre ${files.length} votacions. No es compten les absències.`}</Text>
        </View>
        <View style={{ marginLeft: MITGER }}>
          <View style={{ flexDirection: "row", marginBottom: 3 }}>
            <View style={{ width: colNom }} />
            {grups.map((g) => (
              <View key={g.id} style={{ width: cel, alignItems: "center" }}>
                <Text style={[s.taulaCapText, { color: C.tinta, letterSpacing: 0.4 }]}>{r.sigles(g.id)}</Text>
              </View>
            ))}
          </View>
          {grups.map((a) => (
            <View key={a.id} style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={{ width: colNom, flexDirection: "row", alignItems: "center", paddingRight: 6 }}>
                <MarcaGrup color={a.color} mida={5.5} />
                <Text style={[s.dada, { fontSize: 7.4 }]}>{retalla(t(a.nom), 32)}</Text>
              </View>
              {grups.map((b) => {
                if (a.id === b.id) {
                  return (
                    <View
                      key={b.id}
                      style={{ width: cel, height: 20, alignItems: "center", justifyContent: "center", borderWidth: 0.4, borderColor: C.blanc, backgroundColor: C.paper }}
                    >
                      <Text style={s.tempsGris}>—</Text>
                    </View>
                  );
                }
                const { iguals, n } = coincidencia(files, a.id, b.id);
                const p = n ? iguals / n : null;
                const nivell = p == null ? 0 : Math.min(ESCALA_BLAU.length - 1, Math.round(p * (ESCALA_BLAU.length - 1)));
                return (
                  <View
                    key={b.id}
                    style={{
                      width: cel,
                      height: 20,
                      alignItems: "center",
                      justifyContent: "center",
                      borderWidth: 0.4,
                      borderColor: C.blanc,
                      backgroundColor: p == null ? C.blanc : ESCALA_BLAU[nivell],
                    }}
                  >
                    <Text style={{ fontFamily: "Sans", fontWeight: 500, fontSize: 7, color: nivell >= 4 ? C.blanc : C.tinta }}>{p == null ? "—" : `${Math.round(p * 100)}`}</Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

// ─── Acords adoptats ─────────────────────────────────────────────────────────

export function Acords({ d, num: n, trenca, primera }: PropsSeccio) {
  const a = d.analisi;
  const url = d.ple.youtubeUrl;
  const llista = a.acords.length
    ? a.acords.map((x) => ({ text: x.text, punt: x.punt ?? null, inici: x.inici, cita: x.cita }))
    : a.punts.filter((p) => p.acord).map((p) => ({ text: p.acord!, punt: p.numero ?? null, inici: p.votacio?.inici ?? p.inici, cita: undefined as string | undefined }));
  if (!llista.length) return null;
  return (
    <Seccio num={n} titol="Acords adoptats" compacte={llista.length <= 6} trenca={trenca} primera={primera}>
      {llista.map((x, i) => (
        <View key={i} style={[s.fila, { paddingVertical: 7, borderBottomWidth: 0.4, borderBottomColor: C.filet2 }]} wrap={false}>
          <View style={s.marge}>
            <Text style={[s.etiquetaBlau, { marginTop: 1.5 }]}>{x.punt ? (/^\d/.test(x.punt) ? `Punt ${x.punt}` : retalla(t(x.punt), 22)) : `Acord ${i + 1}`}</Text>
            <View style={{ marginTop: 2 }}>
              <Temps s={x.inici} url={url} />
            </View>
          </View>
          <View style={s.text}>
            <Text style={s.cos}>{t(x.text)}</Text>
            <Cita text={x.cita} url={url} />
          </View>
        </View>
      ))}
    </Seccio>
  );
}
