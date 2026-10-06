"use client";

import { Suspense } from "react";
import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { TaulerApp } from "@/components/parlament/tauler/TaulerApp";

export default function ParlamentTaulerPage() {
  const { can } = useParlament();
  if (!can("tauler")) {
    return <NoPermission>El teu rol no permet veure el tauler d&apos;aquest espai.</NoPermission>;
  }
  return (
    <Suspense fallback={null}>
      <TaulerApp />
    </Suspense>
  );
}
