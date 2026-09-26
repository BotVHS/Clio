import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { DriveTracaTool } from "@/components/drive/DriveTracaTool";

/**
 * Eina de traça de filtracions: a partir d'una còpia filtrada (PDF o imatge amb
 * marca d'aigua) identifica a qui es va lliurar. Només administradors.
 */
export default async function DriveTracaPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "ADMIN") redirect("/arxius");
  return <DriveTracaTool />;
}
