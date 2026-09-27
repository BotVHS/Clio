/**
 * Adaptacions d'un document del Drive a canals de comunicació. NOMÉS servidor.
 * Font: el text extret del fitxer (o el resum IA). Una sola crida JSON al LLM
 * (lib/llm) per a tots els canals demanats; fonts CONFIDENCIAL/SECRET → mai
 * IA externa. El resultat es desa a DriveAdaptacio (un per node i canal).
 */
import type { DriveAdaptacioCanal } from "@prisma/client";
import { prisma } from "./prisma";
import { llmComplete } from "./llm";
import { markdownToWhatsApp } from "./whatsapp";
import { allowExternalAIForNodes } from "./drive-classificacio-server";
import { buildAdaptacionsPrompt, parseAdaptacions, type Canal } from "./drive-adaptacions-core";

export class AdaptacioError extends Error {
  constructor(message: string, public readonly status: number, public readonly code: string) {
    super(message);
  }
}

export const ADAPTACIO_SELECT = {
  id: true,
  canal: true,
  text: true,
  createdAt: true,
  updatedAt: true,
  editatPer: { select: { id: true, name: true } },
} as const;

export async function llistaAdaptacions(nodeId: string) {
  return prisma.driveAdaptacio.findMany({ where: { nodeId }, select: ADAPTACIO_SELECT, orderBy: { canal: "asc" } });
}

/** Genera (o regenera) les adaptacions dels canals indicats i les desa. */
export async function generaAdaptacions(params: { nodeId: string; canals: Canal[]; userId: string }) {
  const { nodeId, canals, userId } = params;
  const node = await prisma.driveNode.findUnique({ where: { id: nodeId }, select: { nom: true, textExtret: true, resumIA: true } });
  if (!node) throw new AdaptacioError("Fitxer no trobat", 404, "NOT_FOUND");
  const text = node.textExtret?.trim() || node.resumIA?.trim() || "";
  if (!text) throw new AdaptacioError("El fitxer no té text extret. Processa'l amb IA primer.", 422, "NO_TEXT");

  const allowExternal = await allowExternalAIForNodes([nodeId]);
  const llm = await llmComplete({
    prompt: buildAdaptacionsPrompt(node.nom, text, canals),
    tier: "smart",
    json: true,
    maxTokens: 3000,
    feature: "drive-adaptacions",
    userId,
    allowExternal,
  });
  const out = parseAdaptacions(llm.data, canals, markdownToWhatsApp);
  const generats = Object.keys(out) as Canal[];
  if (!generats.length) throw new AdaptacioError("La IA no ha retornat cap adaptació vàlida. Torna-ho a provar.", 502, "BAD_GATEWAY");

  await prisma.$transaction(
    generats.map((canal) =>
      prisma.driveAdaptacio.upsert({
        where: { nodeId_canal: { nodeId, canal: canal as DriveAdaptacioCanal } },
        create: { nodeId, canal: canal as DriveAdaptacioCanal, text: out[canal]! },
        update: { text: out[canal]!, editatPerId: null },
      })
    )
  );
  return { generats, provider: llm.provider };
}
