import { requireModuleAccess } from "@/lib/check-module-access";
import "./organigrama.css";

export default async function OrganigramaLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("organigrama");
  return <>{children}</>;
}
