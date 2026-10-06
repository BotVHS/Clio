"use client";

import { useParams, useSearchParams } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { AlertesFeed } from "@/components/institucions/AlertesFeed";
import { PageHeader } from "@/components/institucions/ui";
import { useMyPermissions } from "@/lib/hooks";

export default function InstitucioAlertesPage() {
  const { slug } = useParams<{ slug: string }>();
  const sp = useSearchParams();
  const { data: perms } = useMyPermissions();
  return (
    <div className="max-w-[960px] space-y-16">
      <PageHeader
        icon={<ShieldAlert size={18} />}
        title="Alertes"
        subtitle="Indicis detectats automàticament sobre contractes, subvencions, retribucions, pressupost i actes d'aquesta institució. Per revisar, no són conclusions."
      />
      <AlertesFeed institucio={slug} potEditar={perms?.effective["institucions.alertes"] === "EDIT"} idInicial={sp.get("id")} />
    </div>
  );
}
