import { requireModuleAccess } from "@/lib/check-module-access";

export default async function ComptesMcpLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("mcp");
  return <>{children}</>;
}
