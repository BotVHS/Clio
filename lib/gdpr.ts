/**
 * RGPD — exportació de les dades d'un interessat (dret d'accés, art. 15) i
 * pla de supressió revisable (art. 17). NOMÉS servidor.
 *
 * Fonts: MilitantJove (+ notes i historial), WhatsApp (contactes i missatges,
 * enllaçats pel telèfon de la fitxa o pel nom), Drive (nodes on el text extret
 * conté el correu / DNI / nom), AuditLog (per correu) i el compte d'usuari.
 *
 * El ZIP es genera sota demanda i NO es desa (no es multipliquen còpies de dades
 * de categoria especial); a la sol·licitud només se'n desa el resum (recomptes).
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { resolvePhysicalPath } from "./drive-storage";
import { readFileContent } from "./drive-preview";
import { phoneToJidPrefix, snippets, termesCerca, type DadesSubjecte, type SubjecteRgpd } from "./gdpr-core";

const MAX_ROWS = 5000;
const MAX_DRIVE_NODES = 500;
/** Fitxers del Drive que s'inclouen al ZIP (la resta, només metadades + fragments). */
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_FILES_TOTAL_BYTES = 200 * 1024 * 1024;

function likeEscape(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function exportSubject(subjecte: SubjecteRgpd) {
  const termes = termesCerca(subjecte);
  const ci = { mode: "insensitive" as const };

  const usuaris = subjecte.email
    ? await prisma.user.findMany({
        where: { email: { equals: subjecte.email, ...ci } },
        select: { id: true, email: true, name: true, role: true, active: true, createdAt: true },
      })
    : [];

  const militantOr: Prisma.MilitantJoveWhereInput[] = [];
  if (subjecte.email) militantOr.push({ emailContacte: { equals: subjecte.email, ...ci } });
  if (subjecte.nom) militantOr.push({ nom: { equals: subjecte.nom, ...ci } });
  const militants = militantOr.length
    ? await prisma.militantJove.findMany({
        where: { OR: militantOr },
        include: { notes: { orderBy: { createdAt: "asc" } }, historial: { orderBy: { createdAt: "asc" } } },
        take: MAX_ROWS,
      })
    : [];

  // WhatsApp: pel telèfon de les fitxes, pel nom del contacte o per mencions al text
  const jidPrefixes = militants.map((m) => phoneToJidPrefix(m.telefon)).filter((p): p is string => !!p);
  const contactOr: Prisma.WhatsAppContactWhereInput[] = jidPrefixes.map((p) => ({ jid: { startsWith: p } }));
  if (subjecte.nom) contactOr.push({ nom: { equals: subjecte.nom, ...ci } });
  const whatsappContactes = contactOr.length
    ? await prisma.whatsAppContact.findMany({ where: { OR: contactOr }, take: MAX_ROWS })
    : [];
  const jids = Array.from(new Set([...whatsappContactes.map((c) => c.jid)]));
  const msgOr: Prisma.WhatsAppMessageWhereInput[] = [
    ...(jids.length ? [{ jid: { in: jids } }] : []),
    ...jidPrefixes.map((p) => ({ jid: { startsWith: p } })),
    ...(subjecte.nom ? [{ contactName: { equals: subjecte.nom, ...ci } }] : []),
    ...[subjecte.email, subjecte.dni].filter((t): t is string => !!t).map((t) => ({ text: { contains: t, ...ci } })),
  ];
  const whatsappMissatges = msgOr.length
    ? await prisma.whatsAppMessage.findMany({
        where: { OR: msgOr },
        select: { id: true, jid: true, contactName: true, direccio: true, text: true, mode: true, createdAt: true },
        orderBy: { createdAt: "asc" },
        take: MAX_ROWS,
      })
    : [];

  // Drive: cerca de text (ILIKE) sobre el text extret — inclou la paperera
  const driveRows = termes.length
    ? await prisma.$queryRaw<Array<{ id: string; textExtret: string | null }>>`
        SELECT id, "textExtret" FROM "DriveNode"
        WHERE tipus = 'FITXER' AND "textExtret" IS NOT NULL AND (
          ${Prisma.join(termes.map((t) => Prisma.sql`"textExtret" ILIKE ${"%" + likeEscape(t) + "%"}`), " OR ")}
        )
        ORDER BY "updatedAt" DESC
        LIMIT ${MAX_DRIVE_NODES}
      `
    : [];
  const driveMeta = driveRows.length
    ? await prisma.driveNode.findMany({
        where: { id: { in: driveRows.map((r) => r.id) } },
        select: {
          id: true, nom: true, mimetype: true, mida: true, ownerId: true, esCompartit: true, eliminat: true,
          parentId: true, createdAt: true, updatedAt: true, dadesPersonals: true,
          owner: { select: { email: true } },
        },
      })
    : [];
  const textById = new Map(driveRows.map((r) => [r.id, r.textExtret]));
  const driveNodes = driveMeta.map((n) => ({
    ...n,
    mida: n.mida?.toString() ?? null,
    fragments: snippets(textById.get(n.id), termes),
  }));

  const auditLogs = subjecte.email
    ? await prisma.auditLog.findMany({
        where: { userEmail: { equals: subjecte.email, ...ci } },
        select: {
          id: true, timestamp: true, action: true, resource: true, resourceId: true, details: true,
          ipAddress: true, userAgent: true, outcome: true, severity: true,
        },
        orderBy: { timestamp: "asc" },
        take: MAX_ROWS,
      })
    : [];

  return { subjecte, generatAt: new Date().toISOString(), usuaris, militants, whatsappContactes, whatsappMissatges, driveNodes, auditLogs };
}

export type ExportSubjecte = Awaited<ReturnType<typeof exportSubject>>;

export function resumExport(e: ExportSubjecte) {
  return {
    generatAt: e.generatAt,
    usuaris: e.usuaris.length,
    militants: e.militants.length,
    notes: e.militants.reduce((a, m) => a + m.notes.length, 0),
    historial: e.militants.reduce((a, m) => a + m.historial.length, 0),
    whatsappContactes: e.whatsappContactes.length,
    whatsappMissatges: e.whatsappMissatges.length,
    driveNodes: e.driveNodes.length,
    auditLogs: e.auditLogs.length,
  };
}

export function toDadesSubjecte(e: ExportSubjecte): DadesSubjecte {
  return {
    usuaris: e.usuaris.map((u) => ({ id: u.id, email: u.email, name: u.name })),
    militants: e.militants.map((m) => ({ id: m.id, nom: m.nom, notes: m.notes, historial: m.historial })),
    whatsappContactes: e.whatsappContactes.map((c) => ({ id: c.id, nom: c.nom, jid: c.jid })),
    whatsappMissatges: e.whatsappMissatges.map((m) => ({ id: m.id, jid: m.jid })),
    driveNodes: e.driveNodes.map((n) => ({ id: n.id, nom: n.nom, eliminat: n.eliminat })),
    auditLogs: e.auditLogs.map((a) => ({ id: a.id })),
  };
}

const json = (v: unknown) =>
  JSON.stringify(v, (_k, val) => (typeof val === "bigint" ? val.toString() : val), 2);

function safeName(s: string): string {
  return s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120);
}

/** ZIP per lliurar a l'interessat: JSON per font + fitxers del Drive (fins a un límit). */
export async function buildSubjectZip(e: ExportSubjecte, sollicitudId: string): Promise<Buffer> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const r = resumExport(e);
  zip.file(
    "LLEGEIX-ME.txt",
    [
      "Exportació de dades personals (dret d'accés, art. 15 RGPD)",
      `Sol·licitud: ${sollicitudId}`,
      `Generada: ${e.generatAt}`,
      "",
      "Contingut:",
      `  compte-usuari.json      ${r.usuaris} comptes`,
      `  jovent.json             ${r.militants} fitxes (${r.notes} notes, ${r.historial} canvis)`,
      `  whatsapp.json           ${r.whatsappContactes} contactes, ${r.whatsappMissatges} missatges`,
      `  drive.json              ${r.driveNodes} documents on apareixen les dades (amb fragments)`,
      `  drive/                  còpia dels documents (fins a ${MAX_FILES_TOTAL_BYTES / 1024 / 1024} MB)`,
      `  auditoria.json          ${r.auditLogs} registres d'activitat`,
      "",
      "Abans de lliurar-lo: revisa que els documents del Drive no continguin dades de terceres persones",
      "(si cal, crea'n còpies anonimitzades des del Drive).",
    ].join("\n")
  );
  zip.file("subjecte.json", json(e.subjecte));
  zip.file("compte-usuari.json", json(e.usuaris));
  zip.file("jovent.json", json(e.militants));
  zip.file("whatsapp.json", json({ contactes: e.whatsappContactes, missatges: e.whatsappMissatges }));
  zip.file("drive.json", json(e.driveNodes));
  zip.file("auditoria.json", json(e.auditLogs));

  let total = 0;
  const nodes = await prisma.driveNode.findMany({
    where: { id: { in: e.driveNodes.map((n) => n.id) } },
    select: { id: true, nom: true, mida: true, rutaFisica: true, encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true },
  });
  for (const n of nodes) {
    const size = Number(n.mida ?? 0);
    if (!n.rutaFisica || size > MAX_FILE_BYTES || total + size > MAX_FILES_TOTAL_BYTES) continue;
    try {
      const buf = await readFileContent(resolvePhysicalPath(n.rutaFisica), n, n.nom);
      total += buf.length;
      zip.file(`drive/${n.id.slice(0, 8)}-${safeName(n.nom)}`, buf);
    } catch (err) {
      logger.warn({ err, nodeId: n.id }, "[gdpr] No s'ha pogut incloure un fitxer al ZIP");
    }
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
