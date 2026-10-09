"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { PreparacioLlista } from "@/components/municipi/preparacio/PreparacioLlista";
import { PreparacioSubnav } from "@/components/municipi/mocions/ui";

export default function MunicipiPreparacioPage() {
  const { can } = useMunicipi();
  if (!can("preparacio")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet preparar els plens d&apos;aquest municipi.</p>;
  }
  return (
    <div className="space-y-16">
      <PreparacioSubnav />
      <PreparacioLlista />
    </div>
  );
}
