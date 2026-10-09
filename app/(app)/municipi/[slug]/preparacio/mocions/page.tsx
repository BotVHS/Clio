"use client";

import { Suspense } from "react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { MocionsLlista } from "@/components/municipi/mocions/MocionsLlista";

export default function MunicipiPreparacioMocionsPage() {
  const { can } = useMunicipi();
  if (!can("preparacio")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet preparar els plens d&apos;aquest municipi.</p>;
  }
  return (
    <Suspense fallback={<div className="max-w-5xl h-[120px] rounded-card bg-slate-200 animate-pulse motion-reduce:animate-none" />}>
      <MocionsLlista />
    </Suspense>
  );
}
