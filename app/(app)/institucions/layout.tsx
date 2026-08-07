import { requireModuleAccess } from "@/lib/check-module-access";

export default async function InstitucionsLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("institucions");
  return <>{children}</>;
}
