"use client";

import { Suspense } from "react";
import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission, SkeletonRows } from "@/components/parlament/ui";
import { IniciativaDetall } from "@/components/parlament/iniciatives/IniciativaDetall";

export default function ParlamentIniciativaPage({ params }: { params: { tram: string } }) {
  const { can } = useParlament();
  if (!can("iniciatives")) {
    return <NoPermission>El teu rol no permet veure les iniciatives en aquest espai.</NoPermission>;
  }
  return (
    <Suspense fallback={<SkeletonRows rows={6} avatar={false} />}>
      <IniciativaDetall tramSlug={params.tram} />
    </Suspense>
  );
}
