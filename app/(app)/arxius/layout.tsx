import { requireModuleAccess } from "@/lib/check-module-access";

export default async function ArxiusLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("drive");
  return <>{children}</>;
}
