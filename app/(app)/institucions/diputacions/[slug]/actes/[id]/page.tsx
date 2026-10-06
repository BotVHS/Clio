"use client";

import { useParams, useSearchParams } from "next/navigation";
import { ExternalLink, ArrowLeft, Sparkles, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useDiputacioActa, useMyPermissions } from "@/lib/hooks";
import { useAnalitzaActa } from "@/lib/institucions-hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { CollapsibleText } from "@/components/ui/CollapsibleText";
import { COLOR_SEVERITAT, data, euro } from "@/components/institucions/format";

export default function DiputacioActaDetailPage() {
  const { slug, id } = useParams<{ slug: string; id: string }>();
  const sp = useSearchParams();
  const { data: acta, isLoading } = useDiputacioActa(slug, id);
  const { data: perms } = useMyPermissions();
  const analitza = useAnalitzaActa(slug);
  const toast = useToast();
  const potAnalitzar = perms?.effective["institucions.diputacions.analisi"] === "EDIT";

  if (isLoading || !acta) return <div className="max-w-3xl">Carregant…</div>;
  const ia = acta.iaAnalisi && !acta.iaAnalisi.error ? acta.iaAnalisi : null;
  const fragment = Number(sp.get("fragment")) || null;

  return (
    <div className="max-w-3xl space-y-16">
      <Link href={`/institucions/diputacions/${slug}/actes`} className="inline-flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-primary">
        <ArrowLeft size={13} /> Totes les actes
      </Link>

      <div>
        <div className="flex items-center gap-8 flex-wrap">
          <Badge label={acta.organ} color={acta.organ === "Ple" ? "#0F4C81" : "#B45309"} />
          <Badge label={acta.tipusDocument === "ORDRE_DIA" ? "Ordre del dia" : "Acta"} size="sm" />
          <span className="text-[12px] text-text-tertiary">{data(acta.data, "llarg")}</span>
        </div>
        <h1 className="text-[18px] font-bold text-text-primary mt-8">{acta.titol || "Acta"}</h1>
        <div className="flex items-center gap-12 mt-4 flex-wrap">
          {acta.pdfUrl && (
            <a href={acta.pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 text-[12px] text-text-tertiary hover:text-text-primary">
              <ExternalLink size={12} /> PDF original
            </a>
          )}
          {acta.paginaUrl && acta.paginaUrl !== acta.pdfUrl && (
            <a href={acta.paginaUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 text-[12px] text-text-tertiary hover:text-text-primary">
              <ExternalLink size={12} /> Fitxa a la seu
            </a>
          )}
          {potAnalitzar && acta.textExtret && (
            <Button size="sm" variant="secondary" loading={analitza.isPending} onClick={() => analitza.mutate(id, { onSuccess: () => toast.success("Acta analitzada"), onError: (e) => toast.error(e instanceof Error ? e.message : "Error") })}>
              <Sparkles size={12} /> {ia ? "Torna a analitzar amb IA" : "Analitza amb IA"}
            </Button>
          )}
        </div>
      </div>

      {ia && (
        <Card>
          <p className="text-[11px] font-bold uppercase tracking-wide text-text-tertiary flex items-center gap-4"><Sparkles size={11} /> Resum IA {acta.iaModel ? `· ${acta.iaModel}` : ""}</p>
          <p className="text-[13px] text-text-secondary mt-8 leading-relaxed">{ia.resum}</p>
          {!!ia.temes?.length && <div className="flex gap-6 flex-wrap mt-8">{ia.temes.map((t) => <Badge key={t} label={t} size="sm" />)}</div>}
          {!!ia.acords?.length && (
            <div className="mt-12">
              <p className="text-[12px] font-bold">Acords ({ia.acords.length})</p>
              <ul className="mt-6 space-y-6">
                {ia.acords.map((a, i) => (
                  <li key={i} className="text-[12px]">
                    <span className="font-semibold text-text-primary">{a.titol}</span>
                    {a.import ? <span className="ml-6 tabular-nums font-semibold">{euro(a.import)}</span> : null}
                    {a.descripcio && <span className="text-text-secondary"> — {a.descripcio}</span>}
                    {(a.votacio || a.beneficiari) && <span className="block text-[11px] text-text-tertiary">{[a.votacio, a.beneficiari].filter(Boolean).join(" · ")}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}

      {!!acta.alertes?.length && (
        <Card>
          <p className="text-[12px] font-bold flex items-center gap-6"><ShieldAlert size={13} /> Punts per revisar</p>
          <div className="mt-8 space-y-4">
            {acta.alertes.map((a) => (
              <Link key={a.id} href={`/institucions/alertes?id=${a.id}`} className="flex items-center gap-6 text-[12px] hover:underline">
                <Badge label={a.severitat} size="sm" color={COLOR_SEVERITAT[a.severitat]} /> {a.titol}
              </Link>
            ))}
          </div>
        </Card>
      )}

      <Card>
        {acta.textExtret ? (
          <>
            {fragment && <p className="text-[11px] text-text-tertiary mb-6">Has arribat des del fragment {fragment} d&apos;un resultat de cerca: fes servir Ctrl+F per localitzar-lo.</p>}
            <CollapsibleText label="Text del document" text={acta.textExtret} />
          </>
        ) : (
          <p className="text-[12px] text-text-tertiary">{acta.textError ? `Text no disponible: ${acta.textError}` : "Text pendent d'extreure (es fa per lots a cada sincronització)."}</p>
        )}
      </Card>
    </div>
  );
}
