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
  CLAU_PRESIDENCIA, clauTorn, llegeixAtribucio, llegeixCorreccions, nomParlantIa, tornsPerVisor, type TranscripcioIa,
} from "./parlament-transcripcio-ia-core";
import { entradaTranscripcio, fontPrincipalVideo } from "./parlament-transcripcio-revisio-core";
import { fitxersLocals } from "./parlament-videos-descarrega";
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

function tornsFontCobertura(fonts: VisorFontVideo[]): "CANAL" | "WHISPERX" | "WHISPERX_QWEN" | "MIXT" | null {
  const set = new Set(fonts.map((f) => f.tornsFont).filter((x): x is "CANAL" | "WHISPERX" | "WHISPERX_QWEN" => !!x));
  return set.size > 1 ? "MIXT" : set.size === 1 ? Array.from(set)[0] : null;
}

/**
 * `oficial`: «Mostra la transcripció oficial» (intervencions del Canal i torns
 * del DSPC/transcripció del Parlament). Per defecte, els vídeos amb
 * transcripció pròpia completada en fan servir els segments (WhisperX / Qwen).
 */
export async function carregaPleVisor(espai: EspaiParlamentari, sessioId: string, opts: { oficial?: boolean } = {}): Promise<PleVisorDTO | null> {
  const oficial = !!opts.oficial;
  const s = await prisma.parlamentSessio.findFirst({
    where: { id: sessioId, espaiId: espai.id },
    include: {
      punts: { orderBy: { ordre: "asc" } },
      acords: { orderBy: { ordre: "asc" } },
      videos: {
        orderBy: { data: "asc" },
        include: {
          intervencions: { orderBy: { ordre: "asc" } },
          transcripcioIa: {
            select: { id: true, estat: true, progres: true, fase: true, error: true, model: true, completatAt: true, transcripcio: true, atribucio: true, parlantsManual: true, revisio: true, revisioVersio: true, revisioEstat: true },
          },
        },
      },
      torns: { orderBy: [{ document: "asc" }, { ordre: "asc" }] },
    },
  });
  if (!s) return null;
  const legislatura = s.legislatura;
  const [diputats, grups, membresOrgans] = await Promise.all([
    prisma.parlamentDiputat.findMany({
      where: { espaiId: espai.id, legislatura },
      select: { id: true, codi: true, nomComplet: true, foto: true, propi: true, grup: { select: { codi: true, sigles: true, nom: true, color: true, propi: true } } },
    }),
    prisma.parlamentGrup.findMany({ where: { espaiId: espai.id, legislatura }, select: { codi: true, nom: true, sigles: true, color: true, propi: true } }),
    prisma.parlamentOrganMembre.findMany({
      where: { actiu: true, organ: { espaiId: espai.id, legislatura, codi: { in: Array.from(new Set(["53", s.organCodi])) } } },
      select: { diputatCodi: true, carrecText: true, carrec: true, nom: true, organ: { select: { codi: true } } },
    }),
  ]);
  const mesa = membresOrgans.filter((m) => m.organ.codi === "53");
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
  /** Vídeos amb la transcripció pròpia com a font dels segments → font del vídeo */
  const ambIa: Array<{ v: (typeof videos)[number]; f: VisorFontVideo }> = [];
  for (const v of videos) {
    const perUrl = new Map<string, VisorFontVideo>();
    const iaCompletada = v.transcripcioIa?.estat === "COMPLETAT" && !!v.transcripcioIa.transcripcio;
    const principal = fontPrincipalVideo({ iaCompletada, nIntervencionsCanal: v.intervencions.length }, oficial);
    for (const it of principal === "CANAL" ? v.intervencions : []) {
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
    if (principal !== "CANAL") {
      // Transcripció pròpia o vídeo sense intervencions indexades: font del vídeo sencer
      const f: VisorFontVideo = {
        id: `v${v.videoId}`, videoId: v.videoId, agrupacio: v.agrupacio, titol: v.titol, tipus: "hls", url: v.urlHls, urlAudio: v.urlAudio,
        urlCanal: urlCanalVideo(v.videoId, v.agrupacio), horaInici: null, offsetIniciSeg: 0, duradaSeg: v.duradaSeg, dia: dataLocalIso(v.data), signes: v.signes,
      };
      fonts.push(f);
      if (principal === "IA") {
        f.tornsFont = (v.transcripcioIa?.revisioVersio ?? 0) > 0 ? "WHISPERX_QWEN" : "WHISPERX";
        ambIa.push({ v, f });
        // Punts del Canal d'un sol fragment: el fragment és el vídeo sencer
        const frags = new Set((Array.isArray(v.puntsVideo) ? (v.puntsVideo as unknown as PuntVideoJson[]) : []).map((p) => p.fragmentId));
        if (frags.size === 1) fontPerFragment.set(Array.from(frags)[0], f.id);
      }
    } else {
      for (const f of Array.from(perUrl.values())) f.tornsFont = "CANAL";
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

  // ── Segments de la transcripció amb IA (vídeos sense estrats del Canal) ──
  if (ambIa.length) {
    const persones = diputats.map((d) => ({ codi: d.codi, nomComplet: d.nomComplet }));
    const organPres = s.organCodi === "46" ? "53" : s.organCodi;
    const pres = membresOrgans.find((m) => m.organ.codi === organPres && m.carrec === "PRESIDENT");
    const presidencia = pres ? { codi: pres.diputatCodi, nomComplet: perCodi.get(pres.diputatCodi)?.nomComplet ?? pres.nom } : null;
    const indexTorn = new Map(s.torns.map((t, i) => [t.id, i]));
    const oficials = new Map(
      s.torns.map((t) => {
        const clau = clauTorn({ id: t.id, orador: t.orador, nom: t.nom, carrec: t.carrec, diputatCodi: t.diputatCodi, text: "" }, persones, presidencia);
        const codi = clau === CLAU_PRESIDENCIA ? presidencia?.codi ?? null : clau?.startsWith("c:") ? clau.slice(2) : null;
        return [t.id, { clau, codi, nom: codi ? perCodi.get(codi)?.nomComplet ?? t.nom : t.nom ?? t.orador }] as const;
      })
    );
    for (const { v, f } of ambIa) {
      const ia = v.transcripcioIa!;
      // Versió vigent: la revisada amb Qwen si n'hi ha; si no, la crua de WhisperX
      const e = entradaTranscripcio({ transcripcio: ia.transcripcio, atribucio: llegeixAtribucio(ia.atribucio), revisio: ia.revisio });
      const t: TranscripcioIa | null = e.transcripcio;
      if (!t || !Array.isArray(t.segments)) continue;
      for (const tv of tornsPerVisor(t, e.atribucio, llegeixCorreccions(ia.parlantsManual), oficials, 4, e.segmentsParlant)) {
        let clauOrador: string;
        if (tv.clau === CLAU_PRESIDENCIA) {
          clauOrador = orador(presidencia?.nomComplet ?? tv.nom ?? "Presidència", s.organCodi === "46" ? "Mesa del Parlament" : null, presidencia?.codi ?? tv.codi);
        } else if (tv.clau) {
          clauOrador = orador(tv.nom ?? (tv.codi ? perCodi.get(tv.codi)?.nomComplet : null) ?? tv.clau.slice(2), null, tv.codi);
        } else {
          // Parlant sense identificar: clau pròpia per transcripció i etiqueta de la diarització
          clauOrador = `ia:${ia.id}:${tv.speaker ?? "?"}`;
          if (!oradors.has(clauOrador)) {
            oradors.set(clauOrador, { clau: clauOrador, nom: nomParlantIa(tv.speaker), diputatId: null, diputatCodi: null, foto: null, grup: null, carrec: null, rol: "ALTRE", propi: false });
          }
        }
        const sg: VisorSegment = {
          id: `w${ia.id}-${tv.primer}`,
          fontId: f.id,
          iniciSeg: tv.iniciSeg,
          fiSeg: tv.fiSeg,
          inici: rellotge(f.horaInici, Math.floor(tv.iniciSeg)),
          tipus: null,
          orador: clauOrador,
          punt: null,
          text: tv.text,
          torns: tv.torns.map((id) => indexTorn.get(id)).filter((x): x is number => x !== undefined),
          alineacio: tv.alineacio,
          font: e.font,
          confianca: tv.confianca,
          metodeOrador: tv.metode,
          parlantIa: { transcripcioId: ia.id, speaker: tv.speaker, segments: tv.segments },
        };
        for (const x of sg.torns) torns[x].segment ??= sg.id;
        f.duradaSeg = Math.max(f.duradaSeg ?? 0, Math.ceil(tv.fiSeg));
        segments.push(sg);
      }
    }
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
  // Vídeos descarregats al Drive: la font del vídeo sencer es reprodueix des de
  // Clio (MP4 servit amb Range, a trossos); l'HLS del Canal queda d'alternativa.
  // Els fragments del Canal amb HLS propi (temps relatius al fragment) no canvien.
  const locals = await fitxersLocals(videos);
  for (const f of fonts) {
    const v = videos.find((x) => x.videoId === f.videoId);
    const local = v ? locals.get(v.id) : undefined;
    if (!v || !local || !f.url || f.url !== v.urlHls) continue;
    f.urlHls = f.url;
    f.url = `/api/parlament/espais/${encodeURIComponent(espai.slug)}/sessions/${encodeURIComponent(s.id)}/videos/${encodeURIComponent(v.id)}`;
    f.tipus = "mp4";
    f.local = true;
    f.driveNodeId = local.driveNodeId;
  }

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
      tornsFont: tornsFontCobertura(fonts),
      segmentsIa: segments.filter((x) => x.font === "WHISPERX").length,
    },
    transcripcioIa: videos
      .filter((v) => v.transcripcioIa)
      .map((v) => {
        const t = v.transcripcioIa!;
        const f = fonts.find((x) => x.videoId === v.videoId && x.id === `v${v.videoId}`) ?? fonts.find((x) => x.videoId === v.videoId);
        return {
          id: t.id, videoId: v.videoId, fontId: f?.id ?? `v${v.videoId}`, estat: t.estat, progres: t.progres, fase: t.fase, error: t.error, model: t.model,
          completatAt: t.completatAt?.toISOString() ?? null, revisioVersio: t.revisioVersio, revisioEstat: t.revisioEstat,
        };
      }),
    fontPrincipal: !oficial && ambIa.length ? "IA" : "OFICIAL",
    iaDisponible: videos.some((v) => v.transcripcioIa?.estat === "COMPLETAT" && !!v.transcripcioIa.transcripcio),
    oficialDisponible: videos.some((v) => v.intervencions.length > 0) || s.torns.length > 0,
  };
}
