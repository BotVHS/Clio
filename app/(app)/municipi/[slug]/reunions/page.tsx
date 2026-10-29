"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ReunionsLlista } from "@/components/municipi/reunions/ReunionsLlista";

export default function MunicipiReunionsPage() {
  const { can } = useMunicipi();
  if (!can("reunions")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet consultar les reunions d&apos;aquest municipi.</p>;
  }
  return <ReunionsLlista />;
}
