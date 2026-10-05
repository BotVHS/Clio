"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { ParlamentRolsPanel } from "@/components/parlament/ParlamentRolsPanel";

export default function ParlamentRolsPage() {
  const { apiBase, can } = useParlament();
  if (!can("rols", "EDIT")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet gestionar els rols d&apos;aquest espai.</p>;
  }
  return (
    <div className="max-w-4xl">
      <ParlamentRolsPanel apiBase={apiBase} />
    </div>
  );
}
