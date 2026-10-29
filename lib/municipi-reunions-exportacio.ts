/**
 * Reunions → preparació del ple. NOMÉS servidor.
 *
 * Única sortida permesa del contingut d'una reunió cap a un altre mòdul: una
 * acció EXPLÍCITA d'un usuari que veu la reunió, que en COPIA un resum en text
 * als documents d'un projecte de preparació (com la Base de Coneixement). La
 * preparació no llegeix mai les taules de reunions.
 *
 * Les seccions confidencials (contradiccions i perfils d'estil) només s'hi
 * inclouen si es demana i l'usuari té «reunions.confidencial».
 */

import { prisma } from "./prisma";
import { municipiLevelAtLeast } from "./municipi-permissions";
import type { MunicipiAccess } from "./municipi-access";
import { nivellReunio } from "./municipi-reunions-access";
import {
  BANDOL_LABEL,
  FORMAT_REUNIO_LABEL,
  TIPUS_REUNIO_LABEL,
  temaReunioSchema,
  type Bandol,
  type FormatReunio,
  type TipusReunio,
} from "./municipi-reunions";
import {
  ESTAT_OBJECTIU_LABEL,
  FERMESA_LABEL,
  POSTURA_LABEL,
  RESULTAT_GLOBAL_LABEL,
  TIPUS_DISCREPANCIA_LABEL,
  TO_REUNIO_LABEL,
  normalitzarConclusionsReunio,
  normalitzarPrevia,
  type AnalisiPrevia,
  type ConclusionsReunio,
  type QuiReunio,
} from "./municipi-reunions-ia";

const mmss = (s?: number | null) => {
  if (s == null) return "";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return ` [${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}]`;
};

export interface ExportacioReunio {
  reunioId: string;
  nom: string;
  text: string;
  font: "CONCLUSIONS" | "PREVIA" | "FITXA";
  confidencial: boolean;
}

/**
 * Text d'una reunió per a la preparació del ple. null si no existeix o l'usuari
 * no la pot veure (no es distingeix, com a la resta de reunions).
 */
export async function exportarReunioPerPreparacio(
  access: MunicipiAccess,
  userId: string,
  reunioId: string,
  opts: { confidencial?: boolean } = {}
): Promise<ExportacioReunio | null> {
  if (!municipiLevelAtLeast(access.permisos["reunions"], "VIEW")) return null;
  const r = await prisma.municipiReunio.findFirst({
    where: { id: reunioId, espaiId: access.espai.id },
    select: {
      id: true, titol: true, tipus: true, format: true, dataInici: true, lloc: true, objectiu: true, context: true, temes: true, visibilitat: true, autorId: true,
      puntOrdreDia: true, notesResultat: true,
      participants: { orderBy: { ordre: "asc" }, select: { id: true, nom: true, carrec: true, entitat: true, bandol: true, grupParlantsId: true } },
      grupsParlants: { select: { id: true, nom: true } },
      informes: { orderBy: { createdAt: "desc" }, select: { tipus: true, contingut: true, createdAt: true } },
    },
  });
  if (!r || !municipiLevelAtLeast(await nivellReunio(access, userId, r), "VIEW")) return null;
  const confidencial = !!opts.confidencial && municipiLevelAtLeast(access.permisos["reunions.confidencial"], "VIEW");

  const perId = new Map(r.participants.map((p) => [p.id, p]));
  const bloc = new Map(r.grupsParlants.map((g) => [g.id, g.nom]));
  const qui = (q?: QuiReunio | null): string => {
    if (!q) return "";
    if (q.participantId && perId.has(q.participantId)) return perId.get(q.participantId)!.nom;
    if (q.grupParlantsId && bloc.has(q.grupParlantsId)) return `bloc ${bloc.get(q.grupParlantsId)}`;
    if (q.nosaltres) return "Nosaltres";
    return q.nom ?? "";
  };
  const temes = Array.isArray(r.temes) ? (r.temes as unknown[]).map((t) => temaReunioSchema.safeParse(t)).filter((x) => x.success).map((x) => x.data!) : [];
  const nomTema = new Map(temes.map((t) => [t.id, t.titol]));
  const tema = (id?: string) => (id && nomTema.get(id) ? ` (${nomTema.get(id)})` : "");

  const L: string[] = [];
  const data = r.dataInici ? r.dataInici.toISOString().slice(0, 10) : "sense data";
  L.push(`REUNIÓ: ${r.titol}`);
  L.push(`${TIPUS_REUNIO_LABEL[r.tipus as TipusReunio] ?? r.tipus} · ${FORMAT_REUNIO_LABEL[r.format as FormatReunio] ?? r.format} · ${data}${r.lloc ? ` · ${r.lloc}` : ""}`);
  if (r.puntOrdreDia) L.push(`Punt de l'ordre del dia relacionat: ${r.puntOrdreDia}`);
  if (r.participants.length) {
    L.push("", "PARTICIPANTS");
    for (const p of r.participants) L.push(`- ${p.nom}${p.carrec ? `, ${p.carrec}` : ""}${p.entitat ? ` (${p.entitat})` : ""} · ${BANDOL_LABEL[p.bandol as Bandol] ?? p.bandol}${p.grupParlantsId && bloc.get(p.grupParlantsId) ? ` · bloc ${bloc.get(p.grupParlantsId)}` : ""}`);
  }
  if (r.objectiu) L.push("", `OBJECTIU: ${r.objectiu}`);
  if (r.context) L.push("", `DE QUÈ ANAVA: ${r.context}`);
  if (temes.length) {
    L.push("", "TEMES");
    for (const t of temes) L.push(`- ${t.titol}${t.descripcio ? `: ${t.descripcio}` : ""}`);
  }

  const concl = r.informes.find((i) => i.tipus === "CONCLUSIONS");
  const previa = r.informes.find((i) => i.tipus === "PREVIA");
  let font: ExportacioReunio["font"] = "FITXA";

  const c: ConclusionsReunio | null = concl ? normalitzarConclusionsReunio(concl.contingut).conclusions : null;
  if (c) {
    font = "CONCLUSIONS";
    L.push("", `CONCLUSIONS (generades el ${concl!.createdAt.toISOString().slice(0, 10)})`);
    const re = c.resumExecutiu;
    if (re) {
      L.push(`${re.titular} — resultat: ${RESULTAT_GLOBAL_LABEL[re.resultatGlobal]}`);
      if (re.aconseguit.length) L.push(`Aconseguit: ${re.aconseguit.join("; ")}`);
      if (re.noAconseguit.length) L.push(`No aconseguit: ${re.noAconseguit.join("; ")}`);
      if (re.obert.length) L.push(`Queda obert: ${re.obert.join("; ")}`);
    }
    if (c.acords.length) {
      L.push("", "ACORDS");
      for (const a of c.acords) L.push(`- ${a.titol}${tema(a.temaId)} · ${FERMESA_LABEL[a.fermesa]}${a.condicions ? ` · condicions: ${a.condicions}` : ""}${a.cites[0] ? ` · «${a.cites[0].text}»${mmss(a.cites[0].inici)}` : ""}`);
    }
    if (c.desacords.length) {
      L.push("", "DESACORDS");
      for (const d of c.desacords) {
        L.push(`- ${d.titol}${tema(d.temaId)}`);
        for (const p of d.posicions) L.push(`  · ${qui(p.qui)}: ${p.posicio}${mmss(p.inici)}`);
      }
    }
    if (c.compromisos.length) {
      L.push("", "COMPROMISOS");
      for (const x of c.compromisos) L.push(`- ${qui(x.qui) || "?"}${x.propi ? " (nostre)" : ""}: ${x.text}${x.quan ? ` · termini: ${x.quan}` : ""} · ${FERMESA_LABEL[x.fermesa]}${x.cita ? ` · «${x.cita}»` : ""}${mmss(x.inici)}`);
    }
    if (c.participants.some((p) => p.posicions.length)) {
      L.push("", "POSICIONS");
      for (const p of c.participants) {
        if (!p.posicions.length) continue;
        L.push(`- ${qui(p) || p.nom || "?"}`);
        for (const x of p.posicions) L.push(`  · ${x.tema ?? nomTema.get(x.temaId ?? "") ?? "Tema"}: ${POSTURA_LABEL[x.postura]} — ${x.resum}${x.cita ? ` «${x.cita}»` : ""}`);
      }
    }
    if (c.temes.length) {
      L.push("", "TEMES TRACTATS");
      for (const t of c.temes) {
        L.push(`- ${t.titol}: ${t.resultat ?? t.resum ?? ""}`);
        for (const o of t.objectius) L.push(`  · Objectiu ${o.titol ?? ""}: ${ESTAT_OBJECTIU_LABEL[o.estat]}`);
        for (const d of t.dadesNoves) L.push(`  · Dada: ${d.etiqueta} = ${d.valor}${d.qui ? ` (${qui(d.qui)})` : ""}`);
      }
    }
    if (c.to) L.push("", `TO: ${TO_REUNIO_LABEL[c.to.general]}${c.to.descripcio ? ` — ${c.to.descripcio}` : ""}`);
    if (c.pendents.length) {
      L.push("", "PENDENTS");
      for (const p of c.pendents) L.push(`- ${p.titol}${p.responsable ? ` · ${qui(p.responsable)}` : ""}${p.termini ? ` · ${p.termini}` : ""}`);
    }
    if (c.recomanacionsPle.length) {
      L.push("", "RECOMANACIONS PER AL PLE");
      for (const x of c.recomanacionsPle) L.push(`- ${x.titol}${x.descripcio ? `: ${x.descripcio}` : ""}`);
    }
    if (confidencial) {
      if (c.discrepancies.length) {
        L.push("", "CONTRADICCIONS (CONFIDENCIAL)");
        for (const d of c.discrepancies) {
          L.push(`- ${qui(d.qui)} · ${TIPUS_DISCREPANCIA_LABEL[d.tipus]}: ${d.titol}`);
          L.push(`  · A la reunió: «${d.araHaDit.text}»${mmss(d.araHaDit.inici)}`);
          L.push(`  · Abans${d.abansHaDit.data ? ` (${d.abansHaDit.data})` : ""}: «${d.abansHaDit.text}»${d.abansHaDit.font.titol ? ` — ${d.abansHaDit.font.titol}` : ""}`);
        }
      }
      const perfils = c.participants.filter((p) => p.trets.length || p.estrategiaObservada || p.respostaPressio);
      if (perfils.length) {
        L.push("", "PERFIL A LA REUNIÓ (CONFIDENCIAL)");
        for (const p of perfils) L.push(`- ${qui(p) || p.nom || "?"}: ${[p.trets.join(", "), p.estrategiaObservada, p.respostaPressio ? `davant la pressió: ${p.respostaPressio}` : ""].filter(Boolean).join(" · ")}`);
      }
    }
  } else {
    const pv: AnalisiPrevia | null = previa ? normalitzarPrevia(previa.contingut).previa : null;
    if (pv) {
      font = "PREVIA";
      L.push("", "ANÀLISI PRÈVIA (la reunió encara no té conclusions)");
      if (pv.resumExecutiu) L.push(pv.resumExecutiu.titular, ...pv.resumExecutiu.claus.map((x) => `- ${x}`));
      if (pv.objectius.length) L.push("", "OBJECTIUS", ...pv.objectius.map((o) => `- ${o.titol}`));
      for (const t of pv.temes) {
        L.push("", `TEMA: ${t.titol}`);
        if (t.posicioNostra) L.push(`Posició nostra: ${t.posicioNostra}`);
        for (const p of t.preguntes) L.push(`- Pregunta: ${p.pregunta}`);
      }
      for (const i of pv.interlocutors) {
        if (!i.posicionsPrevies.length) continue;
        L.push("", `QUÈ HA DIT ABANS ${i.nom ?? qui(i) ?? ""}`.trim());
        for (const p of i.posicionsPrevies) L.push(`- ${p.tema ?? nomTema.get(p.temaId ?? "") ?? ""}: ${p.posicio}${p.data ? ` (${p.data})` : ""}`);
      }
    }
  }
  if (r.notesResultat?.trim()) L.push("", "NOTES DE L'EQUIP", r.notesResultat.trim());

  return {
    reunioId: r.id,
    nom: `Reunió ${data} · ${r.titol}`.replace(/[\u0000-\u001f"\\/]/g, "_").slice(0, 200),
    text: L.join("\n").slice(0, 400_000),
    font,
    confidencial,
  };
}
