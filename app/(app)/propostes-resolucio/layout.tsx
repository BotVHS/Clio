import { requireModuleAccess } from "@/lib/check-module-access";

export default async function PropostesResolucioLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("propostes-resolucio");
  return <>{children}</>;
}
