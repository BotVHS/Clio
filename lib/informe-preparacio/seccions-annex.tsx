/**
 * Informe PDF de la preparació — agenda, seguiment, dades del període,
 * material del dossier i annex (limitacions, fonts i nota metodològica).
 */

import { Link, Text, View } from "@react-pdf/renderer";
import { COLOR_ESTAT_COMPROMIS, COLOR_PRIORITAT, ESTAT_COMPROMIS_LABEL, PRIORITAT_LABEL, ordenarPerPrioritat } from "../municipi-preparacio";
import { TIPUS_DOCUMENT_PREPARACIO_LABEL } from "../municipi-preparacio-api";
import type { EstatCompromis } from "../municipi-plens-ia";
import { C, TONS, v2 } from "../informe-comu/estils";
import { Casella, GraellaKpi, Kpi, Requadre, Sub, Taula, Vinyetes, Xip } from "../informe-comu/peces";
import { dataCurta, dataHora, retalla, t } from "../informe-ple/util";
import { fontsAgrupades, resolFont } from "./dades";
import { DadesClau, GrupXip, LiniaFonts, euros, type Ctx } from "./peces";

const quan = (s: string | undefined) => (s ? (/^\d{4}-\d{2}-\d{2}/.test(s) ? dataCurta(s) : t(s)) : "—");

// ─── Agenda ──────────────────────────────────────────────────────────────────

export function Agenda({ c }: { c: Ctx }) {
  const items = ordenarPerPrioritat(c.d.informe.agendaPreparacio);
  const fetes = items.filter((x) => x.fet).length;
  return (
    <View>
      <Text
        style={[v2.meta, { marginBottom: 6 }]}
      >{`${fetes} de ${items.length} tasques fetes en generar l’informe. Marqueu-les a mà a mesura que avanceu.`}</Text>
      <Taula
        columnes={[
          { titol: "", w: 16 },
          { titol: "Tasca", w: 1 },
          { titol: "Responsable", w: 96 },
          { titol: "Abans de", w: 66 },
          { titol: "Prioritat", w: 56 },
        ]}
        files={items.map((x) => [
          <Casella key="c" feta={x.fet} mida={9} />,
          <View key="t">
            <Text
              style={{
                fontFamily: "Serif",
                fontSize: 8.8,
                lineHeight: 1.35,
                color: x.fet ? C.gris : C.tinta,
                textDecoration: x.fet ? "line-through" : "none",
              }}
            >
              {t(x.tasca)}
            </Text>
            {x.puntNumero ? <Text style={[v2.meta, { fontSize: 6.6, marginTop: 1 }]}>{`Punt ${x.puntNumero}`}</Text> : null}
          </View>,
          x.responsable ? t(x.responsable) : "—",
          quan(x.abansDe),
          <Xip key="p" to={COLOR_PRIORITAT[x.prioritat]} text={PRIORITAT_LABEL[x.prioritat]} mida="xs" />,
        ])}
      />
    </View>
  );
}

export function PostPle({ c }: { c: Ctx }) {
  return (
    <Taula
      columnes={[
        { titol: "", w: 16 },
        { titol: "Què fer o comprovar", w: 1 },
        { titol: "Quan", w: 90 },
      ]}
      files={c.d.informe.seguimentPostPle.map((x) => [
        <Casella key="c" feta={false} mida={9} />,
        <View key="a">
          <Text
            style={{
              fontFamily: "Serif",
              fontSize: 8.8,
              lineHeight: 1.35,
              color: C.tinta,
            }}
          >
            {t(x.accio)}
          </Text>
          <LiniaFonts c={c} fonts={x.fonts} style={{ marginTop: 2 }} />
        </View>,
        quan(x.quan),
      ])}
    />
  );
}

// ─── Dades del període ───────────────────────────────────────────────────────

export function Dades({ c }: { c: Ctx }) {
  const dq = c.d.informe.dadesQuantitatives;
  if (!dq) return null;
  const kpis = [
    dq.nombreDecrets != null ? (
      <Kpi key="d" valor={String(dq.nombreDecrets)} etiqueta="Decrets revisats" nota={dq.importTotalDecrets != null ? euros(dq.importTotalDecrets) : null} />
    ) : null,
    dq.nombreAcordsJunta != null ? (
      <Kpi key="a" valor={String(dq.nombreAcordsJunta)} etiqueta="Acords de la JGL" nota={dq.importTotalJunta != null ? euros(dq.importTotalJunta) : null} />
    ) : null,
    dq.importTotalDecrets != null && dq.importTotalJunta != null ? (
      <Kpi key="t" valor={euros(dq.importTotalDecrets + dq.importTotalJunta)} etiqueta="Import total" to="emerald" />
    ) : null,
  ].filter((x): x is JSX.Element => !!x);
  const maxCat = Math.max(1, ...dq.perCategoria.map((x) => x.imports ?? 0));
  return (
    <View>
      <Text style={[v2.meta, { marginBottom: 8 }]}>
        Lectura quantitativa de la IA sobre el material del dossier. Les xifres oficials són les que calcula Clio a cada mòdul.
      </Text>
      {kpis.length ? <GraellaKpi perFila={3}>{kpis}</GraellaKpi> : null}
      {dq.perCategoria.length ? (
        <View>
          <Sub text="Per categoria" icona="chartColumn" style={{ marginTop: 14 }} />
          <Taula
            columnes={[
              { titol: "Categoria", w: 1 },
              { titol: "Nombre", w: 50, alinea: "right" },
              { titol: "Import", w: 80, alinea: "right" },
              { titol: "", w: 110 },
            ]}
            files={dq.perCategoria.map((x) => [
              t(x.categoria),
              x.nombre != null ? String(x.nombre) : "—",
              x.imports != null ? euros(x.imports) : "—",
              <View
                key="b"
                style={{
                  height: 5,
                  width: 100,
                  backgroundColor: C.filet2,
                  marginTop: 3,
                }}
              >
                <View
                  style={{
                    height: 5,
                    width: (100 * (x.imports ?? 0)) / maxCat,
                    backgroundColor: C.blau,
                  }}
                />
              </View>,
            ])}
          />
        </View>
      ) : null}
      {dq.topBeneficiaris.length ? (
        <View>
          <Sub text="Principals beneficiaris" icona="users" style={{ marginTop: 14 }} />
          <Taula
            columnes={[
              { titol: "#", w: 18 },
              { titol: "Beneficiari", w: 1 },
              { titol: "Expedients", w: 60, alinea: "right" },
              { titol: "Import", w: 84, alinea: "right" },
            ]}
            files={dq.topBeneficiaris.map((x, i) => [
              String(i + 1),
              <View key="n">
                <Text style={{ fontFamily: "Serif", fontSize: 8.6, color: C.tinta }}>{t(x.nom)}</Text>
                <LiniaFonts c={c} fonts={x.fonts} style={{ marginTop: 1 }} />
              </View>,
              x.nombre != null ? String(x.nombre) : "—",
              x.imports != null ? euros(x.imports) : "—",
            ])}
          />
        </View>
      ) : null}
      <DadesClau c={c} dades={dq.destacades} titol="Altres xifres destacades" />
    </View>
  );
}

// ─── Material del dossier ────────────────────────────────────────────────────

export function Material({ c }: { c: Ctx }) {
  const { d } = c;
  const base = d.enllacos ? `${d.enllacos.origen}${d.enllacos.basePath}` : null;
  const enllac = (href: string | null, text: string) =>
    href ? (
      <Link src={href} style={{ textDecoration: "none" }}>
        <Text
          style={{
            fontFamily: "Serif",
            fontSize: 8.6,
            lineHeight: 1.3,
            color: C.blau,
          }}
        >
          {text}
        </Text>
      </Link>
    ) : (
      <Text
        style={{
          fontFamily: "Serif",
          fontSize: 8.6,
          lineHeight: 1.3,
          color: C.tinta,
        }}
      >
        {text}
      </Text>
    );
  const totalDecrets = d.decrets.reduce((a, x) => a + (x.importTotal ?? 0), 0);
  const totalAcords = d.acords.reduce((a, x) => a + (x.importTotal ?? 0), 0);
  return (
    <View>
      {d.documents.length ? (
        <View>
          <Sub text={`Documents i mocions (${d.documents.length})`} icona="fileText" style={{ marginTop: 0 }} />
          <Taula
            columnes={[
              { titol: "Tipus", w: 92 },
              { titol: "Document", w: 1 },
              { titol: "Grup", w: 64 },
              { titol: "Pàg.", w: 30, alinea: "right" },
            ]}
            files={d.documents.map((x) => [
              <Xip
                key="t"
                to={x.tipus === "MOCIO" ? "violet" : x.tipus === "ORDRE_DIA" ? "marca" : "slate"}
                text={TIPUS_DOCUMENT_PREPARACIO_LABEL[x.tipus]}
                mida="xs"
              />,
              t(x.nom),
              x.grupId ? <GrupXip key="g" c={c} id={x.grupId} mida="xs" /> : "—",
              x.pagines != null ? String(x.pagines) : "—",
            ])}
          />
        </View>
      ) : null}
      {d.decrets.length ? (
        <View>
          <Sub text={`Decrets d’alcaldia seleccionats (${d.decrets.length})`} icona="scrollText" style={{ marginTop: 16 }} />
          <Taula
            columnes={[
              { titol: "Decret", w: 64 },
              { titol: "Data", w: 50 },
              { titol: "Títol i fets clau", w: 1 },
              { titol: "Import", w: 70, alinea: "right" },
            ]}
            files={d.decrets.map((x) => [
              <Text
                key="n"
                style={{
                  fontFamily: "Sans",
                  fontWeight: 500,
                  fontSize: 7.4,
                  color: C.tinta2,
                }}
              >
                {x.numero ?? "—"}
              </Text>,
              dataCurta(x.data),
              <View key="t">
                {enllac(base ? `${base}/decrets/${encodeURIComponent(x.id)}` : null, retalla(t(x.titol), 180))}
                {x.resum ? (
                  <Text
                    style={{
                      fontFamily: "Serif",
                      fontStyle: "italic",
                      fontSize: 7.8,
                      lineHeight: 1.35,
                      color: C.gris,
                      marginTop: 1.5,
                    }}
                  >
                    {retalla(t(x.resum), 260)}
                  </Text>
                ) : null}
                {x.categoria ? <Text style={[v2.meta, { fontSize: 6.4, marginTop: 1.5 }]}>{t(x.categoria)}</Text> : null}
              </View>,
              x.importTotal != null ? euros(x.importTotal) : "—",
            ])}
            peu={d.decrets.length > 1 && totalDecrets > 0 ? ["", "", "Total", euros(totalDecrets)] : undefined}
          />
        </View>
      ) : null}
      {d.acords.length ? (
        <View>
          <Sub text={`Acords de la Junta de Govern Local (${d.acords.length})`} icona="landmark" style={{ marginTop: 16 }} />
          <Taula
            columnes={[
              { titol: "Sessió", w: 64 },
              { titol: "Data", w: 50 },
              { titol: "Acord i fets clau", w: 1 },
              { titol: "Import", w: 70, alinea: "right" },
            ]}
            files={d.acords.map((x) => [
              <Text
                key="n"
                style={{
                  fontFamily: "Sans",
                  fontWeight: 500,
                  fontSize: 7.4,
                  color: C.tinta2,
                }}
              >
                {x.juntaNumero ? `JGL ${x.juntaNumero}` : "JGL"}
              </Text>,
              dataCurta(x.data),
              <View key="t">
                {enllac(base ? `${base}/juntes/${encodeURIComponent(x.juntaId)}` : null, retalla(t(x.titol), 180))}
                {x.resum ? (
                  <Text
                    style={{
                      fontFamily: "Serif",
                      fontStyle: "italic",
                      fontSize: 7.8,
                      lineHeight: 1.35,
                      color: C.gris,
                      marginTop: 1.5,
                    }}
                  >
                    {retalla(t(x.resum), 260)}
                  </Text>
                ) : null}
                {x.expedient || x.categoria ? (
                  <Text style={[v2.meta, { fontSize: 6.4, marginTop: 1.5 }]}>
                    {[x.expedient ? `Exp. ${x.expedient}` : "", x.categoria ? t(x.categoria) : ""].filter(Boolean).join(" · ")}
                  </Text>
                ) : null}
              </View>,
              x.importTotal != null ? euros(x.importTotal) : "—",
            ])}
            peu={d.acords.length > 1 && totalAcords > 0 ? ["", "", "Total", euros(totalAcords)] : undefined}
          />
        </View>
      ) : null}
      {d.compromisos.length ? (
        <View>
          <Sub text={`Compromisos vinculats (${d.compromisos.length})`} icona="handshake" style={{ marginTop: 16 }} />
          <Taula
            columnes={[
              { titol: "Núm.", w: 34 },
              { titol: "Compromís", w: 1 },
              { titol: "Estat", w: 112 },
              { titol: "Ple", w: 50 },
            ]}
            files={d.compromisos.map((x) => [
              <Text
                key="n"
                style={{
                  fontFamily: "Sans",
                  fontWeight: 600,
                  fontSize: 7.6,
                  color: C.blau,
                }}
              >{`#${x.numero}`}</Text>,
              <View key="t">
                {enllac(
                  base ? `${base}/plens/${encodeURIComponent(x.pleId)}${x.inici != null ? `?t=${Math.floor(x.inici)}` : ""}` : null,
                  retalla(t(x.text), 220),
                )}
                {x.darreraVerificacio ? (
                  <Text
                    style={{
                      fontFamily: "Serif",
                      fontStyle: "italic",
                      fontSize: 7.8,
                      lineHeight: 1.35,
                      color: C.gris,
                      marginTop: 1.5,
                    }}
                  >{`Darrera verificació: ${retalla(t(x.darreraVerificacio), 200)}`}</Text>
                ) : null}
              </View>,
              <Xip
                key="e"
                to={COLOR_ESTAT_COMPROMIS[x.estat as EstatCompromis] ?? "slate"}
                text={ESTAT_COMPROMIS_LABEL[x.estat as EstatCompromis] ?? x.estat}
                mida="xs"
              />,
              x.dataPle ? dataCurta(x.dataPle) : "—",
            ])}
          />
        </View>
      ) : null}
    </View>
  );
}

// ─── Annex ───────────────────────────────────────────────────────────────────

export function Fonts({ c }: { c: Ctx }) {
  const { d } = c;
  const grups = fontsAgrupades(d.informe.fontsConsultades);
  const m = d.informe.metadades;
  return (
    <View>
      {d.informe.limitacions.length ? (
        <Requadre to="amber" icona="triangleAlert" titol="Limitacions de l’anàlisi" style={{ marginTop: 0 }}>
          <Vinyetes items={d.informe.limitacions.map(t)} color={TONS.amber.solid} estil={{ fontSize: 9 }} />
        </Requadre>
      ) : null}

      {grups.length ? (
        <View>
          <Sub text={`Fonts consultades (${grups.reduce((a, g) => a + g.fonts.length, 0)})`} icona="bookOpen" style={{ marginTop: 16 }} />
          {grups.map((g) => (
            <View
              key={g.tipus}
              style={{
                flexDirection: "row",
                paddingVertical: 5,
                borderTopWidth: 0.4,
                borderTopColor: C.filet2,
              }}
            >
              <View style={{ width: 96, paddingRight: 6 }}>
                <Text style={[v2.etiqueta, { fontSize: 6.2 }]}>{g.label}</Text>
                <Text style={[v2.meta, { fontSize: 6.6 }]}>{g.fonts.length}</Text>
              </View>
              <View style={{ flex: 1 }}>
                {g.fonts.map((f, i) => {
                  const r = resolFont(d, f);
                  return (
                    <View key={i} style={{ marginTop: i ? 3 : 0 }} wrap={false}>
                      {r.url ? (
                        <Link src={r.url} style={{ textDecoration: "none" }}>
                          <Text
                            style={{
                              fontFamily: "Serif",
                              fontSize: 8.6,
                              lineHeight: 1.35,
                              color: C.blau,
                            }}
                          >
                            {t(r.text)}
                          </Text>
                        </Link>
                      ) : (
                        <Text
                          style={{
                            fontFamily: "Serif",
                            fontSize: 8.6,
                            lineHeight: 1.35,
                            color: C.tinta,
                          }}
                        >
                          {t(r.text)}
                        </Text>
                      )}
                      {r.cita ? (
                        <Text
                          style={{
                            fontFamily: "Serif",
                            fontStyle: "italic",
                            fontSize: 7.8,
                            lineHeight: 1.35,
                            color: C.gris,
                          }}
                        >{`«${retalla(t(r.cita).replace(/^[«"“]+|[»"”]+$/g, ""), 240)}»`}</Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {d.versio.avisos.length ? (
        <View>
          <Sub text={`Avisos de validació (${d.versio.avisos.length})`} icona="shieldAlert" style={{ marginTop: 16 }} />
          <Text style={[v2.meta, { marginBottom: 4 }]}>Referències o camps de l’informe que Clio ha corregit o descartat en validar-lo.</Text>
          <Vinyetes
            items={d.versio.avisos.slice(0, 40).map((a) => retalla(a, 300))}
            color={C.gris2}
            estil={{
              fontFamily: "Sans",
              fontSize: 7.2,
              lineHeight: 1.4,
              color: C.tinta2,
            }}
            gap={2}
          />
          {d.versio.avisos.length > 40 ? <Text style={[v2.meta, { marginTop: 3 }]}>{`I ${d.versio.avisos.length - 40} avisos més.`}</Text> : null}
        </View>
      ) : null}

      <View wrap={false}>
        <Sub text="Nota metodològica" icona="lightbulb" style={{ marginTop: 16 }} />
        <Text style={v2.cosPetit}>
          {`Aquest dossier recull la versió ${d.versio.numero} de ${d.versio.total} de l’informe de preparació del ple, ${
            d.versio.origen === "MCP" ? "enviada a Clio per una IA externa (MCP)" : "generada a Clio"
          }${d.versio.model ? ` amb el model ${d.versio.model.split("/").pop()}` : ""} el ${dataHora(d.versio.createdAt)}. `}
          {`La IA ha treballat amb el dossier del projecte: l’ordre del dia, ${d.documents.length} ${d.documents.length === 1 ? "document" : "documents"}, ${d.decrets.length} ${d.decrets.length === 1 ? "decret" : "decrets"} i ${d.acords.length} ${
            d.acords.length === 1 ? "acord" : "acords"
          } de la Junta de Govern, els compromisos registrats a Clio, l’anàlisi transversal dels plens i, si l’usuari hi tenia accés, el corpus del partit. `}
          {m?.periodeAnalitzat ? `Període analitzat: ${t(m.periodeAnalitzat)}. ` : ""}
          Les referències a fonts s’han validat contra el dossier; les que no hi eren s’han descartat. Les posicions marcades com a «inferides» no tenen suport
          en el corpus del partit i les previsions de vot són estimacions: reviseu-ho tot abans de fer-ne un ús públic.
        </Text>
      </View>
    </View>
  );
}
