"use client";

/**
 * MCP · Insígnia d'una proposta de vídeo feta per un client MCP (llista de
 * projectes): punt de 6 px + text gris (revisio-ui §2.6). Només per a les
 * pendents; la justificació surt al títol (hover).
 */

import type { ProjecteResum } from "@/lib/altaveu/api";
import { ETIQUETA_PROPOSTA } from "@/lib/altaveu/mcp/propostes";

export function esPropostaPendent(p: Pick<ProjecteResum, "proposta">): boolean {
  return p.proposta?.estat === "PENDENT";
}

export function InsigniaProposta({ p }: { p: Pick<ProjecteResum, "proposta"> }) {
  if (!esPropostaPendent(p)) return null;
  const detall = [p.proposta?.justificacio, p.proposta?.public ? `Públic: ${p.proposta.public}` : null, p.proposta?.xarxes.length ? `Xarxes: ${p.proposta.xarxes.join(", ")}` : null].filter(Boolean).join("\n");
  return (
    <span className="inline-flex items-center gap-4 text-[11px] text-text-secondary whitespace-nowrap" title={detall || "Proposta d'un assistent d'IA (MCP) pendent de revisar"}>
      <span className="w-[6px] h-[6px] rounded-full bg-brand" aria-hidden />
      {ETIQUETA_PROPOSTA.PENDENT}
    </span>
  );
}
