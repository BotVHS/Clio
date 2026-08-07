"use client";

import { useUsers } from "@/lib/hooks";
import { AlertsPanel } from "@/components/ui/AlertsPanel";

export default function AdminAlertesPage() {
  const { data: users } = useUsers();
  return <AlertsPanel users={(users ?? []).map((u) => ({ id: u.id, name: u.name, email: u.email }))} />;
}
