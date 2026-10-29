import { McpKeysAdminPanel } from "@/components/admin/McpKeysAdminPanel";
import { McpMetriquesPanel } from "@/components/admin/McpMetriquesPanel";

export default function AdminMcpPage() {
  return (
    <div className="space-y-32">
      <McpMetriquesPanel />
      <McpKeysAdminPanel />
    </div>
  );
}
