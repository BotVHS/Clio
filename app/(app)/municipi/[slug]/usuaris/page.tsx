"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { MunicipiMembresPanel } from "@/components/municipi/MunicipiMembresPanel";

export default function MunicipiUsuarisPage() {
  const { apiBase, can, clioAdmin } = useMunicipi();
  if (!can("membres")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure els usuaris d&apos;aquest municipi.</p>;
  }
  return (
    <div className="max-w-4xl">
      <MunicipiMembresPanel apiBase={apiBase} canEdit={can("membres", "EDIT")} clioAdmin={clioAdmin} />
    </div>
  );
}
