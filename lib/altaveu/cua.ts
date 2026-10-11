/**
 * Altaveu v2 — cua de feines (docs/altaveu/v2-pla.md §9.1). NOMÉS servidor.
 *
 * Fase 0: SIGNATURES CONGELADES + implementació mínima en memòria (sense
 * BullMQ, sense represa després d'un reinici, sense crons de neteja). El
 * paquet B la substitueix per la implementació completa (BullMQ `altaveu` +
 * memòria, semàfors, `recuperarAltaveu`, neteja) mantenint aquestes signatures.
 *
 * | Feina           | Semàfor          | Prioritat (menor = abans)         |
 * |-----------------|------------------|-----------------------------------|
 * | preparar-recurs | semPreparar (2)  | 3                                 |
 * | renderitzar     | semRender (1)    | 2 (FINAL), 1 (PREVISUALITZACIO)   |
 * | fotograma       | semFotograma (1) | síncrona, fora de la cua, ≤ 10 s  |
 */

import { processarRecurs } from "./preparacio";
import { renderitzarExport } from "./render/feina";

interface Feina {
  id: string;
  prioritat: number;
  ordre: number;
  executa: (signal: AbortSignal) => Promise<void>;
}

class CuaMemoria {
  private pendents: Feina[] = [];
  private actives = new Map<string, AbortController>();
  private comptador = 0;

  constructor(
    readonly nom: string,
    private readonly concurrencia: number,
  ) {}

  afegeix(id: string, prioritat: number, executa: (signal: AbortSignal) => Promise<void>): void {
    if (this.actives.has(id) || this.pendents.some((f) => f.id === id)) return;
    this.pendents.push({ id, prioritat, ordre: this.comptador++, executa });
    this.pendents.sort((a, b) => a.prioritat - b.prioritat || a.ordre - b.ordre);
    this.bomba();
  }

  abortar(id: string): boolean {
    const i = this.pendents.findIndex((f) => f.id === id);
    if (i >= 0) {
      this.pendents.splice(i, 1);
      return true;
    }
    const ac = this.actives.get(id);
    if (ac) {
      ac.abort();
      return true;
    }
    return false;
  }

  posicions(out: Map<string, number>): void {
    this.pendents.forEach((f, i) => out.set(f.id, i + 1));
  }

  private bomba(): void {
    while (this.actives.size < this.concurrencia && this.pendents.length) {
      const f = this.pendents.shift()!;
      const ac = new AbortController();
      this.actives.set(f.id, ac);
      f.executa(ac.signal)
        .catch((err: unknown) => {
          if (!ac.signal.aborted) console.error(`[altaveu] ${this.nom} ${f.id}:`, (err as Error)?.message ?? err);
        })
        .finally(() => {
          this.actives.delete(f.id);
          this.bomba();
        });
    }
  }
}

const g = globalThis as unknown as { __altaveuCua?: { preparar: CuaMemoria; render: CuaMemoria; fotograma: { ocupat: boolean }; iniciat: boolean } };
function cues() {
  g.__altaveuCua ??= {
    preparar: new CuaMemoria("preparar-recurs", Math.max(1, Number(process.env.ALTAVEU_CONCURRENCIA_PREPARAR) || 2)),
    render: new CuaMemoria("renderitzar", Math.max(1, Number(process.env.ALTAVEU_CONCURRENCIA_RENDER) || 1)),
    fotograma: { ocupat: false },
    iniciat: false,
  };
  return g.__altaveuCua;
}

/** Encua la preparació d'un recurs (o l'ampliació de l'interval descarregat). */
export async function encuarPreparacio(recursId: string, intent: number, ampliar?: { inici: number; fi: number } | null): Promise<void> {
  cues().preparar.afegeix(recursId, 3, (signal) => processarRecurs(recursId, ampliar ?? null, { signal, intent }));
}

/** Encua el render d'una exportació. Les previsualitzacions (360p) passen davant. */
export async function encuarRender(exportId: string, intent: number): Promise<void> {
  let prioritat = 2;
  try {
    const { prisma } = await import("../prisma");
    const e = await prisma.videoExport.findUnique({ where: { id: exportId }, select: { tipus: true } });
    if (e?.tipus === "PREVISUALITZACIO") prioritat = 1;
  } catch {
    // Sense BD (tests): prioritat per defecte
  }
  cues().render.afegeix(exportId, prioritat, (signal) => renderitzarExport(exportId, { signal, intent }));
}

/** Avorta una feina pendent o en curs (recurs o exportació). */
export function abortar(id: string): void {
  const c = cues();
  if (!c.preparar.abortar(id)) c.render.abortar(id);
}

/** Posició (1 = la següent) de cada feina pendent, per id de recurs o d'exportació. */
export async function posicionsCua(): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const c = cues();
  c.preparar.posicions(out);
  c.render.posicions(out);
  return out;
}

/** Arrenca el worker (instrumentation-node.ts). Idempotent. */
export function startAltaveuWorker(): void {
  const c = cues();
  if (c.iniciat) return;
  c.iniciat = true;
  console.log("[altaveu] Cua en memòria (Fase 0: sense BullMQ ni represa)");
}

/**
 * Fotograma de comprovació: executa `fn` amb el semàfor propi (1) i un límit de
 * temps. Retorna null si ja n'hi ha un en curs (la ruta respon 429).
 */
export async function ambSemaforFotograma<T>(fn: (signal: AbortSignal) => Promise<T>, timeoutMs = 10_000): Promise<T | null> {
  const s = cues().fotograma;
  if (s.ocupat) return null;
  s.ocupat = true;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    return await fn(ac.signal);
  } finally {
    clearTimeout(timer);
    s.ocupat = false;
  }
}
