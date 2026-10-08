import { NextRequest } from "next/server";
import { ambActor } from "@/lib/programa/api";
import { ProgramaError } from "@/lib/programa/servei";
import { DOCUMENTS_PROGRAMA, FORMATS_DOC, generarDocumentPrograma, respostaDocument, type DocumentProgramaTipus, type FormatDoc } from "@/lib/programa/documents";

type Params = { params: { slug: string; programaId: string } };

/** ?document=programa_complet|argumentari&format=md|html|docx[&nomesAprovats=0|1][&incloureEnRevisio=1][&fragment=1] */
export async function GET(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const sp = req.nextUrl.searchParams;
    const document = (sp.get("document") ?? "programa_complet") as DocumentProgramaTipus;
    const format = (sp.get("format") ?? "html") as FormatDoc;
    if (!DOCUMENTS_PROGRAMA.includes(document)) throw new ProgramaError("Tipus de document no vàlid", "BAD_INPUT");
    if (!FORMATS_DOC.includes(format)) throw new ProgramaError("Format no vàlid (md, html o docx)", "BAD_INPUT");
    const na = sp.get("nomesAprovats");
    const doc = await generarDocumentPrograma(actor, params.programaId, document, format, {
      nomesAprovats: na === "1" ? true : na === "0" ? false : undefined,
      incloureEnRevisio: sp.get("incloureEnRevisio") === "1",
      fragment: format === "html" && sp.get("fragment") === "1",
    });
    return respostaDocument(doc);
  });
}
