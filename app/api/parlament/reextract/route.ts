import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { extractTextFromPdf } from "@/lib/pdf-extract";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

/** Parse a stored paginesPDF string back into URL + page range. */
function parsePaginesPDF(
  paginesPDF: string
): { url: string; start: number; end: number } | null {
  const urlMatch = paginesPDF.match(/^(https?:\/\/\S+?)(?:\s|\(|$)/);
  if (!urlMatch) return null;
  const url = urlMatch[1];
  const pagesMatch = paginesPDF.match(/P[àa]gines?\s+(\d+)(?:[–\-](\d+))?/i);
  if (!pagesMatch) return null;
  const start = parseInt(pagesMatch[1]);
  const end = pagesMatch[2] ? parseInt(pagesMatch[2]) : start;
  return { url, start, end };
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user)
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT")))
    return errorResponse("Accés denegat", "FORBIDDEN", 403);

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "PARLAMENT_REEXTRACT", resource: "Intervencio",
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  // Fetch all interventions that have a parseable paginesPDF
  const all = await prisma.intervencio.findMany({
    where: { paginesPDF: { not: null } },
    select: { id: true, politic: true, paginesPDF: true },
  });

  const withPdf = all
    .map((r) => ({ ...r, parsed: parsePaginesPDF(r.paginesPDF!) }))
    .filter((r) => r.parsed !== null) as Array<{
    id: string;
    politic: string;
    paginesPDF: string;
    parsed: { url: string; start: number; end: number };
  }>;

  const total = withPdf.length;

  // Stream ndjson progress
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: object) =>
        controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));

      send({ type: "start", total });

      const pdfCache = new Map<string, Buffer>();
      let updated = 0;
      let skipped = 0;
      let errors = 0;

      for (const item of withPdf) {
        try {
          const result = await extractTextFromPdf(
            item.parsed.url,
            item.parsed.start,
            item.parsed.end,
            pdfCache,
            item.politic
          );
          if (result) {
            await prisma.intervencio.update({
              where: { id: item.id },
              data: { textComplet: result.text },
            });
            updated++;
          } else {
            skipped++;
          }
        } catch (e) {
          errors++;
          console.error(`[reextract] Error ${item.id}:`, e);
        }
        send({ type: "progress", updated, skipped, errors, total });
      }

      send({ type: "done", updated, skipped, errors, total });
      controller.close();
    },
  });

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Transfer-Encoding": "chunked",
      "Cache-Control": "no-cache",
    },
  });
}
