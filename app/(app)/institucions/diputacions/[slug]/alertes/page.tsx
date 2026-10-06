"use client";

import { useParams, useSearchParams } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { AlertesFeed } from "@/components/institucions/AlertesFeed";
import { useMyPermissions } from "@/lib/hooks";

export default function InstitucioAlertesPage() {
  const { slug } = useParams<{ slug: string }>();
  const sp = useSearchParams();
  const { data: perms } = useMyPermissions();
  return (
    <div className="max-w-4xl space-y-16">
      <div>
        <h1 className="text-[18px] font-bold text-text-primary flex items-center gap-8"><ShieldAlert size={18} /> Alertes</h1>
        <p className="text-[12px] text-text-tertiary mt-3">Indicis detectats automàticament sobre contractes, subvencions, retribucions, pressupost i actes d&apos;aquesta institució. Per revisar, no són conclusions.</p>
      </div>
      <AlertesFeed institucio={slug} potEditar={perms?.effective["institucions.alertes"] === "EDIT"} idInicial={sp.get("id")} />
    </div>
  );
}
