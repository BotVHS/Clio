/**
 * Altaveu v2 — font YOUTUBE (paquet D; docs/altaveu/v2-pla.md §8 i §3.5).
 * yt-dlp -J + ffmpeg -ss (com el ple). Interval opcional; màxim 30 min.
 * Requereix `altaveu.youtube`, excepte els vídeos que són plens municipals
 * d'un espai on l'usuari pot editar: aquests van pel camí del ple. NOMÉS servidor.
 */

import type { Prisma, VideoRecurs } from "@prisma/client";
import { prisma } from "../../prisma";
import { DURADA_MIN } from "../base";
import { potCrear } from "../acces";
import type { OrigenRecursInput } from "../api";
import { ErrorFont, configRecursos, hashOrigen, hms, nomNet } from "./comu";
import type { EntradaPreparacio, FontRecursos } from "./index";

export type InputYoutube = Extract<OrigenRecursInput, { tipus: "YOUTUBE" }> & { espaiId?: string | null; nom?: string };

/** Id d'un vídeo de YouTube a partir d'un enllaç (watch, youtu.be, shorts, live, embed) o de l'id sol. */
export function youtubeIdDe(url: string): string | null {
  const s = url.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = /^\/(?:shorts|live|embed|v)\/([^/?#]+)/.exec(u.pathname);
      id = m?.[1] ?? null;
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/** Segon d'inici d'un enllaç (`t=90`, `t=1m30s`, `start=90`). */
export function tempsDeEnllac(url: string): number | null {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);
  } catch {
    return null;
  }
  const t = u.searchParams.get("t") ?? u.searchParams.get("start");
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  if (!m || !m[0]) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

export const fontYoutube: FontRecursos<InputYoutube> = {
  origen: "YOUTUBE",

  async resol(ctx, input) {
    const espaiId = input.espaiId ?? null;
    const youtubeId = youtubeIdDe(input.url);
    if (!youtubeId) throw new ErrorFont("Enllaç de YouTube no vàlid", 400, "URL_NO_VALIDA");

    // Un ple municipal d'un espai on es pot editar: camí del ple (no cal altaveu.youtube)
    if (input.inici != null && input.fi != null) {
      const espaisEdit = Array.from(ctx.espais.entries()).filter(([, e]) => e.nivell === "EDIT").map(([id]) => id);
      if (espaisEdit.length) {
        const ple = await prisma.municipiPle.findFirst({ where: { youtubeId, espaiId: espaiId ? espaiId : { in: espaisEdit } }, select: { id: true, espai: { select: { slug: true } } } });
        if (ple && (!espaiId || espaisEdit.includes(espaiId))) {
          const { fontPleMunicipal } = await import("./ple-municipal");
          return fontPleMunicipal.resol(ctx, { tipus: "PLE_MUNICIPAL", slug: ple.espai.slug, pleId: ple.id, inici: input.inici, fi: input.fi, nom: input.nom });
        }
      }
    }

    if (!potCrear(ctx, espaiId)) throw new ErrorFont("No tens permís per importar a Altaveu", 403, "FORBIDDEN");
    if (!ctx.globalYoutube) throw new ErrorFont("No tens permís per importar vídeos de YouTube", 403, "FORBIDDEN");
    const cfg = configRecursos();
    let inici: number | null = input.inici ?? null;
    const fi: number | null = input.fi ?? null;
    if ((inici == null) !== (fi == null)) throw new ErrorFont("Cal indicar l'entrada i la sortida", 400, "VALIDATION_ERROR");
    if (inici != null && fi != null) {
      inici = Math.max(0, inici);
      if (!(fi - inici >= DURADA_MIN)) throw new ErrorFont("L'interval no és vàlid", 422, "INVALID_INTERVAL");
      if (fi - inici > cfg.maxYoutube) throw new ErrorFont(`Es poden importar com a màxim ${Math.round(cfg.maxYoutube / 60)} minuts`, 422, "TOO_LONG");
    }
    const hash = hashOrigen("YOUTUBE", youtubeId, inici, fi);
    const existent = await prisma.videoRecurs.findFirst({
      where: { origenTipus: "YOUTUBE", hashOrigen: hash, propietariId: ctx.userId, espaiMunicipalId: espaiId, estat: { notIn: ["ERROR", "CANCELLAT", "ARXIVAT"] } },
      select: { id: true },
    });
    if (existent) return { reutilitza: existent.id };

    const urlCanonica = `https://www.youtube.com/watch?v=${youtubeId}`;
    const crear: Prisma.VideoRecursCreateInput = {
      tipus: "VIDEO",
      nom: nomNet(input.nom || `YouTube ${youtubeId}${inici != null ? ` · ${hms(inici)}` : ""}`),
      propietari: { connect: { id: ctx.userId } },
      ...(espaiId ? { espaiMunicipal: { connect: { id: espaiId } } } : {}),
      visibilitat: "PRIVAT",
      origenTipus: "YOUTUBE",
      origenRef: urlCanonica,
      origenInici: inici,
      origenFi: fi,
      fitxerOffset: inici ?? 0,
      hashOrigen: hash,
      origenMeta: { youtubeId, url: urlCanonica, nomAutomatic: !input.nom } as Prisma.InputJsonValue,
      teVideo: true,
      teAudio: true,
      estat: "PENDENT",
      fase: "A la cua",
    };
    return { crear };
  },

  async entrada(recurs: VideoRecurs): Promise<EntradaPreparacio> {
    if (!recurs.origenRef) throw new Error("Falta l'enllaç de YouTube");
    return { tipus: "ytdlp", url: recurs.origenRef, inici: recurs.origenInici ?? undefined, fi: recurs.origenFi ?? undefined, maxDurada: configRecursos().maxYoutube };
  },
};
