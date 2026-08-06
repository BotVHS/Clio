import { requireModuleAccess } from "@/lib/check-module-access";

export default async function ConeixementLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("coneixement");
  return <>{children}</>;
}
