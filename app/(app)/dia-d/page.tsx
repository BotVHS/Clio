import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { LlistaEleccions } from "@/components/dia-d/eleccions/LlistaEleccions";

export const dynamic = "force-dynamic";

export default async function DiaDPage() {
  const session = await auth();
  let potCrear = false;
  if (session?.user) {
    potCrear = await hasPermission(session.user.id, session.user.role, "diad.configuracio", "EDIT").catch(() => false);
  }
  return <LlistaEleccions potCrear={potCrear} />;
}
