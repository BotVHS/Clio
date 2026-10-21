import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { Espai } from "@/components/investigacio/Espai";

export const metadata = { title: "Investigació · Clio" };

export default async function InvestigacioEspaiPage({ params }: { params: { id: string } }) {
  const session = await auth();
  const user = session!.user;
  const canEdit = await hasPermission(user.id, user.role, "investigacio", "EDIT");
  return <Espai id={params.id} canEdit={canEdit} />;
}
