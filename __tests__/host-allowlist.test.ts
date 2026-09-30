import { describe, it, expect } from "vitest";
import { hostPermes, hostPublic, hostsDeConfianca, normalitzaHost } from "@/lib/host-allowlist";

const conf = hostsDeConfianca({ urls: ["https://clio.exemple.cat", undefined, "no és una url"], baseHosts: ["localhost"] });

describe("host-allowlist", () => {
  it("construeix els dominis de confiança", () => {
    expect(conf).toEqual(["clio.exemple.cat", "localhost"]);
    expect(normalitzaHost("Ripoll.Localhost:3000")).toBe("ripoll.localhost");
    expect(normalitzaHost("clio.exemple.cat.")).toBe("clio.exemple.cat");
  });
  it("accepta els dominis i els seus subdominis (amb port)", () => {
    expect(hostPermes("clio.exemple.cat", conf)).toBe(true);
    expect(hostPermes("ripoll.clio.exemple.cat", conf)).toBe(true);
    expect(hostPermes("localhost:3000", conf)).toBe(true);
    expect(hostPermes("ripoll.localhost:3000", conf)).toBe(true);
  });
  it("rebutja hosts aliens i trucs", () => {
    expect(hostPermes("evil.example.com", conf)).toBe(false);
    expect(hostPermes("clio.exemple.cat.evil.com", conf)).toBe(false);
    expect(hostPermes("evilclio.exemple.cat", conf)).toBe(false);
    expect(hostPermes("evil.com/clio.exemple.cat", conf)).toBe(false);
    expect(hostPermes("user@clio.exemple.cat", conf)).toBe(false);
    expect(hostPermes("", conf)).toBe(false);
    expect(hostPermes(null, conf)).toBe(false);
  });
  it("tria el host públic amb fallback", () => {
    expect(hostPublic("evil.com", "clio.exemple.cat", conf, "fb")).toBe("clio.exemple.cat");
    expect(hostPublic("ripoll.clio.exemple.cat, 10.0.0.1", "x", conf, "fb")).toBe("ripoll.clio.exemple.cat");
    expect(hostPublic("evil.com", "evil2.com", conf, "fb")).toBe("fb");
    expect(hostPublic(null, null, conf, "fb")).toBe("fb");
  });
});
