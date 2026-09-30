import { Suspense } from "react";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { isValidMunicipiSlug } from "@/lib/municipi-permissions";
import { LoginForm } from "@/components/auth/LoginForm";

async function nomEspai(slug: string): Promise<string | null> {
  if (!isValidMunicipiSlug(slug)) return null;
  const espai = await prisma.espaiMunicipal
    .findUnique({ where: { slug }, select: { nom: true, actiu: true } })
    .catch(() => null);
  return espai?.actiu ? espai.nom : null;
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const nom = await nomEspai(params.slug);
  return { title: nom ? `${nom} — Accés municipal` : "Accés municipal — Clio" };
}

/**
 * Login propi d'un municipi ({slug}.domini o /municipi/{slug} sense sessió).
 * Si l'espai no existeix o està desactivat es mostra el login genèric, sense
 * confirmar-ne l'existència.
 */
export default async function AccesMunicipiSlugPage({ params }: { params: { slug: string } }) {
  const nom = await nomEspai(params.slug);
  return (
    <Suspense fallback={null}>
      <LoginForm variant={{ kind: "municipi", nom }} />
    </Suspense>
  );
}
