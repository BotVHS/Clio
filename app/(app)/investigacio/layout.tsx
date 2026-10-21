import { requireModuleAccess } from "@/lib/check-module-access";
import "./investigacio.css";

export default async function InvestigacioLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("investigacio");
  return <>{children}</>;
}
