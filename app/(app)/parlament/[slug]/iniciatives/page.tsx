"use client";

import { Suspense } from "react";
import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission, SkeletonRows } from "@/components/parlament/ui";
import { IniciativesApp } from "@/components/parlament/iniciatives/IniciativesApp";

export default function ParlamentIniciativesPage() {
  const { can } = useParlament();
  if (!can("iniciatives")) {
    return <NoPermission>El teu rol no permet veure les iniciatives en aquest espai.</NoPermission>;
  }
  return (
    <Suspense fallback={<SkeletonRows rows={8} avatar={false} />}>
      <IniciativesApp />
    </Suspense>
  );
}
