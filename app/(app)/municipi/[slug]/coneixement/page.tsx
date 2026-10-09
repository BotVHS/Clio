"use client";

import { Suspense } from "react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ConeixementApp } from "@/components/municipi/coneixement/ConeixementApp";

export default function MunicipiConeixementPage() {
  const { can } = useMunicipi();
  if (!can("coneixement")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet consultar la Base de Coneixement d&apos;aquest municipi.</p>;
  }
  return (
    <Suspense fallback={<div className="max-w-6xl h-[120px] rounded-card bg-slate-200 animate-pulse motion-reduce:animate-none" />}>
      <ConeixementApp />
    </Suspense>
  );
}
