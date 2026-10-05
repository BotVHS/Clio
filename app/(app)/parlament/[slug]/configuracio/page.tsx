"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { ConfiguracioPanel } from "@/components/parlament/configuracio/ConfiguracioPanel";

export default function ParlamentConfiguracioPage() {
  const { apiBase, can } = useParlament();
  if (!can("configuracio")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure la configuració d&apos;aquest espai.</p>;
  }
  return (
    <div className="max-w-3xl">
      <ConfiguracioPanel apiBase={apiBase} canEdit={can("configuracio", "EDIT")} />
    </div>
  );
}
