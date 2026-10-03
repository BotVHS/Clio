"use client";

import { Suspense } from "react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { JuntaDetall } from "@/components/municipi/juntes/JuntaDetall";

export default function MunicipiJuntaPage({ params }: { params: { id: string } }) {
  const { can } = useMunicipi();
  if (!can("juntes")) return <p className="text-[13px] text-text-secondary">El teu rol no permet veure la Junta de Govern d&apos;aquest municipi.</p>;
  return (
    <Suspense fallback={<div className="max-w-5xl h-[260px] rounded-[16px] bg-slate-200 animate-pulse" />}>
      <JuntaDetall id={params.id} />
    </Suspense>
  );
}
