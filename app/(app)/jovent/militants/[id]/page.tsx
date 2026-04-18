import { redirect, notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { MilitantFitxa } from "@/components/jovent/MilitantFitxa";

export const dynamic = "force-dynamic";

interface Props {
  params: { id: string };
}

export default async function MilitantFitxaPage({ params }: Props) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const responsable = await prisma.joventResponsable.findUnique({
    where: { userId: session.user.id },
  });

  if (!responsable && session.user.role !== "ADMIN") redirect("/");

  const militant = await prisma.militantJove.findUnique({
    where: { id: params.id },
    include: {
      notes: {
        orderBy: { createdAt: "desc" },
        select: { id: true, autorNom: true, autorRol: true, text: true, sensitiva: true, createdAt: true },
      },
      historial: {
        orderBy: { createdAt: "desc" },
        select: { id: true, accio: true, camp: true, valorAntic: true, valorNou: true, autorNom: true, createdAt: true },
      },
    },
  });

  if (!militant) notFound();

  // Territorial scoping for caps territorials
  if (
    responsable?.rol === "CAP_TERRITORIAL" &&
    responsable.territori &&
    militant.territori !== responsable.territori
  ) {
    redirect("/jovent/militants");
  }

  const data = {
    ...militant,
    dataNaix:  militant.dataNaix.toISOString(),
    dataAlta:  militant.dataAlta.toISOString(),
    notes: militant.notes.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })),
    historial: militant.historial.map((h) => ({ ...h, createdAt: h.createdAt.toISOString() })),
  };

  return (
    <MilitantFitxa
      militant={data}
      userName={session.user.name ?? ""}
      userRol={responsable?.rol ?? "ASSESSOR_GENERAL"}
    />
  );
}
