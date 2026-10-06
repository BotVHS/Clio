"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { ConfiguracioPanel } from "@/components/parlament/configuracio/ConfiguracioPanel";

export default function ParlamentConfiguracioPage() {
  const { apiBase, can, pot } = useParlament();
  if (!can("configuracio")) {
    return <NoPermission>El teu rol no permet veure la configuració d&apos;aquest espai.</NoPermission>;
  }
  return (
    <div className="max-w-[760px]">
      <ConfiguracioPanel apiBase={apiBase} canEdit={pot("configuracio.editar")} />
    </div>
  );
}
