import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { permisosTaulerJovent } from "@/lib/jovent-tauler-access";
import { JoventTauler } from "@/components/jovent/JoventTauler";

export const dynamic = "force-dynamic";

/** Tauler kanban i sprints del Jovent (un únic tauler compartit per tot el mòdul). */
export default async function JoventTaulerPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const permisos = await permisosTaulerJovent(session.user);
  if (!permisos.veure) redirect("/jovent");
  return <JoventTauler canEdit={permisos.editar} canSprints={permisos.sprints} />;
}
