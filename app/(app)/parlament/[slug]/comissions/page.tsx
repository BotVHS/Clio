"use client";

import { Suspense } from "react";
import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission, SkeletonRows } from "@/components/parlament/ui";
import { ComissionsApp } from "@/components/parlament/sessions/ComissionsApp";

export default function ParlamentComissionsPage() {
  const { can } = useParlament();
  if (!can("comissions")) {
    return <NoPermission>El teu rol no permet veure les comissions en aquest espai.</NoPermission>;
  }
  return (
    <Suspense fallback={<SkeletonRows rows={8} avatar={false} />}>
      <ComissionsApp />
    </Suspense>
  );
}
