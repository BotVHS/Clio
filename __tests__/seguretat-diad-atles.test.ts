/**
 * Regressions de la revisió de seguretat i protecció de dades dels mòduls Dia D i Atles.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contextFitxaMinima, type PermisosAtlesEfectius } from "@/lib/atles-privacitat";
import { desxifraContacte, xifraContacte } from "@/lib/atles-contacte";
import { isEncrypted } from "@/lib/database-encryption";

const perm = (p: Partial<PermisosAtlesEfectius>): PermisosAtlesEfectius => ({
  atles: "VIEW", organs: "NONE", candidatures: "NONE", persones: "NONE", importar: false, exportar: false, configuracio: false, ...p,
});

describe("Atles: fitxa de persona sense atles.persones", () => {
  it("una persona privada sense càrrecs ni candidatures no és visible amb només atles.organs", () => {
    expect(contextFitxaMinima({ visibilitat: "PRIVADA", teCarrecs: false, teCandidatures: true }, perm({ organs: "VIEW" })).visible).toBe(false);
  });
  it("amb atles.organs es veu si té càrrecs, però no el sexe ni les candidatures", () => {
    const v = contextFitxaMinima({ visibilitat: "PRIVADA", teCarrecs: true, teCandidatures: true }, perm({ organs: "VIEW" }));
    expect(v).toEqual({ visible: true, carrecs: true, candidatures: false, sexe: false });
  });
  it("amb atles.candidatures es veu si és candidata (amb el sexe per a la paritat)", () => {
    expect(contextFitxaMinima({ visibilitat: "PRIVADA", teCarrecs: false, teCandidatures: true }, perm({ candidatures: "VIEW" }))).toEqual({ visible: true, carrecs: false, candidatures: true, sexe: true });
  });
  it("les persones públiques es veuen amb atles VIEW", () => {
    expect(contextFitxaMinima({ visibilitat: "PUBLICA", teCarrecs: false, teCandidatures: false }, perm({})).visible).toBe(true);
  });
  it("amb atles.persones, tot", () => {
    expect(contextFitxaMinima({ visibilitat: "PRIVADA", teCarrecs: false, teCandidatures: false }, perm({ persones: "VIEW" })).visible).toBe(true);
  });
});

describe("Atles: contacte xifrat en repòs", () => {
  const abans = process.env.ENCRYPTION_KEY;
  beforeEach(() => {
    process.env.ENCRYPTION_KEY = "a".repeat(64);
  });
  afterEach(() => {
    process.env.ENCRYPTION_KEY = abans;
    vi.unstubAllEnvs();
  });
  it("xifra i desxifra el telèfon i el correu", () => {
    const t = xifraContacte("600111222", "telefon")!;
    expect(isEncrypted(t)).toBe(true);
    expect(t).not.toContain("600111222");
    expect(desxifraContacte(t, "telefon")).toBe("600111222");
  });
  it("undefined no toca res; buit o null esborra", () => {
    expect(xifraContacte(undefined, "email")).toBeUndefined();
    expect(xifraContacte(null, "email")).toBeNull();
    expect(xifraContacte("  ", "email")).toBeNull();
  });
  it("no xifra dues vegades i llegeix els valors antics en clar", () => {
    const t = xifraContacte("a@b.cat", "email")!;
    expect(xifraContacte(t, "email")).toBe(t);
    expect(desxifraContacte("a@b.cat", "email")).toBe("a@b.cat");
  });
  it("a producció sense clau no desa el contacte en clar", () => {
    delete process.env.ENCRYPTION_KEY;
    vi.stubEnv("NODE_ENV", "production");
    expect(() => xifraContacte("600111222", "telefon")).toThrow();
  });
});

describe("Dia D: intents de PIN comptats abans de comparar", () => {
  it("els intents dins el límit es comparen; el cinquè incorrecte bloqueja", async () => {
    const { resultatIntentPin, MAX_INTENTS_PIN, BLOQUEIG_PIN_MS } = await import("@/lib/diad-acces-core");
    const ara = new Date("2026-10-14T10:00:00Z");
    expect(resultatIntentPin(1, true, ara)).toEqual({ resultat: "OK", data: null });
    expect(resultatIntentPin(MAX_INTENTS_PIN - 1, false, ara)).toEqual({ resultat: "INCORRECTE", data: null });
    const b = resultatIntentPin(MAX_INTENTS_PIN, false, ara);
    expect(b.resultat).toBe("BLOQUEJAT");
    expect(b.data).toEqual({ intentsFallits: 0, bloquejatFins: new Date(ara.getTime() + BLOQUEIG_PIN_MS) });
  });
  it("una petició simultània que supera el límit queda bloquejada encara que el PIN sigui correcte", async () => {
    const { resultatIntentPin, MAX_INTENTS_PIN } = await import("@/lib/diad-acces-core");
    expect(resultatIntentPin(MAX_INTENTS_PIN + 1, true).resultat).toBe("BLOQUEJAT");
    expect(resultatIntentPin(MAX_INTENTS_PIN + 30, false).resultat).toBe("BLOQUEJAT");
  });
});

describe("Dia D: galeta lligada al dispositiu", () => {
  it("sense User-Agent no se salta la comprovació", async () => {
    const { uaCoincideix } = await import("@/lib/diad-acces-core");
    expect(uaCoincideix("abc", "abc")).toBe(true);
    expect(uaCoincideix("abc", "xyz")).toBe(false);
    expect(uaCoincideix("abc", null)).toBe(false);
    expect(uaCoincideix(null, null)).toBe(true);
  });
});

describe("Espai municipal: vincle amb l'Atles", () => {
  it("un membre amb atles.vincle no pot canviar l'espai a un altre municipi", async () => {
    const { potVincularEspai } = await import("@/lib/atles-espai");
    const membre = { clioAdmin: false, adminAtlesGlobal: false, permisVincle: true, proposta: "08298" };
    expect(potVincularEspai({ ...membre, actual: "08298" }, "17079")).toBe(false);
    expect(potVincularEspai({ ...membre, actual: null }, "17079")).toBe(false);
    expect(potVincularEspai({ ...membre, actual: null }, "08298")).toBe(true);
    expect(potVincularEspai({ ...membre, actual: null, proposta: null }, "08298")).toBe(false);
    expect(potVincularEspai({ ...membre, permisVincle: false, actual: null }, "08298")).toBe(false);
  });
  it("els administradors de Clio o de l'Atles poden vincular qualsevol municipi", async () => {
    const { potVincularEspai } = await import("@/lib/atles-espai");
    expect(potVincularEspai({ clioAdmin: true, adminAtlesGlobal: false, permisVincle: false, actual: "08298", proposta: null }, "17079")).toBe(true);
    expect(potVincularEspai({ clioAdmin: false, adminAtlesGlobal: true, permisVincle: false, actual: "08298", proposta: null }, "17079")).toBe(true);
  });
});

describe("Dia D: war room només de lectura", () => {
  it("sense l'àmbit nacional (que ara només dona EDIT) no pot fer triatge", async () => {
    const { potActuar, potVeure } = await import("@/lib/diad-core");
    const el = { id: "i1", kind: "INCIDENCIA" as const, estat: "OBERTA" as const, nivellActual: "NACIONAL" as const, prioritat: "NORMAL" as const, municipiIne: "08187", comarcaCodi: "40" };
    const nomesLectura = { personaId: null, clauAssignacio: "u:1", ambits: [], warroom: true, warroomEdit: false };
    expect(potVeure(nomesLectura, el)).toBe(true);
    expect(potActuar(nomesLectura, el, "prioritat")).toBe(false);
    expect(potActuar(nomesLectura, el, "estat")).toBe(false);
    expect(potActuar({ ...nomesLectura, warroomEdit: true }, el, "prioritat")).toBe(true);
  });
});
