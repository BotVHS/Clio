/**
 * Contingut educatiu estàtic sobre les diputacions catalanes.
 * Objectiu: que algú que no sap què és una diputació ni què fa ho entengui
 * en 30 segons de lectura. Fets verificats (elecció indirecta, nombre de
 * diputats) — vegeu comentaris amb font.
 */

export const QUE_ES_UNA_DIPUTACIO = {
  titol: "Què és una diputació?",
  resum:
    "Una diputació és el govern de tots els municipis d'una província. A Catalunya n'hi ha 4 " +
    "(Barcelona, Girona, Lleida i Tarragona) i la seva feina principal és ajudar els ajuntaments " +
    "petits — la majoria de municipis catalans tenen menys de 5.000 habitants i no poden pagar-se " +
    "tots els serveis tècnics, jurídics o econòmics que necessiten. La diputació els els dona.",
  punts: [
    {
      titol: "Com s'elegeixen els diputats?",
      text:
        "No es voten directament a les urnes. Quan hi ha eleccions municipals, els regidors escollits " +
        "a cada municipi trien entre ells qui serà diputat provincial, repartit per \"partits judicials\" " +
        "(agrupacions de municipis) i proporcionalment als vots que cada partit va treure en aquell " +
        "territori (mètode D'Hondt). És a dir: és una elecció de segon grau, feta pels regidors, no " +
        "pels ciutadans directament.",
    },
    {
      titol: "Qui la governa?",
      text:
        "El Ple (tots els diputats) és l'òrgan màxim i tria un President o Presidenta d'entre ells. " +
        "El dia a dia el porta la Junta de Govern (un grup reduït de diputats amb dedicació " +
        "exclusiva). Els diputats es reparteixen \"àrees delegades\" (cultura, carreteres, benestar " +
        "social...) igual que un ajuntament té regidories.",
    },
    {
      titol: "A què es dedica el pressupost?",
      text:
        "Sobretot a: (1) assistència tècnica, jurídica i econòmica als ajuntaments petits; (2) xarxa " +
        "de carreteres provincials; (3) biblioteques, arxius i equipaments culturals compartits; " +
        "(4) benestar social i cooperació local; (5) subvencions directes als municipis per obres i " +
        "serveis que no es podrien pagar sols.",
    },
    {
      titol: "D'on surten els diners?",
      text:
        "Principalment de transferències de l'Estat (participació en tributs estatals) i de la " +
        "Generalitat, més alguna taxa pròpia i fons europeus. Les diputacions no cobren impostos " +
        "directament als ciutadans — per això el seu pressupost depèn molt de qui governa a Madrid " +
        "i a la Generalitat.",
    },
  ],
  font: "Sistema electoral de les diputacions provincials — regulat per la LOREG i la Llei municipal de Catalunya.",
};

export interface DiputacioFetXifra {
  label: string;
  valor: string;
}

/** Xifres fixes de context (no depenen de sincronització) per diputació. */
export const XIFRES_DIPUTACIO: Record<string, DiputacioFetXifra[]> = {
  barcelona: [
    { label: "Diputats", valor: "51" },
    { label: "Municipis", valor: "311" },
    { label: "Partits judicials", valor: "14" },
  ],
  girona: [
    { label: "Diputats", valor: "27" },
    { label: "Municipis", valor: "221" },
    { label: "Partits judicials", valor: "6" },
  ],
  lleida: [
    { label: "Diputats", valor: "25" },
    { label: "Municipis", valor: "231" },
    { label: "Partits judicials", valor: "5" },
  ],
  tarragona: [
    { label: "Diputats", valor: "27" },
    { label: "Municipis", valor: "183" },
    { label: "Partits judicials", valor: "6" },
  ],
};
