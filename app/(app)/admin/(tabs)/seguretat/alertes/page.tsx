import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { AlertesSeguretatPanel } from "@/components/admin/AlertesSeguretatPanel";

/** Alertes d'accés anòmal (lib/anomaly-detector.ts) — només admins. */
export default async function AdminAlertesSeguretatPage() {
  const session = await auth();
  if (session?.user.role !== "ADMIN") redirect("/admin");
  return <AlertesSeguretatPanel />;
}
