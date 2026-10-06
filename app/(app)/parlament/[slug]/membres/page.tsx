"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { ParlamentMembresPanel } from "@/components/parlament/ParlamentMembresPanel";

export default function ParlamentMembresPage() {
  const { apiBase, can, clioAdmin } = useParlament();
  if (!can("membres")) {
    return <NoPermission>El teu rol no permet veure els membres d&apos;aquest espai.</NoPermission>;
  }
  return (
    <div className="max-w-[960px]">
      <ParlamentMembresPanel apiBase={apiBase} canEdit={can("membres", "EDIT")} clioAdmin={clioAdmin} />
    </div>
  );
}
