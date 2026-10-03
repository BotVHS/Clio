import { NextRequest, NextResponse } from "next/server";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { llistarJuntes } from "@/lib/municipi-juntes-server";

/** GET ?desde=YYYY-MM-DD&fins=YYYY-MM-DD → { items: JuntaLlista[] } */
export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "juntes", "VIEW");
  if (!perm.ok) return perm.response;
  const sp = req.nextUrl.searchParams;
  const data = (k: string) => {
    const v = sp.get(k);
    const d = v ? new Date(v) : null;
    return d && !isNaN(d.getTime()) ? d : null;
  };
  const items = await llistarJuntes(perm.access.espai.id, { desde: data("desde"), fins: data("fins") });
  return NextResponse.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
}
