import { requireModuleAccess } from "@/lib/check-module-access";

export default async function CercaIaLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("cerca-ia");
  return <>{children}</>;
}
