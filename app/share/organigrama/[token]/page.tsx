// Organigrama compartit amb enllaç públic — sense necessitat de login
import type { Metadata } from "next";
import { Clock } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PublicOrganigrama } from "./PublicOrganigrama";
import "../../../(app)/organigrama/organigrama.css";

// Sempre dinàmica: la caducitat i la revocació s'han de comprovar a cada visita
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Organigrama compartit · Clio",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function SharedOrganigramaPage({ params }: { params: { token: string } }) {
  const valid = /^[A-Za-z0-9_-]{20,64}$/.test(params.token);
  const org = valid
    ? await prisma.organigrama.findUnique({
        where: { shareToken: params.token },
        select: { arxivat: true, shareExpiresAt: true },
      })
    : null;

  if (!org || org.arxivat || !org.shareExpiresAt || org.shareExpiresAt < new Date()) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-background p-24">
        <div className="max-w-[380px] text-center space-y-12">
          <div className="mx-auto w-[48px] h-[48px] rounded-full bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock size={22} />
          </div>
          <h1 className="text-[18px] font-semibold text-text-primary">Enllaç no disponible</h1>
          <p className="text-[13px] text-text-secondary">
            Aquest enllaç a un organigrama no existeix, ha caducat o s&apos;ha desactivat. Demana&apos;n un de nou a qui te l&apos;ha enviat.
          </p>
        </div>
      </main>
    );
  }

  return <PublicOrganigrama token={params.token} />;
}
