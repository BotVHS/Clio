"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { AuditoriaPanel } from "@/components/parlament/configuracio/AuditoriaPanel";

export default function ParlamentAuditoriaPage() {
  const { apiBase, can } = useParlament();
  if (!can("auditoria") && !can("rols", "EDIT")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet consultar l&apos;auditoria d&apos;aquest espai.</p>;
  }
  return (
    <div className="max-w-5xl">
      <AuditoriaPanel apiBase={apiBase} />
    </div>
  );
}
