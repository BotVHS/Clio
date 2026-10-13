/**
 * Estat d'autenticació de Baileys guardat a PostgreSQL (taula WhatsAppAuthClau).
 *
 * Substitueix `useMultiFileAuthState`, que creava un fitxer per clau (desenes de
 * milers de pre-key-*, session-*, lid-mapping-*…). Mateixa interfície
 * ({ state: { creds, keys: { get, set } }, saveCreds }) i mateixa serialització
 * (JSON amb BufferJSON), de manera que les dades importades dels fitxers antics
 * es poden fer servir tal qual.
 *
 * Les claus es guarden amb l'id normalitzat com el nom de fitxer de Baileys
 * (`/` → `__`, `:` → `-`): els fitxers antics no permeten recuperar l'id
 * original i així la importació i les lectures posteriors coincideixen.
 *
 * Les dependències de Baileys s'injecten (la importació de Baileys és dinàmica a
 * lib/whatsapp.ts per no carregar-la durant el build).
 */

import type { AuthenticationCreds, AuthenticationState, SignalDataTypeMap } from "@whiskeysockets/baileys";
import { ID_CREDS, TIPUS_CREDS, normalitzaIdClau, preKeysObsolets, PREKEYS_A_CONSERVAR_PER_DEFECTE } from "./fitxers";

export interface FilaAuth {
  tipus: string;
  clauId: string;
  /** JSON serialitzat amb BufferJSON.replacer */
  valor: string;
}

export interface RefClau {
  tipus: string;
  clauId: string;
}

/** Emmagatzematge clau-valor mínim (Prisma en producció, memòria als tests). */
export interface MagatzemAuth {
  llegeix(tipus: string, ids: string[]): Promise<Map<string, string>>;
  desa(files: FilaAuth[]): Promise<void>;
  esborra(claus: RefClau[]): Promise<void>;
  esborraTot(): Promise<void>;
  llistaIds(tipus: string): Promise<string[]>;
  compta(): Promise<number>;
}

export type DepsBaileys = Pick<typeof import("@whiskeysockets/baileys"), "BufferJSON" | "initAuthCreds" | "proto">;

const MIDA_LOT = 500;

function lots<T>(xs: T[], mida = MIDA_LOT): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += mida) out.push(xs.slice(i, i + mida));
  return out;
}

/** Deixa només l'última escriptura de cada clau (un INSERT … ON CONFLICT no admet duplicats). */
function deduplica<T extends RefClau>(files: T[]): T[] {
  const m = new Map<string, T>();
  for (const f of files) m.set(`${f.tipus}\u0000${f.clauId}`, f);
  return [...m.values()];
}

// ─── Implementació amb Prisma ─────────────────────────────────────────────────

type PrismaMinim = typeof import("../prisma").prisma;

export function creaMagatzemPrisma(prisma: PrismaMinim): MagatzemAuth {
  return {
    async llegeix(tipus, ids) {
      const res = new Map<string, string>();
      for (const lot of lots([...new Set(ids)], 1000)) {
        const files = await prisma.whatsAppAuthClau.findMany({
          where: { tipus, clauId: { in: lot } },
          select: { clauId: true, valor: true },
        });
        for (const f of files) res.set(f.clauId, f.valor);
      }
      return res;
    },
    async desa(files) {
      const uniques = deduplica(files);
      if (uniques.length === 0) return;
      await prisma.$transaction(
        lots(uniques).map(
          (lot) => prisma.$executeRaw`
            INSERT INTO "WhatsAppAuthClau" ("tipus", "clauId", "valor", "actualitzatAt")
            SELECT u.t, u.c, u.v, NOW()
            FROM UNNEST(${lot.map((f) => f.tipus)}::text[], ${lot.map((f) => f.clauId)}::text[], ${lot.map((f) => f.valor)}::text[]) AS u(t, c, v)
            ON CONFLICT ("tipus", "clauId") DO UPDATE SET "valor" = EXCLUDED."valor", "actualitzatAt" = NOW()`
        )
      );
    },
    async esborra(claus) {
      const uniques = deduplica(claus);
      if (uniques.length === 0) return;
      await prisma.$transaction(
        lots(uniques).map(
          (lot) => prisma.$executeRaw`
            DELETE FROM "WhatsAppAuthClau"
            WHERE ("tipus", "clauId") IN (
              SELECT u.t, u.c FROM UNNEST(${lot.map((f) => f.tipus)}::text[], ${lot.map((f) => f.clauId)}::text[]) AS u(t, c)
            )`
        )
      );
    },
    async esborraTot() {
      await prisma.whatsAppAuthClau.deleteMany({});
    },
    async llistaIds(tipus) {
      const files = await prisma.whatsAppAuthClau.findMany({ where: { tipus }, select: { clauId: true } });
      return files.map((f) => f.clauId);
    },
    async compta() {
      return prisma.whatsAppAuthClau.count();
    },
  };
}

// ─── Implementació en memòria (tests) ────────────────────────────────────────

export function creaMagatzemMemoria(inicial: FilaAuth[] = []): MagatzemAuth & { files: Map<string, FilaAuth> } {
  const files = new Map<string, FilaAuth>();
  const k = (t: string, c: string) => `${t}\u0000${c}`;
  for (const f of inicial) files.set(k(f.tipus, f.clauId), { ...f });
  return {
    files,
    async llegeix(tipus, ids) {
      const res = new Map<string, string>();
      for (const id of ids) {
        const f = files.get(k(tipus, id));
        if (f) res.set(id, f.valor);
      }
      return res;
    },
    async desa(fs) {
      for (const f of fs) files.set(k(f.tipus, f.clauId), { ...f });
    },
    async esborra(claus) {
      for (const c of claus) files.delete(k(c.tipus, c.clauId));
    },
    async esborraTot() {
      files.clear();
    },
    async llistaIds(tipus) {
      return [...files.values()].filter((f) => f.tipus === tipus).map((f) => f.clauId);
    },
    async compta() {
      return files.size;
    },
  };
}

// ─── Estat d'autenticació compatible amb useMultiFileAuthState ───────────────

export interface EstatAuthBd {
  state: AuthenticationState;
  saveCreds: () => Promise<void>;
  /** Esborra tot l'estat (logout): la propera connexió demanarà un QR nou. */
  esborraTot: () => Promise<void>;
  /** Esborra els pre-keys obsolets (vegeu limitPreKeysObsolets). Retorna quants n'ha esborrat. */
  purgaPreKeysObsolets: (conserva?: number) => Promise<number>;
}

/** Hi ha credencials guardades a la BD? */
export async function hiHaCredsGuardades(magatzem: MagatzemAuth): Promise<boolean> {
  const r = await magatzem.llegeix(TIPUS_CREDS, [ID_CREDS]);
  return r.has(ID_CREDS);
}

export async function creaEstatAuthBd(magatzem: MagatzemAuth, deps: DepsBaileys): Promise<EstatAuthBd> {
  const { BufferJSON, initAuthCreds, proto } = deps;
  const serialitza = (v: unknown) => JSON.stringify(v, BufferJSON.replacer);
  const deserialitza = (s: string) => JSON.parse(s, BufferJSON.reviver);

  // Les escriptures es fan en ordre (com el mutex per fitxer de useMultiFileAuthState):
  // dues actualitzacions de la mateixa clau no es poden creuar. Les lectures esperen
  // que s'hagin acabat les escriptures pendents.
  let cua: Promise<unknown> = Promise.resolve();
  // Després d'esborrar l'estat (logout), les escriptures tardanes del socket que
  // es tanca s'ignoren: si no, tornarien a desar les credencials antigues.
  let anulat = false;
  const enCua = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = cua.then(fn);
    cua = p.catch(() => undefined);
    return p;
  };

  const textCreds = (await magatzem.llegeix(TIPUS_CREDS, [ID_CREDS])).get(ID_CREDS);
  const creds: AuthenticationCreds = textCreds ? deserialitza(textCreds) : initAuthCreds();

  const state: AuthenticationState = {
    creds,
    keys: {
      get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
        await cua;
        const normPerId = new Map(ids.map((id) => [id, normalitzaIdClau(id)]));
        const files = await magatzem.llegeix(type, [...new Set(normPerId.values())]);
        const data: { [id: string]: SignalDataTypeMap[T] } = {};
        for (const id of ids) {
          const text = files.get(normPerId.get(id)!);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          let valor: any = text === undefined ? null : deserialitza(text);
          if (type === "app-state-sync-key" && valor) {
            valor = proto.Message.AppStateSyncKeyData.fromObject(valor);
          }
          data[id] = valor;
        }
        return data;
      },
      set: async (data) =>
        enCua(async () => {
          if (anulat) return;
          const desar: FilaAuth[] = [];
          const esborrar: RefClau[] = [];
          for (const tipus in data) {
            const perId = data[tipus as keyof SignalDataTypeMap];
            if (!perId) continue;
            for (const id in perId) {
              const valor = perId[id];
              const clauId = normalitzaIdClau(id);
              if (valor) desar.push({ tipus, clauId, valor: serialitza(valor) });
              else esborrar.push({ tipus, clauId });
            }
          }
          await magatzem.desa(desar);
          await magatzem.esborra(esborrar);
        }),
    },
  };

  return {
    state,
    saveCreds: () =>
      enCua(async () => {
        if (anulat) return;
        await magatzem.desa([{ tipus: TIPUS_CREDS, clauId: ID_CREDS, valor: serialitza(creds) }]);
      }),
    esborraTot: () => {
      anulat = true;
      return enCua(() => magatzem.esborraTot());
    },
    purgaPreKeysObsolets: (conserva = PREKEYS_A_CONSERVAR_PER_DEFECTE) =>
      enCua(async () => {
        if (anulat) return 0;
        const ids = await magatzem.llistaIds("pre-key");
        const obsolets = preKeysObsolets(ids, creds, conserva);
        await magatzem.esborra(obsolets.map((clauId) => ({ tipus: "pre-key", clauId })));
        return obsolets.length;
      }),
  };
}
