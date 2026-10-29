import { describe, it, expect } from "vitest";
import http from "http";
import { AddressInfo } from "net";
import { DescarregaError, descarregaUrl, esIpInterna, nomAmbExtensio } from "@/lib/descarrega-url";

describe("descàrrega d'un enllaç (SSRF)", () => {
  it("classifica les adreces internes", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) expect(esIpInterna(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700::1111", "172.32.0.1"]) expect(esIpInterna(ip), ip).toBe(false);
  });

  it("rebutja enllaços interns, esquemes i ports no permesos", async () => {
    await expect(descarregaUrl("http://127.0.0.1/x.pdf", 1000)).rejects.toBeInstanceOf(DescarregaError);
    await expect(descarregaUrl("http://localhost/x.pdf", 1000)).rejects.toThrow(/intern/);
    await expect(descarregaUrl("http://169.254.169.254/latest/meta-data", 1000)).rejects.toThrow(/interna/);
    await expect(descarregaUrl("file:///etc/passwd", 1000)).rejects.toThrow(/http/);
    await expect(descarregaUrl("https://exemple.cat:8443/x.pdf", 1000)).rejects.toThrow(/ports/);
    await expect(descarregaUrl("no és un enllaç", 1000)).rejects.toThrow(/vàlid/);
  });

  it("no segueix redireccions cap a adreces internes", async () => {
    // Servidor local que redirigeix: la primera connexió ja es rebutja per ser interna
    const srv = http.createServer((_q, r) => { r.writeHead(302, { Location: "http://10.0.0.1/secret" }); r.end(); });
    await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
    const port = (srv.address() as AddressInfo).port;
    await expect(descarregaUrl(`http://127.0.0.1:${port}/`, 1000)).rejects.toBeInstanceOf(DescarregaError);
    srv.close();
  });

  it("dedueix l'extensió pel Content-Type", () => {
    expect(nomAmbExtensio("document", "application/pdf", [".pdf"])).toBe("document.pdf");
    expect(nomAmbExtensio("acta.pdf", "application/octet-stream", [".pdf"])).toBe("acta.pdf");
    expect(nomAmbExtensio("download", "application/vnd.openxmlformats-officedocument.wordprocessingml.document; charset=x", [".docx"])).toBe("download.docx");
  });
});
