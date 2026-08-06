import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { indexPropostaResolucio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";
import { hasPermission } from "@/lib/permissions";
import { extractAllPdfText } from "@/lib/pdf-extract";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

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
    // .doc (binary, pre-2007) no és suportat per mammoth — provem mammoth igualment per si de cas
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
  // Fallback: use filename without extension
  return filename.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();
}

/** Tries to detect a PR reference number from text (e.g. "307/I", "210-00001/14"). */
function guessNumero(text: string): string | null {
  const m = text.match(/\b(\d{3,}(?:[-\/]\w+){1,3})\b/);
  return m ? m[1] : null;
}

/** Catalan month names → 0-indexed month number */
const MESOS_CA: Record<string, number> = {
  "gener": 0, "febrer": 1, "març": 2, "marc": 2,
  "abril": 3, "maig": 4, "juny": 5, "juliol": 6,
  "agost": 7, "setembre": 8, "octubre": 9, "novembre": 10, "desembre": 11,
};

/**
 * Extracts the presentation date from PR text. Common format:
 *   "Palau del Parlament, 9 d'octubre de 2024"
 *   "Palau del Parlament, 12 de gener de 2025"
 * Returns null if no date pattern is found.
 */
function extractDate(text: string): Date | null {
  // Normalize apostrophe variants
  const normalized = text.replace(/[''`´]/g, "'");

  // Pattern: optional "Palau del Parlament," prefix + "DD d(e|') MES de YYYY"
  // Capture: day, month name, year
  const re = /(?:Palau\s+del\s+Parlament[\s,]+)?(\d{1,2})\s+d['e]\s*([a-zàçé]+)\s+de\s+(\d{4})/gi;

  let match: RegExpExecArray | null;
  let lastDate: Date | null = null;

  // Find the LAST occurrence (most likely the signature date at the end)
  while ((match = re.exec(normalized)) !== null) {
    const day = parseInt(match[1], 10);
    const monthName = match[2].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    const year = parseInt(match[3], 10);

    // Try with and without accent removal for month lookup
    const month = MESOS_CA[monthName] ?? MESOS_CA[match[2].toLowerCase()];
    if (month === undefined) continue;
    if (day < 1 || day > 31) continue;
    if (year < 2000 || year > 2100) continue;

    lastDate = new Date(Date.UTC(year, month, day));
  }

  return lastDate;
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return errorResponse("FormData invàlid", "BAD_REQUEST", 400);
  }

  const files = formData.getAll("files") as File[];
  if (!files.length) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);

  const results: { filename: string; ok: boolean; id?: string; error?: string }[] = [];

  const SUPPORTED = /\.(pdf|docx|doc|txt)$/i;

  for (const file of files) {
    if (!SUPPORTED.test(file.name)) {
      results.push({ filename: file.name, ok: false, error: "Format no suportat (només PDF/DOCX/TXT)" });
      continue;
    }

    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      const text = await extractText(file, buffer);
      const titol = guessTitleFromText(text, file.name);
      const numero = guessNumero(text);
      const parsedDate = extractDate(text);

      const pr = await prisma.propostaResolucio.create({
        data: {
          titol,
          numero,
          data: parsedDate || new Date(),
          contingut: text.slice(0, 50000),
          tags: [],
          temesPrincipals: [],
          estat: "PRESENTADA",
          fitxerNom: file.name,
          autorId: session.user.id,
        },
      });

      try { await indexPropostaResolucio(pr); } catch (e) { logger.warn({ err: String(e) }, "Meilisearch index failed"); }

      results.push({ filename: file.name, ok: true, id: pr.id });
    } catch (err) {
      logger.error({ err, filename: file.name }, "Error important PR");
      results.push({ filename: file.name, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  const created = results.filter((r) => r.ok).length;
  const errors = results.filter((r) => !r.ok).length;

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "PROPOSTA_IMPORT", resource: "PropostaResolucio",
    details: { created, errors, fitxers: files.length },
    outcome: errors > 0 ? "FAILURE" : "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return NextResponse.json({ created, errors, results });
}
