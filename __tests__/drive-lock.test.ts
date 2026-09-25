/**
 * Bloqueig d'edició i detecció de conflictes del Drive (lib/drive-lock-core.ts).
 */
import { describe, it, expect } from "vitest";
import {
  DRIVE_LOCK_TTL_MS,
  isLockLive,
  isLockedByOther,
  holdsLock,
  decideLockAcquire,
  canReleaseLock,
  decideContentSave,
  parseIsoDate,
  type DriveLockState,
} from "@/lib/drive-lock-core";

const NOW = new Date("2026-09-26T10:00:00.000Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);
const FREE: DriveLockState = { bloquejatPerId: null, bloquejatFins: null };
const lockBy = (id: string, fins: Date): DriveLockState => ({ bloquejatPerId: id, bloquejatFins: fins });

describe("isLockLive / isLockedByOther / holdsLock", () => {
  it("sense bloqueig → lliure", () => {
    expect(isLockLive(FREE, NOW)).toBe(false);
    expect(isLockedByOther(FREE, "a", NOW)).toBe(false);
    expect(holdsLock(FREE, "a", NOW)).toBe(false);
  });

  it("bloqueig caducat (o que caduca just ara) → lliure", () => {
    expect(isLockLive(lockBy("b", later(-1)), NOW)).toBe(false);
    expect(isLockLive(lockBy("b", NOW), NOW)).toBe(false);
    expect(isLockedByOther(lockBy("b", later(-1000)), "a", NOW)).toBe(false);
  });

  it("usuari sense data o data sense usuari → lliure", () => {
    expect(isLockLive({ bloquejatPerId: "b", bloquejatFins: null }, NOW)).toBe(false);
    expect(isLockLive({ bloquejatPerId: null, bloquejatFins: later(1000) }, NOW)).toBe(false);
  });

  it("bloqueig viu d'un altre / propi", () => {
    const l = lockBy("b", later(1000));
    expect(isLockedByOther(l, "a", NOW)).toBe(true);
    expect(isLockedByOther(l, "b", NOW)).toBe(false);
    expect(holdsLock(l, "b", NOW)).toBe(true);
    expect(holdsLock(l, "a", NOW)).toBe(false);
  });
});

describe("decideLockAcquire", () => {
  it("lliure → adquireix amb TTL de 2 minuts", () => {
    const d = decideLockAcquire(FREE, "a", { now: NOW });
    expect(d).toEqual({ action: "acquire", fins: later(DRIVE_LOCK_TTL_MS) });
    expect(DRIVE_LOCK_TTL_MS).toBe(120_000);
  });

  it("propi → renova", () => {
    const d = decideLockAcquire(lockBy("a", later(5_000)), "a", { now: NOW });
    expect(d).toEqual({ action: "acquire", fins: later(DRIVE_LOCK_TTL_MS) });
  });

  it("caducat d'un altre → adquireix", () => {
    expect(decideLockAcquire(lockBy("b", later(-1)), "a", { now: NOW }).action).toBe("acquire");
  });

  it("viu d'un altre → bloquejat, amb qui i fins quan", () => {
    const fins = later(60_000);
    expect(decideLockAcquire(lockBy("b", fins), "a", { now: NOW })).toEqual({ action: "blocked", holderId: "b", fins });
  });

  it("forçar només funciona per a administradors", () => {
    const l = lockBy("b", later(60_000));
    expect(decideLockAcquire(l, "a", { now: NOW, forcar: true }).action).toBe("blocked");
    expect(decideLockAcquire(l, "a", { now: NOW, isAdmin: true }).action).toBe("blocked");
    expect(decideLockAcquire(l, "a", { now: NOW, isAdmin: true, forcar: true }).action).toBe("acquire");
  });
});

describe("canReleaseLock", () => {
  it("qui el té o un administrador", () => {
    const l = lockBy("b", later(60_000));
    expect(canReleaseLock(l, "b", false)).toBe(true);
    expect(canReleaseLock(l, "a", false)).toBe(false);
    expect(canReleaseLock(l, "a", true)).toBe(true);
    expect(canReleaseLock(FREE, "a", true)).toBe(false);
  });
});

describe("decideContentSave", () => {
  const base = new Date("2026-09-26T09:00:00.000Z");
  const other = new Date("2026-09-26T09:30:00.000Z");
  const input = {
    lock: FREE,
    userId: "a",
    now: NOW,
    baseUpdatedAt: base as Date | null,
    currentUpdatedAt: base,
    contentChangedSinceBase: false,
  };

  it("sense canvis ni bloqueig → ok", () => {
    expect(decideContentSave(input)).toEqual({ ok: true });
  });

  it("sense baseUpdatedAt (clients antics) → no es comprova la versió", () => {
    expect(decideContentSave({ ...input, baseUpdatedAt: null, currentUpdatedAt: other, contentChangedSinceBase: true }))
      .toEqual({ ok: true });
  });

  it("el contingut ha canviat des de la base → 409", () => {
    expect(decideContentSave({ ...input, currentUpdatedAt: other, contentChangedSinceBase: true }))
      .toEqual({ ok: false, status: 409, reason: "CONFLICT" });
  });

  it("updatedAt diferent però només per metadades (IA, renomenar) → ok", () => {
    expect(decideContentSave({ ...input, currentUpdatedAt: other, contentChangedSinceBase: false })).toEqual({ ok: true });
  });

  it("un altre usuari té el bloqueig viu → 423 (fins i tot forçant)", () => {
    const lock = lockBy("b", later(60_000));
    expect(decideContentSave({ ...input, lock })).toEqual({ ok: false, status: 423, reason: "LOCKED" });
    expect(decideContentSave({ ...input, lock, forcar: true })).toEqual({ ok: false, status: 423, reason: "LOCKED" });
  });

  it("bloqueig caducat d'un altre → es pot desar", () => {
    expect(decideContentSave({ ...input, lock: lockBy("b", later(-1)) })).toEqual({ ok: true });
  });

  it("sobreescriure (forcar) només per a qui té el bloqueig", () => {
    const conflict = { ...input, currentUpdatedAt: other, contentChangedSinceBase: true, forcar: true };
    expect(decideContentSave({ ...conflict, lock: lockBy("a", later(60_000)) })).toEqual({ ok: true });
    expect(decideContentSave({ ...conflict, lock: FREE })).toEqual({ ok: false, status: 423, reason: "LOCK_REQUIRED" });
    expect(decideContentSave({ ...conflict, lock: lockBy("a", later(-1)) }))
      .toEqual({ ok: false, status: 423, reason: "LOCK_REQUIRED" });
  });
});

describe("parseIsoDate", () => {
  it("accepta ISO vàlids i rebutja la resta", () => {
    expect(parseIsoDate("2026-09-26T10:00:00.000Z")?.getTime()).toBe(NOW.getTime());
    expect(parseIsoDate("no és una data")).toBeNull();
    expect(parseIsoDate("")).toBeNull();
    expect(parseIsoDate(123)).toBeNull();
    expect(parseIsoDate(null)).toBeNull();
  });
});
