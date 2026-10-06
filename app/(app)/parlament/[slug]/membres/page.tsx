"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { MembresApp } from "@/components/parlament/permisos/MembresApp";

export default function ParlamentMembresPage() {
  const { pot } = useParlament();
  if (!pot("membres.veure")) {
    return <NoPermission>El teu rol no permet veure els membres d&apos;aquest espai.</NoPermission>;
  }
  return (
    <div className="max-w-[1080px]">
      <MembresApp />
    </div>
  );
}
