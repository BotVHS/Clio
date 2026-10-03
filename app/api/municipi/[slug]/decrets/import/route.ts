import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { extractAllPdfText } from "@/lib/pdf-extract";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { encuarEmbeddingsDecrets, encuarImportats } from "@/lib/municipi-decrets-ia-server";
import { empremtaDecret } from "@/lib/municipi-decrets-duplicats";
import type { ResultatImportDecret } from "@/lib/types";

/** Extracts text from a Word (.docx) buffer using mammoth. */
async function extractDocxText(buffer: Buffer): Promise<string> {
  const mammoth = await import("mammoth");
  const result = await mammoth.extractRawText({ buffer });
  return result.value || "";
}

/** Dispatches to the right extractor based on file extension. */
async function extractText(file: File, buffer: Buffer): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) return extractAllPdfText(buffer);
  if (name.endsWith(".docx")) return extractDocxText(buffer);
  if (name.endsWith(".doc")) {
    try { return await extractDocxText(buffer); } catch {
      throw new Error(".doc no suportat — converteix a .docx o .pdf");
    }
  }
  if (name.endsWith(".txt")) return buffer.toString("utf-8");
  throw new Error(`Format no suportat: ${file.name}`);
}

/** Guesses a title from the first non-empty line of the text. */
function guessTitleFromText(text: string, filename: string): string {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 10)) {
    if (line.length >= 10 && line.length <= 200) return line;
  }
  return filename.replace(/\.(pdf|docx?|txt)$/i, "").replace(/[_-]+/g, " ").trim();
}

/** Tries to detect a decree reference number (ex: "Decret 123/2026", "DA-45/2026"). */
function guessNumero(text: string): string | null {
  const m = text.match(/\b(?:decret|resoluci[oó])[\s.:ºn°]*(?:núm\.?|num\.?|n[ºo°])?\s*([0-9]{1,6}(?:[-\/][0-9A-Z]{1,8}){0,2})/i);
  return m ? m[1] : null;
}

const MESOS_CA: Record<string, number> = {
  "gener": 0, "febrer": 1, "març": 2, "marc": 2,
  "abril": 3, "maig": 4, "juny": 5, "juliol": 6,
  "agost": 7, "setembre": 8, "octubre": 9, "novembre": 10, "desembre": 11,
};

/** Extracts the signature/issue date from decree text (format: "DD de MES de YYYY"). */
function extractDate(text: string): Date | null {
  const normalized = text.replace(/[''`´]/g, "'");
  const re = /(\d{1,2})\s+d['e]\s*([a-zàçé]+)\s+de\s+(\d{4})/gi;

  let match: RegExpExecArray | null;
  let lastDate: Date | null = null;

  while ((match = re.exec(normalized)) !== null) {
    const day = parseInt(match[1], 10);
    const monthName = match[2].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    const year = parseInt(match[3], 10);
    const month = MESOS_CA[monthName] ?? MESOS_CA[match[2].toLowerCase()];
    if (month === undefined) continue;
    if (day < 1 || day > 31) continue;
    if (year < 2000 || year > 2100) continue;
    lastDate = new Date(Date.UTC(year, month, day));
  }

  return lastDate;
}

/** Límits de la importació: cada fitxer es llegeix sencer a memòria i passa per parsers pesats. */
const MAX_FITXER_BYTES = 15 * 1024 * 1024;
const MAX_FITXERS = 20;
/** Text desat per decret: l'anàlisi IA (model propi, context llarg) el llegeix sencer */
const MAX_TEXT = 300_000;
/** Cos total màxim (es comprova abans de llegir-lo, per Content-Length). */
const MAX_COS_BYTES = MAX_FITXERS * MAX_FITXER_BYTES;

/** Errors d'extracció que es poden mostrar a l'usuari; la resta, missatge genèric. */
function missatgeError(err: unknown): string {
  const msg = err instanceof Error ? err.message : "";
  return msg.startsWith(".doc no suportat") || msg.startsWith("Format no suportat") ? msg : "No s'ha pogut llegir el fitxer";
}

export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const espaiId = perm.access.espai.id;

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (contentLength > MAX_COS_BYTES) {
    return errorResponse(`La pujada supera el màxim (${MAX_FITXERS} fitxers de 15 MB)`, "PAYLOAD_TOO_LARGE", 413);
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return errorResponse("FormData invàlid", "BAD_REQUEST", 400);
  }

  const files = formData.getAll("files") as File[];
  if (!files.length) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);
  if (files.length > MAX_FITXERS) {
    return errorResponse(`Màxim ${MAX_FITXERS} fitxers per importació`, "VALIDATION_ERROR", 400);
  }

  const results: ResultatImportDecret[] = [];
  const SUPPORTED = /\.(pdf|docx|doc|txt)$/i;

  for (const file of files) {
    if (!SUPPORTED.test(file.name)) {
      results.push({ filename: file.name, ok: false, error: "Format no suportat (només PDF/DOCX/TXT)" });
      continue;
    }
    if (file.size > MAX_FITXER_BYTES) {
      results.push({ filename: file.name, ok: false, error: "Fitxer massa gran (màxim 15 MB)" });
      continue;
    }

    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      const text = await extractText(file, buffer);
      const contingut = text.slice(0, MAX_TEXT);
      const contingutHash = empremtaDecret(contingut, buffer);

      // Mateix contingut ja importat en aquest espai (també dins d'aquest lot,
      // perquè els fitxers es desen d'un en un): no es duplica ni es torna a analitzar
      const existent = await prisma.municipiDecret.findFirst({
        where: { espaiId, contingutHash },
        select: { id: true, titol: true, numero: true },
        orderBy: { createdAt: "asc" },
      });
      if (existent) {
        results.push({ filename: file.name, ok: false, duplicat: existent, error: "Ja importat" });
        continue;
      }

      const titol = guessTitleFromText(text, file.name);
      const numero = guessNumero(text);
      const parsedDate = extractDate(text);

      const decret = await prisma.municipiDecret.create({
        data: {
          titol,
          numero,
          data: parsedDate || new Date(),
          contingut,
          contingutHash,
          tags: [],
          temesPrincipals: [],
          fitxerNom: file.name,
          autorId: session.user.id,
          espaiId,
        },
      });

      results.push({ filename: file.name, ok: true, id: decret.id });
    } catch (err) {
      logger.error({ err, filename: file.name }, "Error important decret d'alcaldia");
      results.push({ filename: file.name, ok: false, error: missatgeError(err) });
    }
  }

  const created = results.filter((r) => r.ok).length;
  const duplicats = results.filter((r) => r.duplicat).length;
  const errors = results.filter((r) => !r.ok && !r.duplicat).length;

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "MUNICIPI_DECRET_IMPORT", resource: "MunicipiDecret",
    details: { espaiId, created, duplicats, errors, fitxers: files.length },
    outcome: errors > 0 ? "FAILURE" : "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  // Anàlisi IA automàtica dels decrets nous (si hi ha cap model configurat)
  const nous = results.filter((r) => r.ok && r.id).map((r) => r.id!);
  const encuatsIa = await encuarImportats(espaiId, nous);
  // Embeddings per al cercador semàntic (no esperen l'anàlisi IA)
  await encuarEmbeddingsDecrets(nous);

  return NextResponse.json({ created, duplicats, errors, results, encuatsIa });
}
