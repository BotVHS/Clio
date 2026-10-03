"use client";

import { Suspense } from "react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { DecretsApp } from "@/components/municipi/decrets/DecretsApp";

export default function MunicipiDecretsPage() {
  const { can } = useMunicipi();
  // Sense aquest guard, un rol sense decrets veia l'esquelet i després «Cap decret importat» (l'API respon 403)
  if (!can("decrets")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure els decrets d&apos;aquest municipi.</p>;
  }
  return (
    <Suspense fallback={<div className="max-w-5xl h-[120px] rounded-[16px] bg-slate-200 animate-pulse" />}>
      <DecretsApp />
    </Suspense>
  );
}
