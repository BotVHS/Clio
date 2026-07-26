import { requireModuleAccess } from "@/lib/check-module-access";

export default async function MunicipiLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("municipi");
  return <>{children}</>;
}
