/**
 * Dossier d'una sessió per a l'anàlisi IA. NOMÉS servidor. Part pura i
 * prioritat de fonts a lib/parlament-plens-dossier.ts.
 */

import type { EspaiParlamentari } from "@prisma/client";
import { prisma } from "./prisma";
import { carregaPleVisor } from "./parlament-ple-visor-server";
import { construeixDossier, type Dossier } from "./parlament-plens-dossier";

/** Dossier de la sessió (transcripció pròpia si n'hi ha; si no, l'oficial marcada). null si no existeix. */
export async function carregaDossier(espai: EspaiParlamentari, sessioId: string): Promise<Dossier | null> {
  // Per defecte el visor ja fa servir la transcripció pròpia de cada vídeo que en té
  const visor = await carregaPleVisor(espai, sessioId);
  if (!visor) return null;
  const s = await prisma.parlamentSessio.findUnique({
    where: { id: sessioId },
    select: {
      legislatura: true, data: true,
      acords: { orderBy: { ordre: "asc" }, select: { ordre: true, titol: true, numTram: true, text: true, resultat: true, votsGrups: true } },
      punts: { select: { numTrams: true } },
    },
  });
  if (!s) return null;
  const trams = Array.from(new Set([...s.punts.flatMap((p) => p.numTrams), ...s.acords.map((a) => a.numTram).filter((x): x is string => !!x)]));
  const [grups, iniciatives, compromisos] = await Promise.all([
    prisma.parlamentGrup.findMany({ where: { espaiId: espai.id, legislatura: s.legislatura }, select: { codi: true, nom: true, sigles: true, propi: true, govern: true }, orderBy: { nom: "asc" } }),
    trams.length
      ? prisma.parlamentIniciativa.findMany({
          where: { espaiId: espai.id, numTram: { in: trams } },
          select: { numTram: true, titol: true, tipologiaNom: true, proponents: true, estat: true, proponentsGrups: true },
        })
      : Promise.resolve([]),
    prisma.parlamentCompromis.findMany({
      where: { espaiId: espai.id, estat: { in: ["PENDENT_VERIFICACIO", "EN_CURS"] }, sessio: { data: { lt: s.data } } },
      orderBy: { numero: "desc" },
      take: 60,
      select: { id: true, numero: true, text: true, autorNom: true, carrec: true, estat: true, dataPrevista: true, sessio: { select: { data: true } } },
    }),
  ]);
  const propi = new Set(grups.filter((g) => g.propi).map((g) => g.codi));
  return construeixDossier(visor, {
    grups,
    acords: s.acords.map((a) => ({ ...a, text: a.text, votsGrups: a.votsGrups })),
    iniciatives: iniciatives.map((i) => ({ numTram: i.numTram, titol: i.titol, tipologiaNom: i.tipologiaNom, proponents: i.proponents, estat: String(i.estat), propia: i.proponentsGrups.some((g) => propi.has(g)) })),
    compromisosPrevis: compromisos.map((c) => ({
      id: c.id, numero: c.numero, text: c.text, autor: [c.autorNom, c.carrec].filter(Boolean).join(", ") || null, estat: c.estat,
      dataPrevista: c.dataPrevista?.toISOString().slice(0, 10) ?? null, data: c.sessio.data.toISOString().slice(0, 10),
    })),
  });
}
