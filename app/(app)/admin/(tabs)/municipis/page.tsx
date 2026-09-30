import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { MunicipisAdminPanel } from "@/components/admin/MunicipisAdminPanel";

/** Gestió dels espais municipals: només administradors (no delegable). */
export default async function AdminMunicipisPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "ADMIN" || session.user.municipiOnly) redirect("/admin");
  return <MunicipisAdminPanel />;
}
