"use client";

import { Suspense } from "react";
import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission, SkeletonRows } from "@/components/parlament/ui";
import { PermisosApp } from "@/components/parlament/permisos/PermisosApp";

export default function ParlamentPermisosPage() {
  const { pot } = useParlament();
  if (!pot("rols.veure") && !pot("membres.excepcions")) {
    return <NoPermission>El teu rol no permet consultar els permisos dels membres d&apos;aquest espai.</NoPermission>;
  }
  return (
    <div className="max-w-[1200px]">
      <Suspense fallback={<SkeletonRows rows={4} avatar={false} />}>
        <PermisosApp />
      </Suspense>
    </div>
  );
}
