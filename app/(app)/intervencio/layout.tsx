import { requireModuleAccess } from "@/lib/check-module-access";

export default async function IntervencioLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("intervencions");
  return <>{children}</>;
}
