import { redirect, notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { veuPotencial } from "@/lib/jovent-potencial";
import { MilitantFormClient } from "@/components/jovent/MilitantFormClient";

export const dynamic = "force-dynamic";

interface Props {
  params: { id: string };
}

export default async function EditarMilitantPage({ params }: Props) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { id } = params;

  const responsable = await prisma.joventResponsable.findUnique({
    where: { userId: session.user.id },
  });

  if (!responsable && session.user.role !== "ADMIN") redirect("/jovent/militants");

  const militant = await prisma.militantJove.findUnique({
    where: { id },
    select: {
      id:        true,
      nom:       true,
      dataNaix:  true,
      municipi:  true,
      comarca:   true,
      territori: true,
      dataAlta:  true,
      estat:     true,
      activitat: true,
      // Potencial polític: només admins
      potencial: veuPotencial(session.user.role),
      etiquetes:     true,
      telefon:       true,
      emailContacte: true,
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

  const userRol: "ASSESSOR_GENERAL" | "CAP_TERRITORIAL" =
    session.user.role === "ADMIN"
      ? "ASSESSOR_GENERAL"
      : ((responsable?.rol ?? "CAP_TERRITORIAL") as "ASSESSOR_GENERAL" | "CAP_TERRITORIAL");

  const userTerritori = responsable?.territori ?? null;

  const data = {
    ...militant,
    dataNaix:  militant.dataNaix.toISOString(),
    dataAlta:  militant.dataAlta.toISOString(),
  };

  return (
    <MilitantFormClient
      militant={data}
      userRol={userRol}
      userTerritori={userTerritori}
      userName={session.user.name ?? ""}
      ambPotencial={veuPotencial(session.user.role)}
    />
  );
}
