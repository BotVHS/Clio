"use client";

import { useParams } from "next/navigation";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { PleVisor } from "@/components/municipi/plens/PleVisor";

export default function MunicipiPlePage() {
  const { can } = useMunicipi();
  const params = useParams();
  const id = params.id as string;
  if (!can("plens")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure els plens d&apos;aquest municipi.</p>;
  }
  return <PleVisor key={id} id={id} />;
}
