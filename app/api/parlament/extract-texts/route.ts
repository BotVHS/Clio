import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { getParlamentPersons } from "@/lib/parlament";
import type { ParlamentIntervencio } from "@/lib/parlament";
import { fetchAllPersonInterventions } from "@/lib/parlament-fetch";
import { extractTextFromPdf } from "@/lib/pdf-extract";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

function parseDataReunio(data: string): Date | null {
  const m = data.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  return new Date(
    `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}T00:00:00.000Z`
  );
}

async function findExistingWithoutText(
  item: ParlamentIntervencio,
  data: Date
): Promise<{ id: string } | null> {
  return prisma.intervencio.findFirst({
    where: {
      politic: item.intervinent,
      textComplet: null,
      data: {
        gte: new Date(data.getTime()),
        lt: new Date(data.getTime() + 86_400_000),
      },
      OR: [
        { resum: item.descripcio || undefined },
        { tags: { has: item.expedient } },
      ],
    },
    select: { id: true },
  });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user)
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN")
    return errorResponse("Accés denegat", "FORBIDDEN", 403);

  const sp = new URL(req.url).searchParams;
  const personIdFilter = sp.get("personId");

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "PARLAMENT_EXTRACT_TEXTS", resource: "Intervencio",
    details: { personId: personIdFilter ?? "all" },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  const allPersons = await getParlamentPersons();
  const personsToProcess = personIdFilter
    ? allPersons.filter((p) => p.id === personIdFilter)
    : allPersons;

  if (personsToProcess.length === 0)
    return errorResponse("Persona no trobada", "NOT_FOUND", 404);

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(data) + "\n"));
        } catch {
          // client disconnected
        }
      };

      let totalUpdated = 0;
      let totalErrors = 0;

      for (const person of personsToProcess) {
        let items: ParlamentIntervencio[];
        try {
          items = await fetchAllPersonInterventions(
            person.codiPersona,
            person.nomCerca
          );
        } catch (err) {
          totalErrors++;
          send({
            personId: person.id,
            error: err instanceof Error ? err.message : "Error de connexió",
          });
          continue;
        }

        // Items that have a PDF (page numbers are resolved via the
        // expedient anchor as a fallback when parlament.cat hasn't
        // indexed dspcStartPage/dspcEndPage yet)
        const withPdf = items.filter((i) => i.pdfUrl);

        send({ personId: person.id, total: withPdf.length, processed: 0, updated: 0 });

        const pdfCache = new Map<string, Buffer>();
        let personUpdated = 0;

        for (let i = 0; i < withPdf.length; i++) {
          const item = withPdf[i];
          try {
            const data = parseDataReunio(item.data);
            if (!data) continue;

            const existing = await findExistingWithoutText(item, data);
            if (!existing) continue;

            const result = await extractTextFromPdf(
              item.pdfUrl!,
              item.dspcStartPage,
              item.dspcEndPage,
              pdfCache,
              item.intervinent,
              item.expedient
            );

            if (result) {
              const pageRef =
                result.startPage === result.endPage
                  ? `Pàgina ${result.startPage}`
                  : `Pàgines ${result.startPage}-${result.endPage}`;
              await prisma.intervencio.update({
                where: { id: existing.id },
                data: {
                  textComplet: result.text,
                  paginesPDF: `${item.pdfUrl} (${pageRef})`,
                },
              });
              personUpdated++;
              totalUpdated++;
            }
          } catch (err) {
            totalErrors++;
            console.error(`PDF extract error for ${item.expedient}:`, err);
          }

          send({
            personId: person.id,
            total: withPdf.length,
            processed: i + 1,
            updated: personUpdated,
          });
        }
      }

      send({ done: true, updated: totalUpdated, errors: totalErrors });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
