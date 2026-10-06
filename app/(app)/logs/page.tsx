import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { LogsClient } from "./LogsClient";

const LOGS_OWNER_EMAIL = "xlbert@proton.me";

export default async function LogsPage() {
  const session = await auth();
  // Propietari dels registres o qualsevol MASTER (no mentre impersona: es veu com l'usuari)
  if (!session?.user || (session.user.email !== LOGS_OWNER_EMAIL && !session.user.master)) {
    redirect("/");
  }

  return <LogsClient />;
}
