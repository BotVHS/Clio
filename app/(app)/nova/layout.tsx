import { requireModuleAccess } from "@/lib/check-module-access";

export default async function NovaIntervencioLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("intervencions.crear", "EDIT");
  return <>{children}</>;
}
