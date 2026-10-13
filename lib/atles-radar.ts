/**
 * Atles — radar d'oportunitat (P2): puntuació 0-100 per municipi per decidir on
 * presentar-se. És un indicador TERRITORIAL AGREGAT: combina població, vot de
 * referència, implantació als municipis veïns, militància agregada i presència
 * pròpia; mai no fa servir dades individuals ni perfila persones (RGPD).
 * Pesos i radi configurables (paràmetres "radar.pesos" i "radar.radiKm"). PUR.
 */

export interface EntradaRadar {
  ambitId: string;
  poblacio: number | null;
  /** % de vot de referència (0-100) o null */
  pctVot: number | null;
  /** Ordre de l'estat d'implantació i ordre màxim de l'escala */
  estatOrdre: number;
  /** Militància agregada (afiliats + joves) */
  militancia: number;
  /** Centroide en unitats del mapa */
  c: [number, number] | null;
}

export interface PesosRadar {
  poblacio: number;
  vot: number;
  veins: number;
  militancia: number;
  presencia: number;
}

export interface FactorsRadar {
  poblacio: number;
  vot: number;
  veins: number;
  militancia: number;
  presencia: number;
}

export interface ResultatRadar {
  ambitId: string;
  puntuacio: number;
  factors: FactorsRadar;
  /** Municipis veïns (dins el radi) amb implantació forta */
  veinsForts: number;
}

export interface OpcionsRadar {
  pesos: PesosRadar;
  radiKm: number;
  kmPerUnitat: number;
  ordreMax: number;
  /** Ordre a partir del qual un veí compta com a "fort" (per defecte, la meitat de l'escala) */
  ordreFort?: number;
  /** % de vot que es considera saturat (100 %) */
  pctSaturat?: number;
  /** Militants per 1.000 hab. que es consideren saturats */
  militanciaSaturada?: number;
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));

export function calculaRadar(entrades: ReadonlyArray<EntradaRadar>, o: OpcionsRadar): ResultatRadar[] {
  const maxPob = Math.max(1, ...entrades.map((e) => e.poblacio ?? 0));
  const ordreFort = o.ordreFort ?? Math.ceil(o.ordreMax / 2);
  const pctSat = o.pctSaturat ?? 15;
  const milSat = o.militanciaSaturada ?? 5;
  const radiU = o.radiKm / Math.max(1e-9, o.kmPerUnitat);
  const forts = entrades.filter((e) => e.estatOrdre >= ordreFort && e.c);
  const sumaPesos = Object.values(o.pesos).reduce((s, x) => s + Math.max(0, x), 0) || 1;
  return entrades.map((e) => {
    let veinsForts = 0;
    if (e.c) {
      for (const f of forts) {
        if (f.ambitId === e.ambitId || !f.c) continue;
        if (Math.hypot(f.c[0] - e.c[0], f.c[1] - e.c[1]) <= radiU) veinsForts++;
      }
    }
    const pob = e.poblacio ?? 0;
    const factors: FactorsRadar = {
      poblacio: pob > 0 ? clamp(Math.log10(pob) / Math.log10(maxPob)) : 0,
      vot: e.pctVot == null ? 0 : clamp(e.pctVot / pctSat),
      veins: clamp(veinsForts / 5),
      militancia: pob > 0 ? clamp(((e.militancia * 1000) / pob) / milSat) : 0,
      presencia: o.ordreMax > 0 ? clamp(e.estatOrdre / o.ordreMax) : 0,
    };
    const puntuacio = Math.round(
      ((factors.poblacio * Math.max(0, o.pesos.poblacio) +
        factors.vot * Math.max(0, o.pesos.vot) +
        factors.veins * Math.max(0, o.pesos.veins) +
        factors.militancia * Math.max(0, o.pesos.militancia) +
        factors.presencia * Math.max(0, o.pesos.presencia)) /
        sumaPesos) *
        100
    );
    const r2 = (x: number) => Math.round(x * 100) / 100;
    return {
      ambitId: e.ambitId,
      puntuacio,
      factors: { poblacio: r2(factors.poblacio), vot: r2(factors.vot), veins: r2(factors.veins), militancia: r2(factors.militancia), presencia: r2(factors.presencia) },
      veinsForts,
    };
  });
}
