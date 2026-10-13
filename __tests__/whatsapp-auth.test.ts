import { describe, it, expect, beforeAll } from "vitest";
import path from "path";
import {
  analitzaNomFitxer,
  classificaFitxers,
  limitPreKeysObsolets,
  normalitzaIdClau,
  nomFitxerClau,
  preKeysObsolets,
} from "@/lib/whatsapp-auth/fitxers";
import { creaEstatAuthBd, creaMagatzemMemoria, type DepsBaileys } from "@/lib/whatsapp-auth/estat-bd";
import { directorisAntics, migraEstatAntic, type FsMigracio } from "@/lib/whatsapp-auth/migracio";
import * as scriptNeteja from "../scripts/whatsapp-neteja-fitxers.mjs";

let baileys: DepsBaileys;
beforeAll(async () => {
  baileys = await import("@whiskeysockets/baileys");
}, 60_000);

const NOMS_MOSTRA = [
  "creds.json",
  "pre-key-1.json",
  "pre-key-1514.json",
  "pre-key-25000.json",
  "session-158106436776053_1.0.json",
  "lid-mapping-158106436776053_reverse.json",
  "lid-mapping-34666123456.json",
  "sender-key-120363000000000000@g.us--158106436776053_1--0.json",
  "sender-key-memory-120363000000000000@g.us.json",
  "app-state-sync-key-AAAAAKlb.json",
  "app-state-sync-version-regular_high.json",
  "device-list-34666123456.json",
  "tctoken-34666123456@s.whatsapp.net.json",
  "identity-key-158106436776053_1.0.json",
  "docker-compose.yml",
  ".env",
  "package.json",
  "pre-key-.json",
  "session-sense-extensio",
  "copia-whatsapp-auth-20261013-120000",
];

describe("fitxers de Baileys: reconeixement i classificació", () => {
  it("reconeix els tipus, inclòs sender-key-memory abans que sender-key", () => {
    expect(analitzaNomFitxer("creds.json")).toEqual({ categoria: "creds", tipus: "creds", clauId: "creds" });
    expect(analitzaNomFitxer("pre-key-1514.json")).toMatchObject({ tipus: "pre-key", clauId: "1514" });
    expect(analitzaNomFitxer("lid-mapping-158106436776053_reverse.json")).toMatchObject({
      tipus: "lid-mapping",
      clauId: "158106436776053_reverse",
    });
    expect(analitzaNomFitxer("sender-key-memory-1203@g.us.json")).toMatchObject({ tipus: "sender-key-memory", clauId: "1203@g.us" });
    expect(analitzaNomFitxer("sender-key-1203@g.us--55_1--0.json")).toMatchObject({ tipus: "sender-key" });
    expect(analitzaNomFitxer("app-state-sync-version-regular.json")).toMatchObject({ tipus: "app-state-sync-version" });
    expect(analitzaNomFitxer("app-state-sync-key-AAA.json")).toMatchObject({ tipus: "app-state-sync-key" });
  });

  it("no toca mai fitxers que no són de Baileys", () => {
    for (const nom of ["docker-compose.yml", ".env", "package.json", "pre-key-.json", "session-x", "creds.json.bak", "x/creds.json"]) {
      expect(analitzaNomFitxer(nom)).toBeNull();
    }
  });

  it("normalitza els ids com fixFileName de Baileys", () => {
    expect(normalitzaIdClau("1203@g.us::55_1::0")).toBe("1203@g.us--55_1--0");
    expect(normalitzaIdClau("a/b:c")).toBe("a__b-c");
    expect(nomFitxerClau("sender-key", "g::s")).toBe("sender-key-g--s.json");
    const f = analitzaNomFitxer(nomFitxerClau("session", "55_1:2.0"));
    expect(f).toMatchObject({ tipus: "session", clauId: normalitzaIdClau("55_1:2.0") });
  });

  it("calcula els pre-keys obsolets conservant la finestra recent i els no pujats", () => {
    const creds = { nextPreKeyId: 25001, firstUnuploadedPreKeyId: 25001 };
    expect(limitPreKeysObsolets(creds, 1624)).toBe(25001 - 1624);
    expect(preKeysObsolets(["1", "1514", "23376", "23377", "25000", "abc"], creds, 1624)).toEqual(["1", "1514", "23376"]);
    // No pujats: firstUnuploaded < next → el límit es calcula des del més petit
    expect(limitPreKeysObsolets({ nextPreKeyId: 3000, firstUnuploadedPreKeyId: 2000 }, 1000)).toBe(1000);
    // Sense creds o amb pocs pre-keys no s'esborra res
    expect(preKeysObsolets(["1", "2"], null)).toEqual([]);
    expect(preKeysObsolets(["1", "2"], { nextPreKeyId: 813, firstUnuploadedPreKeyId: 813 })).toEqual([]);
    expect(limitPreKeysObsolets({ nextPreKeyId: 5000 } as never)).toBeNull();
  });

  it("classifica un directori amb el docker-compose barrejat", () => {
    const c = classificaFitxers(NOMS_MOSTRA, { nextPreKeyId: 25001, firstUnuploadedPreKeyId: 25001 });
    expect(c.teCreds).toBe(true);
    expect(c.reconeguts).toHaveLength(14);
    expect(c.ignorats).toEqual(
      expect.arrayContaining(["docker-compose.yml", ".env", "package.json", "copia-whatsapp-auth-20261013-120000"])
    );
    expect(c.perCategoria["pre-key"]).toBe(3);
    expect(c.perCategoria["lid-mapping"]).toBe(2);
    expect(c.preKeysObsolets.sort()).toEqual(["pre-key-1.json", "pre-key-1514.json"]);
  });

  it("l'script de neteja classifica igual que la llibreria", () => {
    const credsList = [null, { nextPreKeyId: 25001, firstUnuploadedPreKeyId: 25001 }, { nextPreKeyId: 1700, firstUnuploadedPreKeyId: 1700 }];
    for (const creds of credsList) {
      for (const conserva of [0, 100, 1624]) {
        const a = classificaFitxers(NOMS_MOSTRA, creds, conserva);
        const b = scriptNeteja.classificaFitxers(NOMS_MOSTRA, creds, conserva);
        expect(b).toEqual(a);
      }
    }
    for (const nom of NOMS_MOSTRA) {
      const a = analitzaNomFitxer(nom);
      const b = scriptNeteja.analitzaNomFitxer(nom);
      expect(b === null ? null : b).toEqual(a === null ? null : { categoria: a.categoria, clauId: a.clauId });
    }
  });

  it("l'script llegeix els arguments (simulació per defecte)", () => {
    expect(scriptNeteja.llegeixArguments([])).toMatchObject({ aplica: false, nomesObsolets: false, directori: null });
    expect(scriptNeteja.llegeixArguments(["/dades", "--aplica", "--conserva=2000"])).toMatchObject({
      aplica: true,
      directori: "/dades",
      conserva: 2000,
    });
    expect(() => scriptNeteja.llegeixArguments(["--esborra"])).toThrow();
  });
});

describe("estat d'autenticació a la BD (BufferJSON)", () => {
  it("desa i recupera creds i claus amb Buffers", async () => {
    const magatzem = creaMagatzemMemoria();
    const e1 = await creaEstatAuthBd(magatzem, baileys);
    expect(e1.state.creds.registered).toBe(false);
    expect(Buffer.isBuffer(e1.state.creds.noiseKey.private)).toBe(true);
    await e1.saveCreds();

    const preKey = { public: Buffer.from([1, 2, 3]), private: Buffer.from([4, 5, 6]) };
    await e1.state.keys.set({
      "pre-key": { "7": preKey },
      session: { "55_1.0": new Uint8Array([9, 9]) },
      "sender-key": { "1203@g.us::55_1::0": Buffer.from("sk") },
      "lid-mapping": { "34666": "55", "55_reverse": "34666" },
    });

    // Es desa amb el format de fitxer de Baileys (BufferJSON, base64) i l'id normalitzat
    expect(magatzem.files.get("pre-key\u00007")!.valor).toBe(JSON.stringify(preKey, baileys.BufferJSON.replacer));
    expect(magatzem.files.has("sender-key\u00001203@g.us--55_1--0")).toBe(true);

    // Una connexió nova llegeix el mateix estat
    const e2 = await creaEstatAuthBd(magatzem, baileys);
    expect(e2.state.creds.registrationId).toBe(e1.state.creds.registrationId);
    expect(Buffer.compare(e2.state.creds.signedIdentityKey.public, e1.state.creds.signedIdentityKey.public)).toBe(0);
    const pk = await e2.state.keys.get("pre-key", ["7", "8"]);
    expect(Buffer.from(pk["7"].public)).toEqual(preKey.public);
    expect(pk["8"]).toBeNull();
    const sk = await e2.state.keys.get("sender-key", ["1203@g.us::55_1::0"]);
    expect(Buffer.from(sk["1203@g.us::55_1::0"]).toString()).toBe("sk");
    expect(await e2.state.keys.get("lid-mapping", ["55_reverse"])).toEqual({ "55_reverse": "34666" });

    // null esborra (removePreKey)
    await e2.state.keys.set({ "pre-key": { "7": null } });
    expect((await e2.state.keys.get("pre-key", ["7"]))["7"]).toBeNull();
  });

  it("app-state-sync-key es reconstrueix com a proto", async () => {
    const magatzem = creaMagatzemMemoria();
    const e = await creaEstatAuthBd(magatzem, baileys);
    await e.state.keys.set({
      "app-state-sync-key": { AAA: { keyData: Buffer.from([1, 2]), timestamp: 5 } as never },
    });
    const r = await e.state.keys.get("app-state-sync-key", ["AAA"]);
    expect(r.AAA).toBeInstanceOf(baileys.proto.Message.AppStateSyncKeyData);
    expect(Buffer.from(r.AAA.keyData!)).toEqual(Buffer.from([1, 2]));
  });

  it("purga els pre-keys obsolets i, després del logout, ignora escriptures tardanes", async () => {
    const magatzem = creaMagatzemMemoria();
    const e = await creaEstatAuthBd(magatzem, baileys);
    e.state.creds.nextPreKeyId = 3001;
    e.state.creds.firstUnuploadedPreKeyId = 3001;
    const pks: Record<string, { public: Buffer; private: Buffer }> = {};
    for (let i = 1; i <= 3000; i++) pks[String(i)] = { public: Buffer.from([1]), private: Buffer.from([2]) };
    await e.state.keys.set({ "pre-key": pks, session: { s: Buffer.from([1]) } });
    await e.saveCreds();

    expect(await e.purgaPreKeysObsolets(1000)).toBe(2000);
    const ids = await magatzem.llistaIds("pre-key");
    expect(ids).toHaveLength(1000);
    expect(Math.min(...ids.map(Number))).toBe(2001);
    expect(await magatzem.llistaIds("session")).toEqual(["s"]);

    await e.esborraTot();
    expect(await magatzem.compta()).toBe(0);
    await e.saveCreds();
    await e.state.keys.set({ session: { s: Buffer.from([1]) } });
    expect(await magatzem.compta()).toBe(0);
  });
});

// ─── Migració amb un sistema de fitxers simulat ──────────────────────────────

function fsSimulat(inicial: Record<string, string>, dirs: string[] = []) {
  const fitxers = new Map(Object.entries(inicial));
  const directoris = new Set(dirs);
  for (const p of fitxers.keys()) directoris.add(path.dirname(p));
  const fs: FsMigracio = {
    async esDirectori(p) {
      return directoris.has(p);
    },
    async llistaFitxers(dir) {
      return [...fitxers.keys()].filter((p) => path.dirname(p) === dir).map((p) => path.basename(p));
    },
    async llegeix(p) {
      const t = fitxers.get(p);
      if (t === undefined) throw new Error(`ENOENT ${p}`);
      return t;
    },
    async creaDir(p) {
      directoris.add(p);
    },
    async mou(de, a) {
      const t = fitxers.get(de);
      if (t === undefined) throw new Error(`ENOENT ${de}`);
      fitxers.delete(de);
      fitxers.set(a, t);
    },
    async escriu(p, text) {
      fitxers.set(p, text);
    },
  };
  return { fs, fitxers };
}

describe("migració de l'estat antic en fitxers", () => {
  const ARREL = "/projecte";
  const ANTIC = "/projecte/whatsapp-storage";
  const ara = new Date("2026-10-13T10:20:30Z");

  async function credsText(next = 3001) {
    const creds = baileys.initAuthCreds();
    creds.nextPreKeyId = next;
    creds.firstUnuploadedPreKeyId = next;
    return JSON.stringify(creds, baileys.BufferJSON.replacer);
  }

  it("importa creds i claus, verifica i mou els fitxers a la còpia sense tocar la resta", async () => {
    const creds = await credsText();
    const pk = JSON.stringify({ public: Buffer.from([1]), private: Buffer.from([2]) }, baileys.BufferJSON.replacer);
    const { fs, fitxers } = fsSimulat({
      [`${ARREL}/docker-compose.yml`]: "services: {}",
      [`${ARREL}/.env`]: "X=1",
      [`${ANTIC}/creds.json`]: creds,
      [`${ANTIC}/pre-key-1514.json`]: pk,
      [`${ANTIC}/lid-mapping-158106436776053_reverse.json`]: JSON.stringify("34666"),
      [`${ANTIC}/sender-key-1203@g.us--55_1--0.json`]: JSON.stringify(Buffer.from("sk"), baileys.BufferJSON.replacer),
      [`${ANTIC}/session-trencat.json`]: "{no és json",
      [`${ANTIC}/notes.txt`]: "no és de Baileys",
    });
    const magatzem = creaMagatzemMemoria();
    const r = await migraEstatAntic({ fs, magatzem, directoris: [ANTIC, ARREL], ara });

    expect(r).toMatchObject({ estat: "importat", directori: ANTIC, importats: 4, invalids: 1, moguts: 5 });
    const copia = `${ANTIC}/copia-whatsapp-auth-20261013-102030`;
    expect(r.estat === "importat" && r.copia).toBe(copia);

    // A la BD, amb el mateix contingut
    expect(magatzem.files.get("creds\u0000creds")!.valor).toBe(creds);
    expect(magatzem.files.get("pre-key\u00001514")!.valor).toBe(pk);
    expect(magatzem.files.has("session\u0000trencat")).toBe(false);

    // Els fitxers s'han mogut (no esborrat) i la resta és intacta
    expect(fitxers.has(`${ANTIC}/creds.json`)).toBe(false);
    expect(fitxers.get(`${copia}/creds.json`)).toBe(creds);
    expect(fitxers.get(`${copia}/session-trencat.json`)).toBe("{no és json");
    expect(fitxers.has(`${copia}/LLEGEIX-M.txt`)).toBe(true);
    expect(fitxers.get(`${ANTIC}/notes.txt`)).toBe("no és de Baileys");
    expect(fitxers.get(`${ARREL}/docker-compose.yml`)).toBe("services: {}");

    // L'estat importat es pot fer servir directament
    const e = await creaEstatAuthBd(magatzem, baileys);
    expect(e.state.creds.nextPreKeyId).toBe(3001);
    const sk = await e.state.keys.get("sender-key", ["1203@g.us::55_1::0"]);
    expect(Buffer.from(sk["1203@g.us::55_1::0"]).toString()).toBe("sk");

    // Segona arrencada: no hi ha res a fer
    expect(await migraEstatAntic({ fs, magatzem, directoris: [ANTIC, ARREL], ara })).toEqual({ estat: "res" });
  });

  it("troba els fitxers a l'arrel del cwd (bind mount del directori del projecte)", async () => {
    const creds = await credsText();
    const { fs, fitxers } = fsSimulat({
      [`${ARREL}/docker-compose.yml`]: "services: {}",
      [`${ARREL}/creds.json`]: creds,
      [`${ARREL}/pre-key-1.json`]: JSON.stringify({ public: Buffer.from([1]), private: Buffer.from([2]) }, baileys.BufferJSON.replacer),
    });
    const magatzem = creaMagatzemMemoria();
    const r = await migraEstatAntic({ fs, magatzem, directoris: [ANTIC, ARREL], ara });
    expect(r).toMatchObject({ estat: "importat", directori: ARREL, importats: 2, moguts: 2 });
    expect(fitxers.has(`${ARREL}/docker-compose.yml`)).toBe(true);
    expect(fitxers.has(`${ARREL}/copia-whatsapp-auth-20261013-102030/pre-key-1.json`)).toBe(true);
  });

  it("si la BD ja té una sessió no importa ni mou res", async () => {
    const { fs, fitxers } = fsSimulat({ [`${ANTIC}/creds.json`]: await credsText(), [`${ANTIC}/pre-key-1.json`]: "{}" });
    const magatzem = creaMagatzemMemoria([{ tipus: "creds", clauId: "creds", valor: "{\"existent\":true}" }]);
    const r = await migraEstatAntic({ fs, magatzem, directoris: [ANTIC], ara });
    expect(r).toEqual({ estat: "omes-bd-amb-creds", directori: ANTIC, fitxers: 2 });
    expect(magatzem.files.get("creds\u0000creds")!.valor).toBe("{\"existent\":true}");
    expect(fitxers.has(`${ANTIC}/creds.json`)).toBe(true);
  });

  it("sense creds.json no importa claus orfes; amb creds.json il·legible s'atura sense moure res", async () => {
    const orfes = fsSimulat({ [`${ANTIC}/pre-key-1.json`]: "{}" });
    const m1 = creaMagatzemMemoria();
    expect(await migraEstatAntic({ fs: orfes.fs, magatzem: m1, directoris: [ANTIC], ara })).toEqual({ estat: "res" });
    expect(await m1.compta()).toBe(0);
    expect(orfes.fitxers.has(`${ANTIC}/pre-key-1.json`)).toBe(true);

    const trencat = fsSimulat({ [`${ANTIC}/creds.json`]: "{trencat", [`${ANTIC}/pre-key-1.json`]: "{}" });
    const m2 = creaMagatzemMemoria();
    await expect(migraEstatAntic({ fs: trencat.fs, magatzem: m2, directoris: [ANTIC], ara })).rejects.toThrow(/JSON/);
    expect(trencat.fitxers.has(`${ANTIC}/creds.json`)).toBe(true);
    expect(await m2.compta()).toBe(0);
  });

  it("si la BD falla a mig camí no es mou cap fitxer i es pot reintentar", async () => {
    const { fs, fitxers } = fsSimulat({
      [`${ANTIC}/creds.json`]: await credsText(),
      [`${ANTIC}/pre-key-1.json`]: "{}",
    });
    const magatzem = creaMagatzemMemoria();
    const desaOriginal = magatzem.desa;
    let crides = 0;
    magatzem.desa = async (f) => {
      if (++crides === 2) throw new Error("BD caiguda");
      return desaOriginal(f);
    };
    await expect(migraEstatAntic({ fs, magatzem, directoris: [ANTIC], ara })).rejects.toThrow("BD caiguda");
    expect(fitxers.has(`${ANTIC}/creds.json`)).toBe(true);
    expect(magatzem.files.has("creds\u0000creds")).toBe(false);

    magatzem.desa = desaOriginal;
    expect(await migraEstatAntic({ fs, magatzem, directoris: [ANTIC], ara })).toMatchObject({ estat: "importat", importats: 2 });
  });

  it("directoris antics per defecte i WHATSAPP_AUTH_DIR_ANTIC", () => {
    expect(directorisAntics("/app", {} as NodeJS.ProcessEnv)).toEqual(["/app/whatsapp-storage", "/app"]);
    expect(directorisAntics("/app", { WHATSAPP_AUTH_DIR_ANTIC: "/dades/wa, /app" } as unknown as NodeJS.ProcessEnv)).toEqual([
      "/dades/wa",
      "/app",
      "/app/whatsapp-storage",
    ]);
  });
});
