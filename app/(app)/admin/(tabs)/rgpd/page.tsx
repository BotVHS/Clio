import { requireModuleAccess } from "@/lib/check-module-access";
import { RgpdAdminPanel } from "@/components/admin/RgpdAdminPanel";

export default async function AdminRgpdPage() {
  await requireModuleAccess("admin.rgpd");
  return <RgpdAdminPanel />;
}
