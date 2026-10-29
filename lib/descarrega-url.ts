/**
 * Descàrrega d'un fitxer des d'un enllaç públic (eines MCP). NOMÉS servidor.
 *
 * Protecció SSRF: només http/https, ports 80/443, i el nom es resol abans de
 * connectar; si alguna adreça és interna (loopback, xarxa privada, link-local,
 * CGNAT, multicast...) es rebutja. La connexió es fa a l'adreça validada (no es
 * torna a resoldre: evita el «DNS rebinding»). Les redireccions es tornen a
 * validar, fins a 5. Límit de mida i de temps.
 */

import dns from "dns/promises";
import http from "http";
import https from "https";
import net from "net";
import path from "path";

export class DescarregaError extends Error {}

const MAX_REDIRECCIONS = 5;
const TIMEOUT_MS = 60_000;

/** Cert si una IP és d'una xarxa interna o especial (no s'hi pot connectar). */
export function esIpInterna(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  if (net.isIPv6(ip)) {
    const x = ip.toLowerCase();
    const mapejada = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapejada) return esIpInterna(mapejada[1]);
    return x === "::" || x === "::1" || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith("ff") || x.startsWith("2001:db8") || x.startsWith("64:ff9b");
  }
  return true;
}

async function resolSegura(host: string): Promise<{ address: string; family: 4 | 6 }> {
  if (net.isIP(host)) {
    if (esIpInterna(host)) throw new DescarregaError("L'enllaç apunta a una adreça interna");
    return { address: host, family: net.isIPv6(host) ? 6 : 4 };
  }
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new DescarregaError("L'enllaç apunta a un servidor intern");
  let adreces: Array<{ address: string; family: number }>;
  try {
    adreces = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new DescarregaError(`No es troba el servidor «${host}»`);
  }
  if (!adreces.length || adreces.some((a) => esIpInterna(a.address))) throw new DescarregaError("L'enllaç apunta a una adreça interna");
  return { address: adreces[0].address, family: adreces[0].family === 6 ? 6 : 4 };
}

function nomDeResposta(capcalera: string | undefined, url: URL): string {
  const cd = capcalera ?? "";
  const estrella = cd.match(/filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/);
  if (estrella) {
    try {
      return path.basename(decodeURIComponent(estrella[1].trim().replace(/^"|"$/g, "")));
    } catch {
      /* continua */
    }
  }
  const simple = cd.match(/filename\s*=\s*"?([^";]+)"?/);
  if (simple) return path.basename(simple[1].trim());
  try {
    return path.basename(decodeURIComponent(url.pathname)) || "document";
  } catch {
    return "document";
  }
}

const EXT_PER_TIPUS: Record<string, string> = {
  "application/pdf": ".pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "text/plain": ".txt",
  "text/markdown": ".md",
};

/** Afegeix l'extensió segons el Content-Type si el nom no en té cap de coneguda. */
export function nomAmbExtensio(nom: string, contentType: string | undefined, permeses: readonly string[]): string {
  const ext = path.extname(nom).toLowerCase();
  if (permeses.includes(ext)) return nom;
  const tipus = (contentType ?? "").split(";")[0].trim().toLowerCase();
  const deduida = EXT_PER_TIPUS[tipus];
  return deduida ? `${nom.replace(/\.+$/, "") || "document"}${deduida}` : nom;
}

/** Descarrega `url` (≤ maxBytes). Llença DescarregaError amb un missatge llegible. */
export async function descarregaUrl(urlText: string, maxBytes: number): Promise<{ nom: string; buffer: Buffer; contentType: string | null }> {
  let url: URL;
  try {
    url = new URL(urlText.trim());
  } catch {
    throw new DescarregaError("L'enllaç no és vàlid");
  }
  const limit = AbortSignal.timeout(TIMEOUT_MS);
  for (let salt = 0; salt <= MAX_REDIRECCIONS; salt++) {
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new DescarregaError("Només s'admeten enllaços http o https");
    if (url.username || url.password) throw new DescarregaError("L'enllaç no pot portar usuari ni contrasenya");
    const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
    if (port !== 80 && port !== 443) throw new DescarregaError("Només s'admeten els ports 80 i 443");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const ip = await resolSegura(host);
    const r = await new Promise<{ status: number; location?: string; disposition?: string; contentType?: string; buffer?: Buffer }>((resolve, reject) => {
      const mod = url.protocol === "https:" ? https : http;
      const req = mod.request(
        {
          protocol: url.protocol, hostname: host, port, path: `${url.pathname}${url.search}`, method: "GET", servername: net.isIP(host) ? undefined : host,
          headers: { "User-Agent": "Clio/1.0 (+descarrega d'originals)", Accept: "*/*" },
          // Connecta a l'adreça ja validada
          lookup: (_h, _o, cb) => cb(null, ip.address, ip.family),
          signal: limit,
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (status >= 300 && status < 400 && res.headers.location) {
            res.resume();
            return resolve({ status, location: res.headers.location });
          }
          if (status !== 200) {
            res.resume();
            return resolve({ status });
          }
          const declarada = Number(res.headers["content-length"] ?? 0);
          if (declarada > maxBytes) {
            res.destroy();
            return reject(new DescarregaError(`El fitxer supera ${Math.round(maxBytes / 1024 / 1024)} MB`));
          }
          const trossos: Buffer[] = [];
          let total = 0;
          res.on("data", (c: Buffer) => {
            total += c.length;
            if (total > maxBytes) {
              res.destroy();
              reject(new DescarregaError(`El fitxer supera ${Math.round(maxBytes / 1024 / 1024)} MB`));
            } else trossos.push(c);
          });
          res.on("end", () => resolve({ status, disposition: res.headers["content-disposition"], contentType: res.headers["content-type"], buffer: Buffer.concat(trossos) }));
          res.on("error", reject);
        }
      );
      req.on("error", (e) => reject(e instanceof DescarregaError ? e : new DescarregaError(limit.aborted ? "La descàrrega ha superat el temps màxim" : `No s'ha pogut descarregar: ${e.message}`)));
      req.end();
    });
    if (r.location) {
      url = new URL(r.location, url);
      continue;
    }
    if (r.status !== 200 || !r.buffer) throw new DescarregaError(`El servidor ha respost amb l'estat ${r.status}`);
    if (!r.buffer.length) throw new DescarregaError("El fitxer descarregat és buit");
    return { nom: nomDeResposta(r.disposition, url), buffer: r.buffer, contentType: r.contentType ?? null };
  }
  throw new DescarregaError("Massa redireccions");
}
