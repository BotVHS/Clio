import { AdminShell } from "@/components/admin/AdminShell";

export default function AdminTabsLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
