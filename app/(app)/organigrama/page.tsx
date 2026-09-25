import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { OrganigramaIndex } from "@/components/organigrama/OrganigramaIndex";

export const metadata = { title: "Organigrama · Clio" };

export default async function OrganigramaPage() {
  const session = await auth();
  const user = session!.user;
  const [canEdit, canDelete] = await Promise.all([
    hasPermission(user.id, user.role, "organigrama", "EDIT"),
    hasPermission(user.id, user.role, "organigrama.eliminar", "EDIT"),
  ]);
  return <OrganigramaIndex canEdit={canEdit} canDelete={canDelete} />;
}
