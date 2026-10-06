"use client";

import { Suspense } from "react";
import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission, SkeletonRows } from "@/components/parlament/ui";
import { CercaApp } from "@/components/parlament/cerca/CercaApp";

export default function ParlamentCercaPage() {
  const { pot } = useParlament();
  if (!pot("cerca.veure")) {
    return <NoPermission>El teu rol no permet fer servir el cercador d&apos;aquest espai.</NoPermission>;
  }
  return (
    <Suspense fallback={<SkeletonRows rows={6} avatar={false} />}>
      <CercaApp />
    </Suspense>
  );
}
