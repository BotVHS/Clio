import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { parseRange, servirFitxerAmbRange } from "@/lib/http-range";

describe("parseRange", () => {
  it("sense capçalera: fitxer sencer", () => {
    expect(parseRange(null, 100)).toEqual({ tipus: "SENCER", start: 0, end: 99 });
  });
  it("rang obert i tancat", () => {
    expect(parseRange("bytes=0-", 100)).toEqual({ tipus: "PARCIAL", start: 0, end: 99 });
    expect(parseRange("bytes=10-19", 100)).toEqual({ tipus: "PARCIAL", start: 10, end: 19 });
    expect(parseRange("bytes=90-500", 100)).toEqual({ tipus: "PARCIAL", start: 90, end: 99 });
  });
  it("sufix", () => {
    expect(parseRange("bytes=-10", 100)).toEqual({ tipus: "PARCIAL", start: 90, end: 99 });
    expect(parseRange("bytes=-500", 100)).toEqual({ tipus: "PARCIAL", start: 0, end: 99 });
  });
  it("invàlids", () => {
    expect(parseRange("bytes=-", 100).tipus).toBe("INVALID");
    expect(parseRange("bytes=100-", 100).tipus).toBe("INVALID");
    expect(parseRange("bytes=20-10", 100).tipus).toBe("INVALID");
    expect(parseRange("bytes=0-1,5-6", 100).tipus).toBe("INVALID");
    expect(parseRange("items=0-1", 100).tipus).toBe("INVALID");
    expect(parseRange("bytes=-0", 100).tipus).toBe("INVALID");
  });
});

describe("servirFitxerAmbRange", () => {
  let dir: string;
  let fitxer: string;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "range-"));
    fitxer = path.join(dir, "a.bin");
    fs.writeFileSync(fitxer, Buffer.from("0123456789"));
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const req = (range?: string) => new Request("http://x/", { headers: range ? { range } : {} });

  it("200 sencer amb Content-Length i capçaleres pròpies", async () => {
    const r = await servirFitxerAmbRange(req(), fitxer, { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-length")).toBe("10");
    expect(r.headers.get("accept-ranges")).toBe("bytes");
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(await r.text()).toBe("0123456789");
  });
  it("206 parcial", async () => {
    const r = await servirFitxerAmbRange(req("bytes=2-4"), fitxer, {});
    expect(r.status).toBe(206);
    expect(r.headers.get("content-range")).toBe("bytes 2-4/10");
    expect(await r.text()).toBe("234");
  });
  it("HEAD sense cos", async () => {
    const r = await servirFitxerAmbRange(req("bytes=5-"), fitxer, {}, { head: true });
    expect(r.status).toBe(206);
    expect(r.headers.get("content-length")).toBe("5");
    expect(r.body).toBeNull();
  });
  it("416 i 404", async () => {
    const r = await servirFitxerAmbRange(req("bytes=50-"), fitxer, {});
    expect(r.status).toBe(416);
    expect(r.headers.get("content-range")).toBe("bytes */10");
    expect((await servirFitxerAmbRange(req(), path.join(dir, "no.bin"), {})).status).toBe(404);
  });
});
