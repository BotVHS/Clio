"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { MunicipiRolsPanel } from "@/components/municipi/MunicipiRolsPanel";

export default function MunicipiPermisosPage() {
  const { apiBase, can } = useMunicipi();
  if (!can("permisos", "EDIT")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet gestionar els rols i permisos d&apos;aquest municipi.</p>;
  }
  return (
    <div className="max-w-4xl">
      <MunicipiRolsPanel apiBase={apiBase} />
    </div>
  );
}
