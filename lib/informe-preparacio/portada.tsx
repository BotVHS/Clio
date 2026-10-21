/**
 * Informe PDF de la preparació — portada.
 *
 * Portada editorial: la data del ple en gran (el que el regidor busca primer),
 * el títol, l'estat i el semàfor, una prèvia de l'ordre del dia amb el sentit
 * de vot de cada punt i, al bloc blau, l'equip i la traçabilitat de l'informe.
 */

import { Image, Page, Text, View } from "@react-pdf/renderer";
import { ESTAT_PREPARACIO_LABEL } from "../municipi-preparacio-api";
import { COLOR_SEMAFOR, SEMAFOR_LABEL, TIPUS_PLE_LABEL } from "../municipi-preparacio";
import { A4, C, TONS, type NomTo } from "../informe-comu/estils";
import { Icona } from "../informe-comu/icones";
import { Xip } from "../informe-comu/peces";
import { dataHora, majuscula, retalla, t } from "../informe-ple/util";
import { VOT_CURT, diesFinsPle, nomDocumentPreparacio, equip, ordreDelDia, recompteVots, textDiesPle, trobaGrup, siglesGrup, type PrepRegidor } from "./dades";
import { ICONA_VOT, toVot, type Ctx } from "./peces";

const MX = 50;
const MESOS = ["gener", "febrer", "març", "abril", "maig", "juny", "juliol", "agost", "setembre", "octubre", "novembre", "desembre"];
const DIES = ["Diumenge", "Dilluns", "Dimarts", "Dimecres", "Dijous", "Divendres", "Dissabte"];
const lbl = {
  fontFamily: "Sans",
  fontWeight: 600,
  fontSize: 6.6,
  letterSpacing: 1.5,
  textTransform: "uppercase" as const,
};
const ESTAT_TO: Record<string, NomTo> = {
  ESBORRANY: "amber",
  PREPARAT: "emerald",
  TANCAT: "slate",
};
const BLAU_H = 176;
const TOP_TITOL = 104;
const ALT_FILA = 17.2;

/** Alçada aproximada del bloc de títol (per saber quants punts de l'ordre del dia hi caben) */
function alturaTitol(titol: string, titular: string | undefined, midaTitol: number): number {
  const linies = (text: string, perLinia: number) => Math.max(1, Math.ceil(text.length / perLinia));
  const dreta = 10 + 32 + linies(titol, midaTitol > 30 ? 19 : 25) * midaTitol * 1.06 + 28 + (titular ? 14 + linies(titular, 58) * 16.1 : 0);
  return Math.max(178, dreta);
}

function inicials(nom: string): string {
  const p = nom
    .replace(/[0-9().,;:«»"]/g, "")
    .split(/\s+/)
    .filter((w) => w && !/^(de|del|dels|i|la|el|les|d’|d')$/i.test(w));
  if (!p.length) return "";
  return ((p[0][0] ?? "") + (p.length > 1 ? (p[p.length - 1][0] ?? "") : "")).toUpperCase();
}

function Retrat({ r, color, mida = 26 }: { r: PrepRegidor; color: string; mida?: number }) {
  return (
    <View style={{ width: mida, height: mida, position: "relative" }}>
      {r.foto ? (
        // eslint-disable-next-line jsx-a11y/alt-text -- l'Image de react-pdf no admet alt (el nom ja és al costat)
        <Image src={r.foto} style={{ width: mida, height: mida }} />
      ) : (
        <View
          style={{
            width: mida,
            height: mida,
            borderRadius: mida / 2,
            backgroundColor: "#2a6399",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontFamily: "Sans",
              fontWeight: 500,
              fontSize: mida * 0.36,
              color: C.blanc,
              lineHeight: 1,
            }}
          >
            {inicials(r.nom)}
          </Text>
        </View>
      )}
      <View
        style={{
          position: "absolute",
          top: -1,
          left: -1,
          width: mida + 2,
          height: mida + 2,
          borderRadius: mida / 2 + 1,
          borderWidth: 1,
          borderColor: color,
        }}
      />
    </View>
  );
}

export function Portada({ c }: { c: Ctx }) {
  const { d } = c;
  const inf = d.informe;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d.preparacio.dataPle ?? "");
  const dies = textDiesPle(diesFinsPle(d.preparacio.dataPle, d.generat.at));
  const sem = inf.resumExecutiu?.semafor;
  const tipusPle = inf.metadades?.tipusPle && inf.metadades.tipusPle !== "DESCONEGUT" ? `Ple ${TIPUS_PLE_LABEL[inf.metadades.tipusPle].toLowerCase()}` : null;
  const punts = ordreDelDia(d);
  const titular = inf.resumExecutiu?.titular;
  const midaTitol = d.preparacio.titol.length > 60 ? 26 : 32;
  const titularText = titular ? retalla(t(titular), 260) : undefined;
  const topOrdre = TOP_TITOL + alturaTitol(d.preparacio.titol, titularText, midaTitol) + 30;
  const espai = A4.h - BLAU_H - 26 - topOrdre - 22 - 14;
  const maxPunts = Math.max(0, Math.floor(espai / ALT_FILA));
  const visibles = punts.length > maxPunts ? punts.slice(0, Math.max(0, maxPunts - 1)) : punts;
  const nosaltres = equip(d).slice(0, 6);
  // Prioritats a sota de l'ordre del dia, si hi caben
  const usat = visibles.length ? 22 + visibles.length * ALT_FILA + (punts.length > visibles.length ? 14 : 0) + 34 : 0;
  const topPrioritats = topOrdre + usat;
  const capPrioritats = Math.floor((A4.h - BLAU_H - 26 - topPrioritats - 22) / ALT_FILA);
  const prioritats = capPrioritats >= 2 ? (inf.resumExecutiu?.prioritats ?? []).slice(0, Math.min(5, capPrioritats)) : [];
  const vots = recompteVots(inf);

  return (
    <Page size="A4" style={{ fontFamily: "Serif", color: C.tinta, backgroundColor: C.blanc }}>
      {/* Capçalera */}
      <View
        style={{
          position: "absolute",
          top: 40,
          left: MX,
          right: MX,
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "flex-end",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
          <Text
            style={{
              fontFamily: "Sans",
              fontWeight: 600,
              fontSize: 10,
              letterSpacing: 4.5,
              color: C.blau,
            }}
          >
            CLIO
          </Text>
          <Text
            style={{
              fontFamily: "Sans",
              fontSize: 7,
              color: C.gris,
              marginLeft: 12,
              marginBottom: 1,
              letterSpacing: 0.3,
            }}
          >
            {nomDocumentPreparacio(d).curt} · {t(d.municipi.nom)}
          </Text>
        </View>
        <Text style={[lbl, { color: C.blau }]}>Document intern · Confidencial</Text>
      </View>
      <View
        style={{
          position: "absolute",
          top: 58,
          left: MX,
          right: MX,
          height: 0.5,
          backgroundColor: C.tinta,
        }}
      />

      {/* Data + títol */}
      <View
        style={{
          position: "absolute",
          top: TOP_TITOL,
          left: MX,
          right: MX,
          flexDirection: "row",
        }}
      >
        <View
          style={{
            width: 150,
            borderRightWidth: 0.6,
            borderRightColor: C.filet,
            paddingRight: 16,
          }}
        >
          {m ? (
            <>
              <Text style={[lbl, { color: C.gris }]}>{DIES[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()]}</Text>
              <Text
                style={{
                  fontFamily: "Serif",
                  fontWeight: 300,
                  fontSize: 88,
                  lineHeight: 1.08,
                  color: C.blau,
                  marginTop: 2,
                  letterSpacing: -3,
                }}
              >
                {String(Number(m[3]))}
              </Text>
              <Text
                style={{
                  fontFamily: "Serif",
                  fontSize: 16,
                  color: C.tinta,
                  marginTop: 0,
                }}
              >{`${majuscula(MESOS[Number(m[2]) - 1])} ${m[1]}`}</Text>
              {dies ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    marginTop: 10,
                  }}
                >
                  <Icona nom="clock" mida={8} color={C.gris} gruix={2.2} />
                  <Text
                    style={{
                      fontFamily: "Sans",
                      fontWeight: 500,
                      fontSize: 7.6,
                      color: C.tinta2,
                      marginLeft: 4,
                    }}
                  >
                    {dies}
                  </Text>
                </View>
              ) : null}
            </>
          ) : (
            <>
              <Icona nom="calendarDays" mida={34} color={C.blauMig} gruix={1.4} />
              <Text
                style={{
                  fontFamily: "Serif",
                  fontSize: 13,
                  color: C.tinta2,
                  marginTop: 8,
                }}
              >
                Data per confirmar
              </Text>
            </>
          )}
        </View>
        <View style={{ flex: 1, paddingLeft: 20 }}>
          <Text style={[lbl, { color: C.blau, fontSize: 7.4, letterSpacing: 2.2 }]}>
            {d.preparacio.tipusSessio === "COMISSIO_INFORMATIVA" ? "Dossier de preparació de la comissió" : "Dossier de preparació del ple"}
          </Text>
          <Text
            style={{
              fontFamily: "Serif",
              fontSize: 14,
              color: C.tinta2,
              marginTop: 14,
            }}
          >
            {t(d.municipi.nom)}
          </Text>
          <Text
            style={{
              fontFamily: "Serif",
              fontWeight: 300,
              fontSize: midaTitol,
              lineHeight: 1.06,
              letterSpacing: -0.6,
              color: C.tinta,
              marginTop: 4,
            }}
          >
            {t(d.preparacio.titol)}
          </Text>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 5,
              marginTop: 12,
            }}
          >
            {d.preparacio.tipusSessio === "COMISSIO_INFORMATIVA" ? (
              <Xip to="violet" text={d.preparacio.organNom ? retalla(t(d.preparacio.organNom), 60) : "Comissió informativa"} icona="users" />
            ) : tipusPle ? (
              <Xip to="marca" text={tipusPle} icona="landmark" />
            ) : null}
            <Xip to={ESTAT_TO[d.preparacio.estat] ?? "slate"} text={ESTAT_PREPARACIO_LABEL[d.preparacio.estat]} icona="flag" />
            {sem ? <Xip to={COLOR_SEMAFOR[sem.global]} text={`Semàfor: ${SEMAFOR_LABEL[sem.global]}`} icona="zap" /> : null}
          </View>
          {titularText ? (
            <View
              style={{
                marginTop: 14,
                borderLeftWidth: 2,
                borderLeftColor: C.blau,
                paddingLeft: 10,
              }}
            >
              <Text
                style={{
                  fontFamily: "Serif",
                  fontStyle: "italic",
                  fontSize: 11.5,
                  lineHeight: 1.4,
                  color: C.tinta2,
                }}
              >
                {titularText}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Ordre del dia (prèvia) */}
      {visibles.length ? (
        <View style={{ position: "absolute", top: topOrdre, left: MX, right: MX }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              borderBottomWidth: 0.8,
              borderBottomColor: C.tinta,
              paddingBottom: 4,
            }}
          >
            <Text style={[lbl, { color: C.tinta, flex: 1 }]}>Ordre del dia</Text>
            {vots.length ? (
              <Text style={{ fontFamily: "Sans", fontSize: 7, color: C.gris }}>
                {vots
                  .filter((v) => v.vot !== "PENDENT")
                  .map((v) => `${v.n} ${VOT_CURT[v.vot].toLowerCase()}`)
                  .join("  ·  ")}
              </Text>
            ) : null}
          </View>
          {visibles.map((p, i) => {
            const mocio = p.index != null ? d.informe.punts[p.index].presentatPer : undefined;
            const g = mocio ? trobaGrup(d.grups, mocio.grupId, mocio.nom) : undefined;
            const to = p.vot ? TONS[toVot(p.vot)] : null;
            return (
              <View
                key={i}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingVertical: 3.6,
                  borderBottomWidth: 0.4,
                  borderBottomColor: C.filet2,
                }}
              >
                <Text
                  style={{
                    fontFamily: "Sans",
                    fontWeight: 600,
                    fontSize: 8,
                    color: C.blau,
                    width: 24,
                  }}
                >
                  {p.numero}
                </Text>
                <Text
                  style={{
                    fontFamily: "Serif",
                    fontSize: 9.4,
                    color: C.tinta,
                    flex: 1,
                    paddingRight: 8,
                  }}
                >
                  {retalla(t(p.titol), 78)}
                </Text>
                {g ? (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      width: 44,
                    }}
                  >
                    <View
                      style={{
                        width: 5.5,
                        height: 5.5,
                        borderRadius: 2.75,
                        backgroundColor: g.color,
                        marginRight: 3,
                      }}
                    />
                    <Text
                      style={{
                        fontFamily: "Sans",
                        fontSize: 6.8,
                        color: C.gris,
                      }}
                    >
                      {siglesGrup(g)}
                    </Text>
                  </View>
                ) : (
                  <View style={{ width: 44 }} />
                )}
                {p.vot && to ? (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      width: 70,
                      justifyContent: "flex-end",
                    }}
                  >
                    <Icona nom={ICONA_VOT[p.vot]} mida={7.5} color={to.text} gruix={2.4} />
                    <Text
                      style={{
                        fontFamily: "Sans",
                        fontWeight: 600,
                        fontSize: 6.6,
                        letterSpacing: 0.4,
                        textTransform: "uppercase",
                        color: to.text,
                        marginLeft: 3,
                      }}
                    >
                      {VOT_CURT[p.vot]}
                    </Text>
                  </View>
                ) : p.index != null ? (
                  <Text
                    style={{
                      fontFamily: "Sans",
                      fontSize: 6.6,
                      letterSpacing: 0.4,
                      textTransform: "uppercase",
                      color: C.gris2,
                      width: 70,
                      textAlign: "right",
                    }}
                  >
                    Sense votació
                  </Text>
                ) : null}
              </View>
            );
          })}
          {punts.length > visibles.length ? (
            <Text
              style={{
                fontFamily: "Sans",
                fontSize: 7,
                color: C.gris,
                marginTop: 4,
              }}
            >{`I ${punts.length - visibles.length} punts més (vegeu la part II).`}</Text>
          ) : null}
        </View>
      ) : null}

      {/* Prioritats (si queda espai) */}
      {prioritats.length ? (
        <View
          style={{
            position: "absolute",
            top: topPrioritats,
            left: MX,
            right: MX,
          }}
        >
          <View
            style={{
              borderBottomWidth: 0.8,
              borderBottomColor: C.tinta,
              paddingBottom: 4,
            }}
          >
            <Text style={[lbl, { color: C.tinta }]}>Prioritats del grup</Text>
          </View>
          {prioritats.map((x, i) => (
            <View
              key={i}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingVertical: 3.6,
                borderBottomWidth: 0.4,
                borderBottomColor: C.filet2,
              }}
            >
              <Text
                style={{
                  fontFamily: "Sans",
                  fontWeight: 600,
                  fontSize: 8,
                  color: C.blauMig,
                  width: 24,
                }}
              >
                {String(i + 1).padStart(2, "0")}
              </Text>
              <Text
                style={{
                  fontFamily: "Serif",
                  fontSize: 9.4,
                  color: C.tinta,
                  flex: 1,
                }}
              >
                {retalla(t(x.titol), 96)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Bloc blau: equip i traçabilitat */}
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: BLAU_H,
          backgroundColor: C.blau,
          paddingHorizontal: MX,
          paddingTop: 26,
        }}
      >
        <View style={{ flexDirection: "row" }}>
          <View style={{ flex: 1.25, paddingRight: 20 }}>
            <Text style={[lbl, { color: C.blauMig }]}>{nosaltres.length ? (d.preparacio.tipusSessio === "COMISSIO_INFORMATIVA" ? "El nostre equip" : "El nostre equip al ple") : "Equip"}</Text>
            {nosaltres.length ? (
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  marginTop: 10,
                }}
              >
                {nosaltres.map((r) => {
                  const g = trobaGrup(d.grups, r.grupId);
                  return (
                    <View
                      key={r.id}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        width: "50%",
                        marginBottom: 9,
                        paddingRight: 8,
                      }}
                    >
                      <Retrat r={r} color={g?.color ?? C.blauMig} />
                      <View style={{ marginLeft: 7, flex: 1 }}>
                        <Text
                          style={{
                            fontFamily: "Serif",
                            fontSize: 9.4,
                            color: C.blanc,
                          }}
                        >
                          {t(r.nom)}
                        </Text>
                        <Text
                          style={{
                            fontFamily: "Sans",
                            fontSize: 6.6,
                            color: C.blauMig,
                            marginTop: 1,
                          }}
                        >
                          {t(r.carrec || r.rol)}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : (
              <Text
                style={{
                  fontFamily: "Serif",
                  fontSize: 9.4,
                  color: C.blanc,
                  marginTop: 10,
                }}
              >
                Encara no hi ha cap regidor marcat com a propi a Clio.
              </Text>
            )}
          </View>
          <View
            style={{
              flex: 1,
              borderLeftWidth: 0.5,
              borderLeftColor: "#3f6f9c",
              paddingLeft: 16,
            }}
          >
            <Text style={[lbl, { color: C.blauMig }]}>Informe</Text>
            <Text
              style={{
                fontFamily: "Serif",
                fontSize: 9.4,
                color: C.blanc,
                marginTop: 10,
                lineHeight: 1.4,
              }}
            >
              {`Versió ${d.versio.numero} de ${d.versio.total}, ${d.versio.origen === "MCP" ? "enviada per una IA externa" : "generada a Clio"}`}
            </Text>
            <Text
              style={{
                fontFamily: "Sans",
                fontSize: 7,
                color: C.blauMig,
                marginTop: 3,
                lineHeight: 1.45,
              }}
            >
              {`${dataHora(d.versio.createdAt)}${d.versio.model ? ` · ${d.versio.model.split("/").pop()}` : ""}`}
            </Text>
          </View>
        </View>
        <View
          style={{
            position: "absolute",
            left: MX,
            right: MX,
            bottom: 26,
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "flex-end",
            borderTopWidth: 0.5,
            borderTopColor: "#3f6f9c",
            paddingTop: 7,
          }}
        >
          <View style={{ width: 360 }}>
            <Text
              style={{
                fontFamily: "Sans",
                fontSize: 6.6,
                color: C.blauMig,
                lineHeight: 1.5,
              }}
            >{`Document generat ${d.generat.per ? `per ${t(d.generat.per)} ` : ""}el ${dataHora(d.generat.at)}.`}</Text>
            <Text
              style={{
                fontFamily: "Sans",
                fontSize: 6.6,
                color: C.blauMig,
                lineHeight: 1.5,
              }}
            >
              Ús exclusiu intern. Contingut elaborat amb IA: cal revisar-lo abans de fer-lo servir públicament.
            </Text>
          </View>
          <Text
            style={{
              fontFamily: "Sans",
              fontWeight: 600,
              fontSize: 7,
              letterSpacing: 3.2,
              color: C.blanc,
            }}
          >
            CLIO
          </Text>
        </View>
      </View>
    </Page>
  );
}
