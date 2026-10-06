"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { RolsApp } from "@/components/parlament/permisos/RolsApp";

export default function ParlamentRolsPage() {
  const { pot } = useParlament();
  if (!pot("rols.veure")) {
    return <NoPermission>El teu rol no permet veure els rols d&apos;aquest espai.</NoPermission>;
  }
  return (
    <div className="max-w-[1080px]">
      <RolsApp />
    </div>
  );
}
