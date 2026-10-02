import { NextResponse } from "next/server";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { encuarIndexacio, plensPerIndexar } from "@/lib/municipi-plens-index";
import type { IndexarResponse } from "@/lib/municipi-plens-cerca";

/** Encua la generació de l'índex de cerca dels plens que no en tenen (o hi tenen forats). */
export async function POST(_req: Request, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "plens", "EDIT");
  if (!perm.ok) return perm.response;
  const ids = await plensPerIndexar(perm.access.espai.id);
  ids.forEach(encuarIndexacio);
  return NextResponse.json({ encuats: ids.length } satisfies IndexarResponse);
}
