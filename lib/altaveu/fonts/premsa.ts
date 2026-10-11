/**
 * Altaveu v3 (P5, E9) — dades de PREMSA i XARXES de Clio per a les targetes de
 * titulars i publicacions (capa «targeta»). NOMÉS servidor. Permisos: global
 * `premsa ≥ VIEW` per a les notícies i `xarxes-socials ≥ VIEW` per als posts.
 */

import { prisma } from "../../prisma";
import { getEffectivePermissions } from "../../permissions";
import type { ContextAltaveu } from "../acces";
import { propsTargetaDe, type PropsTargeta } from "../capes/targeta";

export interface ElementPremsa {
  tipus: "noticia" | "post";
  id: string;
  titol: string;
  text: string;
  mitja: string;
  autor: string;
  /** ISO */
  data: string;
  url: string | null;
  plataforma: string | null;
  metriques: { respostes: number; comparticions: number; likes: number } | null;
}

export interface CercaPremsaResponse {
  elements: ElementPremsa[];
  premsa: boolean;
  xarxes: boolean;
}

const MESOS = ["de gener", "de febrer", "de març", "d'abril", "de maig", "de juny", "de juliol", "d'agost", "de setembre", "d'octubre", "de novembre", "de desembre"];

/** «12 d'octubre de 2026» */
export function dataLlarga(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getUTCDate()} ${MESOS[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
}

export function urlCurta(u: string | null): string {
  if (!u) return "";
  try {
    const x = new URL(u);
    return `${x.hostname.replace(/^www\./, "")}${x.pathname.length > 1 ? x.pathname : ""}`.slice(0, 60);
  } catch {
    return "";
  }
}

function num(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

/** Props d'una targeta a partir d'un element de premsa (pur) */
export function targetaDeElement(el: ElementPremsa): PropsTargeta {
  if (el.tipus === "post") {
    return {
      ...propsTargetaDe("tuit"),
      titol: el.titol.slice(0, 400),
      mitja: el.mitja.slice(0, 120),
      autor: el.autor.slice(0, 120),
      data: dataLlarga(el.data),
      url: urlCurta(el.url),
      metriques: el.metriques,
      origen: { tipus: "post", id: el.id },
    };
  }
  return {
    ...propsTargetaDe("titular"),
    titol: el.titol.slice(0, 400),
    text: el.text.slice(0, 600),
    mitja: el.mitja.slice(0, 120),
    autor: el.autor.slice(0, 120),
    data: dataLlarga(el.data),
    url: urlCurta(el.url),
    origen: { tipus: "noticia", id: el.id },
  };
}

export async function cercaPremsa(ctx: ContextAltaveu, q: string, quin: "tot" | "premsa" | "xarxes" = "tot"): Promise<CercaPremsaResponse> {
  const perms = ctx.municipiOnly ? {} : await getEffectivePermissions(ctx.userId, ctx.role);
  const potPremsa = ["VIEW", "EDIT"].includes(String((perms as Record<string, string>).premsa ?? ""));
  const potXarxes = ["VIEW", "EDIT"].includes(String((perms as Record<string, string>)["xarxes-socials"] ?? ""));
  const text = q.trim().slice(0, 120);
  const elements: ElementPremsa[] = [];
  if (potPremsa && quin !== "xarxes") {
    const noticies = await prisma.noticia.findMany({
      where: text ? { OR: [{ titol: { contains: text, mode: "insensitive" } }, { resum: { contains: text, mode: "insensitive" } }] } : {},
      orderBy: { publicatAt: "desc" },
      take: 30,
      select: { id: true, titol: true, resum: true, resumIA: true, url: true, autor: true, publicatAt: true, periodic: { select: { nom: true } } },
    });
    for (const n of noticies) {
      elements.push({ tipus: "noticia", id: n.id, titol: n.titol, text: (n.resum || n.resumIA || "").replace(/\s+/g, " ").trim(), mitja: n.periodic?.nom ?? "", autor: n.autor ?? "", data: n.publicatAt.toISOString(), url: n.url, plataforma: null, metriques: null });
    }
  }
  if (potXarxes && quin !== "premsa") {
    const posts = await prisma.postSocial.findMany({
      where: text ? { textPost: { contains: text, mode: "insensitive" } } : {},
      orderBy: { dataPublicacio: "desc" },
      take: 30,
      select: { id: true, textPost: true, dataPublicacio: true, metadades: true, compte: { select: { nom: true, handle: true, plataforma: true, urlPerfil: true } } },
    });
    for (const p of posts) {
      const m = (p.metadades ?? {}) as Record<string, unknown>;
      elements.push({
        tipus: "post",
        id: p.id,
        titol: (p.textPost ?? "").replace(/\s+/g, " ").trim(),
        text: "",
        mitja: p.compte?.nom ?? "",
        autor: p.compte?.handle ? `@${p.compte.handle}` : "",
        data: p.dataPublicacio.toISOString(),
        url: p.compte?.urlPerfil ?? null,
        plataforma: p.compte?.plataforma ?? null,
        metriques: { respostes: num(m.comments ?? m.replies ?? m.comentaris), comparticions: num(m.shares ?? m.retweets ?? m.reposts ?? m.comparticions), likes: num(m.likes ?? m.favorites ?? m.mAgrada) },
      });
    }
  }
  elements.sort((a, b) => b.data.localeCompare(a.data));
  return { elements: elements.slice(0, 40), premsa: potPremsa, xarxes: potXarxes };
}
