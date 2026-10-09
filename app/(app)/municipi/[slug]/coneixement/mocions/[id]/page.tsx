"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { MocioArxiuDetall } from "@/components/municipi/coneixement/MocioArxiuDetall";

export default function MunicipiConeixementMocioPage() {
  const { can } = useMunicipi();
  const { id } = useParams<{ id: string }>();
  if (!can("coneixement")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet consultar la Base de Coneixement d&apos;aquest municipi.</p>;
  }
  return (
    <Suspense fallback={<div className="max-w-6xl h-[160px] rounded-card bg-slate-200 animate-pulse motion-reduce:animate-none" />}>
      <MocioArxiuDetall id={id} />
    </Suspense>
  );
}
