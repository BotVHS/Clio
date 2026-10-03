"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { JuntesApp } from "@/components/municipi/juntes/JuntesApp";

export default function MunicipiJuntesPage() {
  const { can } = useMunicipi();
  if (!can("juntes")) return <p className="text-[13px] text-text-secondary">El teu rol no permet veure la Junta de Govern d&apos;aquest municipi.</p>;
  return <JuntesApp />;
}
