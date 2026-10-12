import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { veuPotencial } from "@/lib/jovent-potencial";
import { MilitantFormClient } from "@/components/jovent/MilitantFormClient";

export const dynamic = "force-dynamic";

export default async function NouMilitantPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const responsable = await prisma.joventResponsable.findUnique({
    where: { userId: session.user.id },
  });

  if (!responsable && session.user.role !== "ADMIN") redirect("/jovent/militants");

  const userRol: "ASSESSOR_GENERAL" | "CAP_TERRITORIAL" =
    session.user.role === "ADMIN"
      ? "ASSESSOR_GENERAL"
      : ((responsable?.rol ?? "CAP_TERRITORIAL") as "ASSESSOR_GENERAL" | "CAP_TERRITORIAL");

  const userTerritori = responsable?.territori ?? null;

  return (
    <MilitantFormClient
      userRol={userRol}
      userTerritori={userTerritori}
      userName={session.user.name ?? ""}
      ambPotencial={veuPotencial(session.user.role)}
    />
  );
}
