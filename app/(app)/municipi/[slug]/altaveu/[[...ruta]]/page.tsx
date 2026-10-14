import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { municipiBasePath } from "@/lib/municipi-access";
import { contextAltaveu } from "@/lib/altaveu/acces";
import { espaiPerSlug, potAltaveu } from "@/lib/altaveu/db";
import { ID_RE } from "@/lib/altaveu/api";
import { AltaveuApp } from "@/components/altaveu/AltaveuApp";
import { LlistaProjectes } from "@/components/altaveu/projectes/LlistaProjectes";
import { CuaExportacions } from "@/components/altaveu/exportacions/CuaExportacions";
import { PantallaMarca } from "@/components/altaveu/marca/PantallaMarca";
import { Calendari } from "@/components/altaveu/calendari/Calendari";
import MitjansPage from "@/app/(app)/altaveu/mitjans/page";
import EditorPage from "@/app/(app)/altaveu/p/[id]/page";
import { LlistaProjectesImatge } from "@/components/imatge/projectes/LlistaProjectesImatge";
import EditorImatgePage from "@/app/(app)/altaveu/imatge/p/[id]/page";

export const dynamic = "force-dynamic";

/**
 * Muntatge acotat d'Altaveu dins d'un espai municipal (docs/altaveu/v2-pla.md §3.6):
 * les mateixes pantalles que la secció global (/altaveu/**) amb l'àmbit fixat a
 * l'espai. És l'entrada dels comptes `municipiOnly` i del subdomini del municipi
 * (el middleware hi reescriu /altaveu/...). L'API (/api/altaveu/**) torna a
 * comprovar l'accés a cada petició.
 */
export default async function MunicipiAltaveuPage({ params }: { params: { slug: string; ruta?: string[] } }) {
  const session = await auth();
  if (!session?.user) redirect("/municipi");
  const ctx = await contextAltaveu(session);
  const espaiId = espaiPerSlug(ctx, params.slug);
  if (!espaiId) return <p className="text-[13px] text-text-secondary">El teu rol no permet fer servir Altaveu en aquest municipi.</p>;
  const espai = await prisma.espaiMunicipal.findUnique({ where: { id: espaiId }, select: { slug: true, nom: true } });
  if (!espai) notFound();
  const basePath = await municipiBasePath(espai.slug);

  const ruta = params.ruta ?? [];
  let pantalla: React.ReactNode;
  if (ruta.length === 0) {
    pantalla = (
      <Suspense>
        <LlistaProjectes />
      </Suspense>
    );
  } else if (ruta.length === 1 && ruta[0] === "exportacions") pantalla = <CuaExportacions />;
  else if (ruta.length === 1 && ruta[0] === "marca") pantalla = <PantallaMarca />;
  else if (ruta.length === 1 && ruta[0] === "calendari") pantalla = <Calendari />;
  else if (ruta.length === 1 && ruta[0] === "mitjans") pantalla = <MitjansPage />;
  else if (ruta.length === 2 && ruta[0] === "p" && ID_RE.test(ruta[1])) pantalla = <EditorPage params={{ id: ruta[1] }} />;
  else if (ruta.length === 1 && ruta[0] === "imatge") pantalla = <LlistaProjectesImatge />;
  else if (ruta.length === 3 && ruta[0] === "imatge" && ruta[1] === "p" && ID_RE.test(ruta[2])) pantalla = <EditorImatgePage params={{ id: ruta[2] }} />;
  else notFound();

  return (
    <AltaveuApp ambit={{ espai: { slug: espai.slug, nom: espai.nom }, arrel: `${basePath}/altaveu` }} pot={potAltaveu(ctx, espaiId)}>
      {pantalla}
    </AltaveuApp>
  );
}
