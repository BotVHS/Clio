"use client";

import { Suspense } from "react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { CercaUniversal } from "@/components/municipi/cerca/CercaUniversal";

export default function MunicipiCercaPage() {
  const { can } = useMunicipi();
  if (!can("plens") && !can("decrets") && !can("juntes")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet cercar en aquest municipi.</p>;
  }
  return (
    <Suspense fallback={<div className="max-w-5xl h-[120px] rounded-[16px] bg-slate-200 animate-pulse" />}>
      <CercaUniversal />
    </Suspense>
  );
}
