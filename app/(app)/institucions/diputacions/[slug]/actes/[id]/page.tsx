"use client";

import { useParams } from "next/navigation";
import { ExternalLink, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useDiputacioActa } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { CollapsibleText } from "@/components/ui/CollapsibleText";

export default function DiputacioActaDetailPage() {
  const { slug, id } = useParams<{ slug: string; id: string }>();
  const { data: acta, isLoading } = useDiputacioActa(slug, id);

  if (isLoading || !acta) return <div className="max-w-3xl">Carregant…</div>;

  return (
    <div className="max-w-3xl space-y-16">
      <Link href={`/institucions/diputacions/${slug}/actes`} className="inline-flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-primary">
        <ArrowLeft size={13} /> Totes les actes
      </Link>

      <div>
        <div className="flex items-center gap-8 flex-wrap">
          <Badge label={acta.organ} color={acta.organ === "Ple" ? "#0F4C81" : "#B45309"} />
          <span className="text-[12px] text-text-tertiary">
            {new Date(acta.data).toLocaleDateString("ca-ES", { month: "long", year: "numeric" })}
          </span>
        </div>
        <h1 className="text-[18px] font-bold text-text-primary mt-8">{acta.titol || "Acta"}</h1>
        {acta.pdfUrl && (
          <a href={acta.pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 text-[12px] text-text-tertiary hover:text-text-primary mt-4">
            <ExternalLink size={12} /> Veure PDF original
          </a>
        )}
      </div>

      <Card>
        {acta.textExtret ? (
          <CollapsibleText label="Text de l'acta" text={acta.textExtret} />
        ) : (
          <p className="text-[12px] text-text-tertiary">Text no disponible (PDF sense extreure).</p>
        )}
      </Card>
    </div>
  );
}
