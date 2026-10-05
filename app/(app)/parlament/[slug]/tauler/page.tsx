"use client";

import { Suspense } from "react";
import { useParlament } from "@/components/parlament/ParlamentContext";
import { TaulerApp } from "@/components/parlament/tauler/TaulerApp";

export default function ParlamentTaulerPage() {
  const { can } = useParlament();
  if (!can("tauler")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure el tauler d&apos;aquest municipi.</p>;
  }
  return (
    <Suspense fallback={null}>
      <TaulerApp />
    </Suspense>
  );
}
