import { NextRequest } from "next/server";
import { ambActor } from "@/lib/programa/api";
import { ProgramaError } from "@/lib/programa/servei";
import { DOCUMENTS_PUNT, FORMATS_DOC, generarDocumentPunt, respostaDocument, type DocumentPuntTipus, type FormatDoc } from "@/lib/programa/documents";

type Params = { params: { slug: string; puntId: string } };

/** ?document=informe_treball|document_definitiu|fitxa_debat&format=md|html|docx[&incloureConfidencial=1][&fragment=1] */
export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const sp = req.nextUrl.searchParams;
    const document = (sp.get("document") ?? "document_definitiu") as DocumentPuntTipus;
    const format = (sp.get("format") ?? "html") as FormatDoc;
    if (!DOCUMENTS_PUNT.includes(document)) throw new ProgramaError("Tipus de document no vàlid", "BAD_INPUT");
    if (!FORMATS_DOC.includes(format)) throw new ProgramaError("Format no vàlid (md, html o docx)", "BAD_INPUT");
    // incloureConfidencial només s'aplica si l'actor pot editar (ho comprova generarDocumentPunt)
    const doc = await generarDocumentPunt(actor, params.puntId, document, format, {
      incloureConfidencial: sp.get("incloureConfidencial") === "1",
      fragment: format === "html" && sp.get("fragment") === "1",
    });
    return respostaDocument(doc);
  });
}
