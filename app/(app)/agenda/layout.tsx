import { requireModuleAccess } from "@/lib/check-module-access";

export default async function AgendaLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("agenda");
  return <>{children}</>;
}
