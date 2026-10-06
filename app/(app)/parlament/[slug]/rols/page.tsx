"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { ParlamentRolsPanel } from "@/components/parlament/ParlamentRolsPanel";

export default function ParlamentRolsPage() {
  const { apiBase, can } = useParlament();
  if (!can("rols", "EDIT")) {
    return <NoPermission>El teu rol no permet gestionar els rols d&apos;aquest espai.</NoPermission>;
  }
  return (
    <div className="max-w-[960px]">
      <ParlamentRolsPanel apiBase={apiBase} />
    </div>
  );
}
