/**
 * Dades del visor d'una sessió (vídeo + ordre del dia amb minuts +
 * transcripció per orador). NOMÉS servidor. Contracte a
 * lib/parlament-ple-visor-contracte.ts; API a
 * /api/parlament/espais/[slug]/sessions/[id]/visor.
 */

import type { EspaiParlamentari } from "@prisma/client";
import { prisma } from "./prisma";
import { extractesPerTram } from "./parlament-contingut-server";
import { alineaTorns, clauNomPersona, dataLocalIso, trobaGrup, trobaPerNom, urlCanalVideo } from "./parlament-sessions-core";
import {
  PLE_VISOR_VERSIO, type PleVisorDTO, type VisorFontVideo, type VisorGrup, type VisorOrador, type VisorPunt, type VisorSegment, type VisorTorn,
} from "./parlament-ple-visor-contracte";

type PuntVideoJson = { podId: string; fragmentId: string; titol: string; numTram: string | null; iniciSeg: number; fiSeg: number | null; hora: string | null };

const TRAM_LINIA = /^\d{3}-\d{5}\/\d{2}$/;
const esGovern = (g: string | null) => !!g && /^(Departament|Govern|Presid[eè]ncia de la Generalitat|Vicepresid)/i.test(g);

function restaRellotge(hora: string | null, segons: number): string | null {
  const m = (hora ?? "").match(/^(\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  let t = parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10) - segons;
  if (t < 0) t += 86400;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(t / 3600))}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}`;
}

function rellotge(base: string | null, segons: number): string | null {
  return base ? restaRellotge(base, -segons) : null;
}

export async function carregaPleVisor(espai: EspaiParlamentari, sessioId: string): Promise<PleVisorDTO | null> {
  const s = await prisma.parlamentSessio.findFirst({
    where: { id: sessioId, espaiId: espai.id },
    include: {
      punts: { orderBy: { ordre: "asc" } },
      acords: { orderBy: { ordre: "asc" } },
      videos: { orderBy: { data: "asc" }, include: { intervencions: { orderBy: { ordre: "asc" } } } },
      torns: { orderBy: [{ document: "asc" }, { ordre: "asc" }] },
    },
  });
  if (!s) return null;
  const legislatura = s.legislatura;
  const [diputats, grups, mesa] = await Promise.all([
    prisma.parlamentDiputat.findMany({
      where: { espaiId: espai.id, legislatura },
      select: { id: true, codi: true, nomComplet: true, foto: true, propi: true, grup: { select: { codi: true, sigles: true, nom: true, color: true, propi: true } } },
    }),
    prisma.parlamentGrup.findMany({ where: { espaiId: espai.id, legislatura }, select: { codi: true, nom: true, sigles: true, color: true, propi: true } }),
    prisma.parlamentOrganMembre.findMany({ where: { actiu: true, organ: { espaiId: espai.id, legislatura, codi: "53" } }, select: { diputatCodi: true, carrecText: true } }),
  ]);
  const perCodi = new Map(diputats.map((d) => [d.codi, d]));
  const grupVisor = (g: { codi: string; sigles: string | null; nom: string; color: string | null; propi: boolean } | null | undefined): VisorGrup | null =>
    g ? { codi: g.codi, sigles: g.sigles ?? g.nom, nom: g.nom, color: g.color, propi: g.propi } : null;

  // ── Oradors ──
  const oradors = new Map<string, VisorOrador>();
  const orador = (nom: string, grupText: string | null, codi: string | null): string => {
    const clau = clauNomPersona(nom) || nom;
    if (oradors.has(clau)) return clau;
    const d = (codi ? perCodi.get(codi) : undefined) ?? trobaPerNom(nom, diputats) ?? undefined;
    const govern = esGovern(grupText);
    const presidencia = /^Mesa del Parlament$/i.test(grupText ?? "");
    const carrecMesa = d ? mesa.find((m) => m.diputatCodi === d.codi)?.carrecText ?? null : null;
    const g = grupVisor(d?.grup) ?? (govern || presidencia ? null : grupVisor(trobaGrup(grupText, grups) ? { ...trobaGrup(grupText, grups)! } : null));
    oradors.set(clau, {
      clau,
      nom: d?.nomComplet ?? nom,
      diputatId: d?.id ?? null,
      diputatCodi: d?.codi ?? null,
      foto: d?.foto ?? null,
      grup: g,
      carrec: presidencia ? carrecMesa ?? "Mesa del Parlament" : govern ? grupText : carrecMesa,
      rol: presidencia ? "PRESIDENCIA" : govern ? "GOVERN" : d ? "DIPUTAT" : "ALTRE",
      propi: !!d?.propi,
    });
    return clau;
  };

  // ── Fonts (fragments) i segments ──
  const videos = s.videos.filter((v) => !v.signes || !s.videos.some((x) => !x.signes && Math.abs(x.data.getTime() - v.data.getTime()) < 3_600_000));
  const fonts: VisorFontVideo[] = [];
  const segments: VisorSegment[] = [];
  const fontPerFragment = new Map<string, string>();
  for (const v of videos) {
    const perUrl = new Map<string, VisorFontVideo>();
    for (const it of v.intervencions) {
      const url = it.urlHls ?? v.urlHls;
      const k = it.fragmentId ?? url ?? v.id;
      let f = perUrl.get(k);
      if (!f) {
        f = {
          id: it.fragmentId ? `f${it.fragmentId}` : `v${v.videoId}-${perUrl.size}`,
          videoId: v.videoId,
          agrupacio: v.agrupacio,
          titol: v.titol,
          tipus: "hls",
          url,
          urlAudio: v.urlAudio,
          urlCanal: urlCanalVideo(v.videoId, v.agrupacio),
          horaInici: restaRellotge(it.inici, it.offsetSeg),
          offsetIniciSeg: it.offsetSeg,
          duradaSeg: null,
          dia: dataLocalIso(v.data),
          signes: v.signes,
        };
        perUrl.set(k, f);
        fonts.push(f);
        if (it.fragmentId) fontPerFragment.set(it.fragmentId, f.id);
      }
      const fi = it.fiSeg ?? it.offsetSeg + (it.duradaSeg ?? 0);
      f.duradaSeg = Math.max(f.duradaSeg ?? 0, fi);
      segments.push({
        // Estable entre sincronitzacions: identificador de l'estrat del Canal
        id: `e${it.estratId}`,
        fontId: f.id,
        iniciSeg: it.offsetSeg,
        fiSeg: fi,
        inici: it.inici,
        tipus: it.tipus,
        orador: orador(it.orador, it.grup, it.diputatCodi),
        punt: null,
        text: null,
        torns: [],
      });
    }
    if (v.intervencions.length === 0) {
      // Vídeo sense intervencions indexades: font igualment reproduïble
      const f: VisorFontVideo = {
        id: `v${v.videoId}`, videoId: v.videoId, agrupacio: v.agrupacio, titol: v.titol, tipus: "hls", url: v.urlHls, urlAudio: v.urlAudio,
        urlCanal: urlCanalVideo(v.videoId, v.agrupacio), horaInici: null, offsetIniciSeg: 0, duradaSeg: v.duradaSeg, dia: dataLocalIso(v.data), signes: v.signes,
      };
      fonts.push(f);
    }
  }

  // ── Torns de la transcripció i alineació ──
  const torns: VisorTorn[] = [];
  let tramActual: string | null = null;
  let docActual: string | null = null;
  for (const t of s.torns) {
    if (t.document !== docActual) {
      docActual = t.document;
      tramActual = null;
    }
    const linies = t.text.split("\n");
    const net: string[] = [];
    let tramTorn = tramActual;
    for (let i = 0; i < linies.length; i++) {
      if (TRAM_LINIA.test(linies[i].trim())) {
        // La línia anterior és el títol del punt: es treu del text
        if (net.length && !/[.!?»]$/.test(net[net.length - 1])) net.pop();
        tramActual = linies[i].trim();
        if (net.length === 0) tramTorn = tramActual;
        continue;
      }
      net.push(linies[i]);
    }
    const nomTorn = t.nom ?? (t.carrec && /^president[a]?$/.test(t.carrec) ? null : t.orador);
    torns.push({
      index: torns.length,
      encapcalament: t.orador,
      orador: nomTorn ? orador(nomTorn, null, t.diputatCodi) : null,
      text: net.join("\n").trim(),
      pagina: t.pagina,
      document: t.pagina ? `${t.document}#page=${t.pagina}` : t.document,
      font: t.font === "DSPC" ? "DSPC" : "TRANSCRIPCIO",
      segment: null,
      numTram: tramTorn,
    });
  }
  // Els torns sense nom de la presidència s'atribueixen al president de la Mesa quan casen amb el vídeo
  const intervencions = segments.map((sg) => ({ orador: oradors.get(sg.orador)?.nom ?? sg.orador, grup: oradors.get(sg.orador)?.rol === "PRESIDENCIA" ? "Mesa del Parlament" : null }));
  const alineacio = alineaTorns(intervencions, s.torns.map((t) => ({ nom: t.nom, orador: t.orador, carrec: t.carrec })));
  alineacio.forEach((idx, i) => {
    if (idx === null) return;
    segments[i].torns.push(idx);
    torns[idx].segment = segments[i].id;
  });
  // Torns següents no alineats del mateix orador (continuacions) s'afegeixen al segment
  for (let i = 0; i < segments.length; i++) {
    const idx = alineacio[i];
    if (idx === null) continue;
    const seguent = alineacio.slice(i + 1).find((x) => x !== null) ?? torns.length;
    for (let x = idx + 1; x < seguent; x++) {
      if (torns[x].segment === null && torns[x].orador === torns[idx].orador) {
        segments[i].torns.push(x);
        torns[x].segment = segments[i].id;
      }
    }
    segments[i].text = segments[i].torns.map((x) => torns[x].text).join("\n\n") || null;
  }

  // ── Punts amb temps ──
  const acordPerTram = new Map(s.acords.filter((a) => a.numTram).map((a) => [a.numTram!, a]));
  const votacions = (Array.isArray(s.votacions) ? s.votacions : []) as Array<{ numTram: string | null; resultat: string; favor: number | null; contra: number | null; abstencio: number | null }>;
  const resultatDe = (trams: string[]) => {
    for (const t of trams) {
      const a = acordPerTram.get(t);
      if (a) return { resultat: a.resultat, vots: a.votsFavor !== null || a.votsContra !== null ? { favor: a.votsFavor, contra: a.votsContra, abstencio: a.votsAbstencio } : null };
      const v = votacions.find((x) => x.numTram === t);
      if (v) return { resultat: v.resultat, vots: { favor: v.favor, contra: v.contra, abstencio: v.abstencio } };
    }
    return { resultat: null, vots: null };
  };
  const pods: PuntVideoJson[] = videos.flatMap((v) => (Array.isArray(v.puntsVideo) ? (v.puntsVideo as unknown as PuntVideoJson[]) : []));
  const punts: VisorPunt[] = [];
  const usatsOrdre = new Set<number>();
  for (const p of pods) {
    const fontId = fontPerFragment.get(p.fragmentId) ?? null;
    const od = s.punts.find((x) => p.numTram && x.numTrams.includes(p.numTram));
    if (od) usatsOrdre.add(od.ordre);
    const trams = od?.numTrams ?? (p.numTram ? [p.numTram] : []);
    punts.push({
      index: punts.length,
      ordre: od?.ordre ?? null,
      titol: od?.titol ?? p.titol,
      numTrams: trams,
      tramit: od?.tramit ?? null,
      proponents: od?.proponents ?? null,
      ...resultatDe(trams),
      fontId,
      iniciSeg: fontId ? p.iniciSeg : null,
      fiSeg: fontId ? p.fiSeg : null,
      hora: p.hora,
      origenTemps: fontId ? "CANAL" : null,
    });
  }
  // Punts de l'ordre del dia (o acords, si no n'hi ha) que el Canal no ha indexat
  const base = s.punts.length
    ? s.punts.map((p) => ({ ordre: p.ordre, titol: p.titol, numTrams: p.numTrams, tramit: p.tramit, proponents: p.proponents }))
    : pods.length
      ? []
      : s.acords.map((a) => ({ ordre: a.ordre, titol: a.titol, numTrams: a.numTram ? [a.numTram] : [], tramit: null, proponents: null }));
  for (const p of base) {
    if (usatsOrdre.has(p.ordre)) continue;
    // Inferència: primer segment alineat amb un torn d'aquest tram
    let fontId: string | null = null;
    let iniciSeg: number | null = null;
    const torn = torns.find((t) => t.numTram && p.numTrams.includes(t.numTram) && t.segment);
    if (torn) {
      const sg = segments.find((x) => x.id === torn.segment)!;
      fontId = sg.fontId;
      iniciSeg = sg.iniciSeg;
    }
    punts.push({
      index: punts.length,
      ordre: p.ordre,
      titol: p.titol,
      numTrams: p.numTrams,
      tramit: p.tramit,
      proponents: p.proponents,
      ...resultatDe(p.numTrams),
      fontId,
      iniciSeg,
      fiSeg: null,
      hora: fontId && iniciSeg !== null ? rellotge(fonts.find((f) => f.id === fontId)?.horaInici ?? null, iniciSeg)?.slice(0, 5) ?? null : null,
      origenTemps: fontId ? "INFERIT" : null,
    });
  }
  // Cos de la iniciativa de cada punt (desat per la font «documents»)
  const cossos = await extractesPerTram(espai.id, punts.flatMap((p) => p.numTrams)).catch(() => new Map<string, { extracte: string | null; cos: string | null }>());
  for (const p of punts) {
    const c = p.numTrams.map((t) => cossos.get(t)).find((x) => x?.cos || x?.extracte);
    const cos = c?.cos ?? c?.extracte;
    if (cos) p.cos = cos;
  }
  // Ordena: amb temps (per font i inici), després la resta per ordre
  const ordreFont = new Map(fonts.map((f, i) => [f.id, i]));
  punts.sort((a, b) => {
    if (a.fontId && b.fontId) return (ordreFont.get(a.fontId)! - ordreFont.get(b.fontId)!) || (a.iniciSeg ?? 0) - (b.iniciSeg ?? 0);
    if (a.fontId) return -1;
    if (b.fontId) return 1;
    return (a.ordre ?? 0) - (b.ordre ?? 0);
  });
  punts.forEach((p, i) => (p.index = i));
  // Fi inferit: inici del punt següent de la mateixa font
  punts.forEach((p, i) => {
    if (p.fontId && p.fiSeg === null) {
      const seg = punts.slice(i + 1).find((x) => x.fontId === p.fontId && x.iniciSeg !== null);
      p.fiSeg = seg?.iniciSeg ?? null;
    }
  });
  // Segment → punt (per rang de temps)
  for (const sg of segments) {
    const p = punts.find((x) => x.fontId === sg.fontId && x.iniciSeg !== null && sg.iniciSeg >= x.iniciSeg - 2 && (x.fiSeg === null || sg.iniciSeg < x.fiSeg));
    sg.punt = p ? p.index : null;
  }

  const documents = Array.from(new Map(s.torns.map((t) => [t.document, { url: t.document, font: t.font === "DSPC" ? ("DSPC" as const) : ("TRANSCRIPCIO" as const) }])).values()).map((d) => ({
    ...d,
    titol: ((Array.isArray(s.transcripcions) ? s.transcripcions : []) as Array<{ url: string; titol?: string; part?: string }>).find((x) => x.url === d.url)?.titol ?? (d.font === "DSPC" ? "Diari de Sessions" : "Transcripció"),
  }));

  const llistaOradors = Array.from(oradors.values());
  return {
    versio: PLE_VISOR_VERSIO,
    sessio: {
      id: s.id,
      organCodi: s.organCodi,
      organNom: s.organNom,
      numSessio: s.numSessio,
      data: s.data.toISOString(),
      dia: dataLocalIso(s.data),
      hora: s.hora,
      estat: s.estat,
      caracter: s.caracter,
      lloc: s.lloc,
    },
    fonts,
    punts,
    segments,
    oradors: llistaOradors,
    torns,
    documents,
    cobertura: {
      video: fonts.some((f) => !!f.url),
      segments: segments.length,
      segmentsAmbDiputat: segments.filter((x) => !!oradors.get(x.orador)?.diputatId).length,
      punts: punts.length,
      puntsAmbTemps: punts.filter((p) => p.fontId).length,
      torns: torns.length,
      segmentsAmbText: segments.filter((x) => x.text).length,
      fontText: documents[0]?.font ?? null,
    },
  };
}
