"use client";

import { useParams } from "next/navigation";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { EditorAltaveu } from "@/components/municipi/altaveu/editor/EditorAltaveu";

/** Editor de vídeo d'un clip (capa de pantalla completa en mode estudi fosc). */
export default function MunicipiAltaveuEditorPage() {
  const { can } = useMunicipi();
  const params = useParams();
  const id = params.clipId as string;
  if (!can("altaveu")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet fer servir Altaveu en aquest municipi.</p>;
  }
  return <EditorAltaveu key={id} id={id} />;
}
