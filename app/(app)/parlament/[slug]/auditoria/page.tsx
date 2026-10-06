"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { AuditoriaPanel } from "@/components/parlament/configuracio/AuditoriaPanel";

export default function ParlamentAuditoriaPage() {
  const { apiBase, pot } = useParlament();
  if (!pot("auditoria.veure") && !pot("rols.editar")) {
    return <NoPermission>El teu rol no permet consultar l&apos;auditoria d&apos;aquest espai.</NoPermission>;
  }
  return (
    <div className="max-w-[1100px]">
      <AuditoriaPanel apiBase={apiBase} />
    </div>
  );
}
