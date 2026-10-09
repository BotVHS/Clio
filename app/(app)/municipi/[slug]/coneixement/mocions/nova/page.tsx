"use client";

import { useRouter } from "next/navigation";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { MocioArxiuForm } from "@/components/municipi/coneixement/MocioArxiuForm";

export default function MunicipiConeixementNovaMocioPage() {
  const { can, basePath } = useMunicipi();
  const router = useRouter();
  if (!can("coneixement", "EDIT")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet afegir mocions a la Base de Coneixement d&apos;aquest municipi.</p>;
  }
  return (
    <MocioArxiuForm
      onDesat={(id) => router.push(`${basePath}/coneixement/mocions/${encodeURIComponent(id)}`)}
      onCancel={() => router.push(`${basePath}/coneixement`)}
    />
  );
}
