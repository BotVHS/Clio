import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { InvestigacioIndex } from "@/components/investigacio/InvestigacioIndex";

export const metadata = { title: "Investigació · Clio" };

export default async function InvestigacioPage() {
  const session = await auth();
  const user = session!.user;
  const [canEdit, canDelete, canLlistes] = await Promise.all([
    hasPermission(user.id, user.role, "investigacio", "EDIT"),
    hasPermission(user.id, user.role, "investigacio.eliminar", "EDIT"),
    hasPermission(user.id, user.role, "investigacio.llistes", "EDIT"),
  ]);
  return <InvestigacioIndex canEdit={canEdit} canDelete={canDelete} canLlistes={canLlistes} />;
}
