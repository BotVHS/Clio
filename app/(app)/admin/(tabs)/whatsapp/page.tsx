"use client";

import { useSession } from "next-auth/react";
import { WhatsAppPanel } from "@/components/admin/WhatsAppPanel";

export default function AdminWhatsAppPage() {
  const { data: session } = useSession();
  const isWhatsAppAdmin = session?.user?.email === "xlbert@proton.me";
  if (!isWhatsAppAdmin) return null;
  return <WhatsAppPanel />;
}
