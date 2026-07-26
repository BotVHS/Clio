import { requireModuleAccess } from "@/lib/check-module-access";

export default async function PremsaLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("premsa");
  return <>{children}</>;
}
