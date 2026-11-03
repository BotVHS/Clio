/**
 * Configuració global de Clio editable des d'Admin → Sistema (taula
 * ConfiguracioSistema: clau → valor). NOMÉS servidor.
 *
 * `valorSistema` és síncron (el criden funcions de configuració síncrones com
 * runpodPlensConfig): retorna el valor de la memòria cau i, si és vella, la
 * refresca en segon pla. Els camins que envien feina criden abans
 * `asseguraConfiguracioSistema()` perquè just després d'arrencar la memòria cau
 * encara és buida.
 */

export const CLAUS_SISTEMA = {
  /** Qui transcriu (plens, reunions, Parlament): AUTO | RUNPOD | LOCAL */
  TRANSCRIPCIO: "transcripcio.proveidor",
  /** Model de la correcció de transcripcions del Parlament: RUNPOD | RUNPOD_QUALITAT | LOCAL */
  REVISIO: "revisio.proveidor",
} as const;

const TTL_MS = 30_000;

type Estat = { valors: Map<string, string>; fins: number; carregant: Promise<void> | null };
const G = globalThis as unknown as { __configuracioSistema?: Estat };
const estat: Estat = (G.__configuracioSistema ??= { valors: new Map(), fins: 0, carregant: null });

async function refresca(): Promise<void> {
  const { prisma } = await import("./prisma");
  const files = await prisma.configuracioSistema.findMany({ select: { clau: true, valor: true } });
  estat.valors = new Map(files.map((f) => [f.clau, f.valor]));
  estat.fins = Date.now() + TTL_MS;
}

function refrescaUnCop(): Promise<void> {
  estat.carregant ??= refresca()
    .catch(() => {
      // BD no disponible: es reintenta d'aquí a una estona amb els valors que hi havia
      estat.fins = Date.now() + TTL_MS;
    })
    .finally(() => {
      estat.carregant = null;
    });
  return estat.carregant;
}

/** Valor desat (null: cap; s'usa el de l'entorn o el per defecte). */
export function valorSistema(clau: string): string | null {
  if (Date.now() > estat.fins) void refrescaUnCop();
  return estat.valors.get(clau) ?? null;
}

/** Garanteix que la memòria cau està carregada (abans d'enviar feina). */
export async function asseguraConfiguracioSistema(): Promise<void> {
  if (Date.now() > estat.fins) await refrescaUnCop();
}

export async function desaValorSistema(clau: string, valor: string, userId: string | null): Promise<void> {
  const { prisma } = await import("./prisma");
  await prisma.configuracioSistema.upsert({
    where: { clau },
    create: { clau, valor, actualitzatPerId: userId },
    update: { valor, actualitzatPerId: userId },
  });
  estat.valors.set(clau, valor);
}

/** Per als tests */
export function _fixaValorsSistema(valors: Record<string, string>): void {
  estat.valors = new Map(Object.entries(valors));
  estat.fins = Date.now() + 3_600_000;
}
