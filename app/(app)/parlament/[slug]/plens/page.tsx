"use client";

import { Suspense } from "react";
import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission, SkeletonRows } from "@/components/parlament/ui";
import { PlensApp } from "@/components/parlament/sessions/PlensApp";

export default function ParlamentPlensPage() {
  const { can } = useParlament();
  if (!can("plens")) {
    return <NoPermission>El teu rol no permet veure les sessions plenàries en aquest espai.</NoPermission>;
  }
  return (
    <Suspense fallback={<SkeletonRows rows={6} avatar={false} />}>
      <PlensApp />
    </Suspense>
  );
}
