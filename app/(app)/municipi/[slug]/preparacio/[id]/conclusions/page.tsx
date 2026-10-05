"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ConclusionsApp } from "@/components/municipi/conclusions/ConclusionsApp";

export default function MunicipiConclusionsPlePage() {
  const { can } = useMunicipi();
  const { id } = useParams<{ id: string }>();
  if (!can("preparacio")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet consultar les conclusions dels plens d&apos;aquest municipi.</p>;
  }
  return (
    <Suspense fallback={<div className="max-w-6xl h-[160px] rounded-card bg-slate-200 animate-pulse motion-reduce:animate-none" />}>
      <ConclusionsApp id={id} />
    </Suspense>
  );
}
