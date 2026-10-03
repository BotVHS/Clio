"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { PreparacioApp } from "@/components/municipi/preparacio/PreparacioApp";

export default function MunicipiPreparacioDetallPage() {
  const { can } = useMunicipi();
  const { id } = useParams<{ id: string }>();
  if (!can("preparacio")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet preparar els plens d&apos;aquest municipi.</p>;
  }
  return (
    <Suspense fallback={<div className="max-w-6xl h-[160px] rounded-card bg-slate-200 animate-pulse motion-reduce:animate-none" />}>
      <PreparacioApp id={id} />
    </Suspense>
  );
}
