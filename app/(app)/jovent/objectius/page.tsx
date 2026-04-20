import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ObjectiusConfig } from "@/components/jovent/ObjectiusConfig";

export const dynamic = "force-dynamic";

export default async function ObjectiusPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const isAdmin = session.user.role === "ADMIN";
  if (!isAdmin) redirect("/jovent");

  const objectius = await prisma.joventObjectiu.findMany({
    orderBy: [{ territori: "asc" }],
  });

  return (
    <ObjectiusConfig
      initialObjectius={objectius.map((o) => ({
        id:             o.id,
        territori:      o.territori ?? null,
        totalActius:    o.totalActius,
        moltActius:     o.moltActius,
        altesPerMes:    o.altesPerMes,
        maxSuperenEdat: o.maxSuperenEdat,
      }))}
    />
  );
}
