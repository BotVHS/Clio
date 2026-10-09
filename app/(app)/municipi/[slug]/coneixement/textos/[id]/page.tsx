"use client";

import { useParams } from "next/navigation";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { TextDetall } from "@/components/municipi/coneixement/TextDetall";

export default function MunicipiConeixementTextPage() {
  const { can } = useMunicipi();
  const { id } = useParams<{ id: string }>();
  if (!can("coneixement")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet consultar la Base de Coneixement d&apos;aquest municipi.</p>;
  }
  return <TextDetall id={id} />;
}
