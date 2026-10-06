"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { RolEditor } from "@/components/parlament/permisos/RolEditor";

export default function ParlamentRolEditorPage({ params }: { params: { id: string } }) {
  const { pot } = useParlament();
  if (!pot("rols.veure")) {
    return <NoPermission>El teu rol no permet veure els rols d&apos;aquest espai.</NoPermission>;
  }
  return (
    <div className="max-w-[1080px]">
      <RolEditor rolId={params.id} />
    </div>
  );
}
