import { requireModuleAccess } from "@/lib/check-module-access";

export default async function CercaLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("cerca");
  return <>{children}</>;
}
