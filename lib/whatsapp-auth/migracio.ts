/**
 * Migració automàtica de l'estat antic de WhatsApp (fitxers de
 * `useMultiFileAuthState`) a la BD.
 *
 * En arrencar es busquen fitxers de Baileys als directoris antics (per defecte
 * `<cwd>/whatsapp-storage` i el mateix `<cwd>`, més WHATSAPP_AUTH_DIR_ANTIC).
 * Si se'n troben amb un `creds.json`:
 *   1. s'importen totes les claus i, al final, les credencials (upsert idempotent:
 *      si s'interromp, la propera arrencada ho torna a fer des del principi);
 *   2. es verifica que `creds.json` és a la BD byte a byte i que hi ha totes les files;
 *   3. només llavors els fitxers es MOUEN (no s'esborren) a una carpeta de còpia
 *      `copia-whatsapp-auth-<data>` dins del mateix directori.
 * Si la BD ja té credencials no es toca res (els fitxers serien d'una altra sessió):
 * es registra un avís i es pot fer la neteja manual (scripts/whatsapp-neteja-fitxers.mjs).
 *
 * Només es toquen els fitxers amb nom de Baileys (analitzaNomFitxer): al directori
 * hi pot haver el docker-compose.yml, el .env, etc.
 */

import path from "path";
import { promises as fsp } from "fs";
import { analitzaNomFitxer, ID_CREDS, marcaTemps, NOM_FITXER_CREDS, TIPUS_CREDS, type FitxerAuth } from "./fitxers";
import { hiHaCredsGuardades, type FilaAuth, type MagatzemAuth } from "./estat-bd";

export interface FsMigracio {
  esDirectori(p: string): Promise<boolean>;
  /** Noms dels fitxers regulars que hi ha directament dins del directori. */
  llistaFitxers(dir: string): Promise<string[]>;
  llegeix(p: string): Promise<string>;
  creaDir(p: string): Promise<void>;
  mou(de: string, a: string): Promise<void>;
  escriu(p: string, text: string): Promise<void>;
}

export const fsNode: FsMigracio = {
  async esDirectori(p) {
    try {
      return (await fsp.stat(p)).isDirectory();
    } catch {
      return false;
    }
  },
  async llistaFitxers(dir) {
    const entrades = await fsp.readdir(dir, { withFileTypes: true });
    return entrades.filter((e) => e.isFile()).map((e) => e.name);
  },
  llegeix: (p) => fsp.readFile(p, "utf-8"),
  creaDir: async (p) => {
    await fsp.mkdir(p, { recursive: true });
  },
  mou: (de, a) => fsp.rename(de, a),
  escriu: (p, text) => fsp.writeFile(p, text, "utf-8"),
};

export interface RegistreMinim {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
}

export type ResultatMigracio =
  | { estat: "res" }
  | { estat: "omes-bd-amb-creds"; directori: string; fitxers: number }
  | { estat: "importat"; directori: string; importats: number; invalids: number; copia: string; moguts: number };

export interface OpcionsMigracio {
  fs?: FsMigracio;
  magatzem: MagatzemAuth;
  /** Directoris on buscar l'estat antic, per ordre de prioritat. */
  directoris: string[];
  ara?: Date;
  log?: RegistreMinim;
  concurrencia?: number;
}

/** Directoris antics per defecte: WHATSAPP_AUTH_DIR_ANTIC (separats per comes), <cwd>/whatsapp-storage i <cwd>. */
export function directorisAntics(cwd = process.cwd(), env: NodeJS.ProcessEnv = process.env): string[] {
  const extra = (env.WHATSAPP_AUTH_DIR_ANTIC ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set([...extra, path.join(cwd, "whatsapp-storage"), cwd].map((d) => path.resolve(d)))];
}

async function ambConcurrencia<T, R>(xs: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const res: R[] = new Array(xs.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, xs.length) }, async () => {
      while (i < xs.length) {
        const j = i++;
        res[j] = await fn(xs[j]);
      }
    })
  );
  return res;
}

const sense = { info() {}, warn() {} } satisfies RegistreMinim;

export async function migraEstatAntic(opts: OpcionsMigracio): Promise<ResultatMigracio> {
  const fs = opts.fs ?? fsNode;
  const log = opts.log ?? sense;
  const { magatzem } = opts;
  const concurrencia = opts.concurrencia ?? 32;

  for (const dir of opts.directoris) {
    if (!(await fs.esDirectori(dir))) continue;
    const noms = await fs.llistaFitxers(dir);
    const reconeguts: { nom: string; f: FitxerAuth }[] = [];
    for (const nom of noms) {
      const f = analitzaNomFitxer(nom);
      if (f) reconeguts.push({ nom, f });
    }
    if (reconeguts.length === 0) continue;
    if (!reconeguts.some((r) => r.nom === NOM_FITXER_CREDS)) {
      log.warn(
        { directori: dir, fitxers: reconeguts.length },
        "[whatsapp] Fitxers de claus antics sense creds.json: no s'importen (vegeu scripts/whatsapp-neteja-fitxers.mjs)"
      );
      continue;
    }

    if (await hiHaCredsGuardades(magatzem)) {
      log.warn(
        { directori: dir, fitxers: reconeguts.length },
        "[whatsapp] La BD ja té una sessió de WhatsApp: no s'importen ni es mouen els fitxers antics (neteja manual amb scripts/whatsapp-neteja-fitxers.mjs)"
      );
      return { estat: "omes-bd-amb-creds", directori: dir, fitxers: reconeguts.length };
    }

    // Credencials: si són il·legibles no es fa res (millor no perdre la sessió que importar-la a mitges)
    const textCreds = await fs.llegeix(path.join(dir, NOM_FITXER_CREDS));
    let creds: unknown;
    try {
      creds = JSON.parse(textCreds);
    } catch {
      throw new Error(`[whatsapp] ${path.join(dir, NOM_FITXER_CREDS)} no és JSON vàlid: no es migra l'estat`);
    }
    if (!creds || typeof creds !== "object" || !("signedIdentityKey" in creds) || !("noiseKey" in creds)) {
      throw new Error(`[whatsapp] ${path.join(dir, NOM_FITXER_CREDS)} no té el format de credencials de Baileys: no es migra`);
    }

    log.info({ directori: dir, fitxers: reconeguts.length }, "[whatsapp] Important l'estat antic de WhatsApp a la BD");

    const claus = reconeguts.filter((r) => r.f.categoria !== "creds");
    let invalids = 0;
    const llegides = await ambConcurrencia(claus, concurrencia, async ({ nom, f }): Promise<FilaAuth | null> => {
      try {
        const text = await fs.llegeix(path.join(dir, nom));
        JSON.parse(text); // validació; es desa el text original (ja serialitzat amb BufferJSON)
        return { tipus: f.tipus, clauId: f.clauId, valor: text };
      } catch {
        invalids++;
        return null;
      }
    });
    const files = llegides.filter((x): x is FilaAuth => x !== null);

    // Primer les claus i les credencials al final: sense creds a la BD, la
    // propera arrencada torna a importar-ho tot (és idempotent).
    await magatzem.desa(files);
    await magatzem.desa([{ tipus: TIPUS_CREDS, clauId: ID_CREDS, valor: textCreds }]);

    // Verificació abans de moure res
    const credsBd = (await magatzem.llegeix(TIPUS_CREDS, [ID_CREDS])).get(ID_CREDS);
    if (credsBd !== textCreds) {
      throw new Error("[whatsapp] Verificació fallida: creds.json no s'ha desat correctament a la BD; no es mouen els fitxers");
    }
    const perTipus = new Map<string, string[]>();
    for (const f of files) {
      const ids = perTipus.get(f.tipus);
      if (ids) ids.push(f.clauId);
      else perTipus.set(f.tipus, [f.clauId]);
    }
    for (const [tipus, ids] of perTipus) {
      const trobats = await magatzem.llegeix(tipus, ids);
      const unics = new Set(ids);
      if (trobats.size !== unics.size) {
        throw new Error(
          `[whatsapp] Verificació fallida: ${unics.size - trobats.size} claus de tipus ${tipus} no són a la BD; no es mouen els fitxers`
        );
      }
    }

    // Còpia de seguretat: es mouen (no s'esborren) tots els fitxers reconeguts
    const copia = path.join(dir, `copia-whatsapp-auth-${marcaTemps(opts.ara ?? new Date())}`);
    await fs.creaDir(copia);
    let moguts = 0;
    await ambConcurrencia(reconeguts, concurrencia, async ({ nom }) => {
      try {
        await fs.mou(path.join(dir, nom), path.join(copia, nom));
        moguts++;
      } catch (e) {
        log.warn({ fitxer: nom, err: String(e) }, "[whatsapp] No s'ha pogut moure un fitxer antic a la còpia");
      }
    });
    await fs
      .escriu(
        path.join(copia, "LLEGEIX-M.txt"),
        [
          "Còpia de l'estat antic de WhatsApp (Baileys, useMultiFileAuthState).",
          `Importat a PostgreSQL (taula "WhatsAppAuthClau") el ${(opts.ara ?? new Date()).toISOString()}.`,
          `Fitxers importats: ${files.length + 1}; il·legibles: ${invalids}; moguts aquí: ${moguts}.`,
          "Quan hagis comprovat que el bot de WhatsApp continua connectat, pots esborrar aquesta carpeta.",
          "",
        ].join("\n")
      )
      .catch(() => undefined);

    log.info(
      { directori: dir, importats: files.length + 1, invalids, copia, moguts },
      "[whatsapp] Estat antic importat a la BD i fitxers moguts a la còpia"
    );
    return { estat: "importat", directori: dir, importats: files.length + 1, invalids, copia, moguts };
  }
  return { estat: "res" };
}
