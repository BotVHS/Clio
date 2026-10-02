"use client";

import { Suspense } from "react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { AnalisiIAApp } from "@/components/municipi/plens/ia/AnalisiIAApp";

export default function MunicipiPlensIAPage() {
  const { can } = useMunicipi();
  if (!can("plens")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure les anàlisis dels plens d&apos;aquest municipi.</p>;
  }
  return (
    <Suspense fallback={null}>
      <AnalisiIAApp />
    </Suspense>
  );
}
