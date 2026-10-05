"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { ParlamentMembresPanel } from "@/components/parlament/ParlamentMembresPanel";

export default function ParlamentMembresPage() {
  const { apiBase, can, clioAdmin } = useParlament();
  if (!can("membres")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure els membres d&apos;aquest espai.</p>;
  }
  return (
    <div className="max-w-4xl">
      <ParlamentMembresPanel apiBase={apiBase} canEdit={can("membres", "EDIT")} clioAdmin={clioAdmin} />
    </div>
  );
}
