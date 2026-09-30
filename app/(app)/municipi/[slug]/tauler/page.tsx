"use client";

import { Suspense } from "react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { TaulerApp } from "@/components/municipi/tauler/TaulerApp";

export default function MunicipiTaulerPage() {
  const { can } = useMunicipi();
  if (!can("tauler")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure el tauler d&apos;aquest municipi.</p>;
  }
  return (
    <Suspense fallback={null}>
      <TaulerApp />
    </Suspense>
  );
}
