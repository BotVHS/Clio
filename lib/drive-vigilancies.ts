/**
 * Vigilàncies del Drive — part amb BD (NOMÉS servidor). Lògica pura a
 * lib/drive-vigilancies-core.ts.
 *
 * checkVigilanciesForNode es crida al final del processament IA d'un fitxer
 * (lib/drive-fitxa.ts → postProcessDriveIA): compara l'embedding del fitxer amb
 * les vigilàncies actives, comprova que l'usuari pot veure el fitxer
 * (getNodeAccess) i té el mòdul drive, registra la coincidència (una sola vegada
 * per vigilància i fitxer) i l'avisa amb una notificació DRIVE_VIGILANCIA.
 *
 * Confirmació LLM opcional (DRIVE_VIGILANCIA_CONFIRMACIO_IA=1): desactivada per
 * defecte.
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { getNodeAccess } from "./drive-access";
import { hasPermission } from "./permissions";
import { notify } from "./notificacions";
import { parseConfirmacio, selectCoincidencies } from "./drive-vigilancies-core";

function isConfirmacioIAEnabled(): boolean {
  const f = process.env.DRIVE_VIGILANCIA_CONFIRMACIO_IA;
  return f === "1" || f === "true";
}

/** Pregunta al model si el document és rellevant per a la consulta (null = sense resposta). */
async function confirmWithLLM(consulta: string, nom: string, resum: string | null): Promise<boolean | null> {
  const prompt = `Un usuari vigila documents sobre: "${consulta}".
Document nou: "${nom}". ${resum ? `Resum: ${resum}` : ""}
És rellevant per a aquesta vigilància? Respon ÚNICAMENT amb JSON: {"rellevant": true} o {"rellevant": false}`;
  try {
    if (process.env.ANTHROPIC_API_KEY) {
      const Anthropic = (await import("@anthropic-ai/sdk")).default;
      const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
      const msg = await client.messages.create({
        model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6",
        max_tokens: 50,
        messages: [{ role: "user", content: prompt }],
      });
      const b = msg.content[0];
      return parseConfirmacio(b && b.type === "text" ? b.text : null);
    }
    const { ollamaGenerate, OLLAMA_TEXT_MODEL } = await import("./drive-ia");
    return parseConfirmacio(await ollamaGenerate(OLLAMA_TEXT_MODEL, prompt, 60_000));
  } catch {
    return null;
  }
}

/**
 * Compara el fitxer amb les vigilàncies actives. Retorna el nombre de
 * coincidències noves (les ja registrades no es tornen a notificar).
 */
export async function checkVigilanciesForNode(nodeId: string, embedding: number[]): Promise<number> {
  if (!embedding.length) return 0;
  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { id: true, nom: true, tipus: true, eliminat: true, mimetype: true, ownerId: true, esCompartit: true, resumIA: true },
  });
  if (!node || node.eliminat || node.tipus !== "FITXER") return 0;

  const vigilancies = await prisma.driveVigilancia.findMany({
    where: { actiu: true, user: { active: true } },
    select: {
      id: true, userId: true, consulta: true, embedding: true, filtres: true, llindar: true,
      user: { select: { id: true, role: true } },
    },
  });
  if (!vigilancies.length) return 0;

  const matches = selectCoincidencies(vigilancies, embedding, node);
  if (!matches.length) return 0;

  // Accés per usuari (un cop per usuari encara que tingui diverses vigilàncies)
  const allowedUsers = new Map<string, boolean>();
  for (const { vigilancia: v } of matches) {
    if (allowedUsers.has(v.userId)) continue;
    const ok =
      (await hasPermission(v.user.id, v.user.role, "drive", "VIEW")) &&
      (await getNodeAccess({ id: v.user.id, role: v.user.role }, nodeId)).canView;
    allowedUsers.set(v.userId, ok);
  }

  const confirmar = isConfirmacioIAEnabled();
  const nous = new Map<string, Array<{ consulta: string; score: number }>>();
  for (const { vigilancia: v, score } of matches) {
    if (!allowedUsers.get(v.userId)) continue;
    const exists = await prisma.driveVigilanciaCoincidencia.findUnique({
      where: { vigilanciaId_nodeId: { vigilanciaId: v.id, nodeId } },
      select: { vigilanciaId: true },
    });
    if (exists) continue;
    if (confirmar && (await confirmWithLLM(v.consulta, node.nom, node.resumIA)) === false) continue;
    const res = await prisma.driveVigilanciaCoincidencia.createMany({
      data: [{ vigilanciaId: v.id, nodeId, score }],
      skipDuplicates: true,
    });
    if (!res.count) continue; // un altre procés ja l'ha registrada
    await prisma.driveVigilancia.update({ where: { id: v.id }, data: { ultimaCoincidenciaAt: new Date() } });
    nous.set(v.userId, [...(nous.get(v.userId) ?? []), { consulta: v.consulta, score }]);
  }

  let total = 0;
  for (const [userId, list] of Array.from(nous.entries())) {
    total += list.length;
    // Els fitxers propis es registren però no es notifiquen
    if (node.ownerId === userId) continue;
    const consultes = list.map((l) => `«${l.consulta}»`).join(", ");
    await notify([userId], {
      tipus: "DRIVE_VIGILANCIA",
      titol: `Nou document per a la vigilància ${consultes}`,
      cos: node.nom,
      url: `/arxius?obrir=${encodeURIComponent(nodeId)}`,
      entitatId: nodeId,
    });
  }
  if (total) logger.info({ nodeId, coincidencies: total }, "[drive-vigilancies] Coincidències noves");
  return total;
}
