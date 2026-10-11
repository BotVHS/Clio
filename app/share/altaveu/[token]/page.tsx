// Revisió pública d'un vídeo d'Altaveu (G3): sense sessió i sense la carcassa de l'app.
// Només mostra l'exportació de l'enllaç; la caducitat i la revocació es comproven a cada visita.
import type { Metadata } from "next";
import { Clock } from "lucide-react";
import { resolEnllac, revisioPublica } from "@/lib/altaveu/colaboracio/revisio-publica";
import { RevisioPublicaClient } from "./RevisioPublicaClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Revisió de vídeo · Clio",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function RevisioAltaveuPage({ params }: { params: { token: string } }) {
  const enllac = await resolEnllac(params.token);
  if (!enllac) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-background p-24">
        <div className="max-w-[380px] text-center space-y-12">
          <div className="mx-auto w-[44px] h-[44px] rounded-full bg-slate-100 text-text-secondary flex items-center justify-center">
            <Clock size={20} aria-hidden />
          </div>
          <h1 className="text-[18px] font-semibold text-text-primary">Enllaç no disponible</h1>
          <p className="text-[13px] text-text-secondary">Aquest enllaç de revisió no existeix, ha caducat o s&apos;ha revocat. Demana&apos;n un de nou a qui te l&apos;ha enviat.</p>
        </div>
      </main>
    );
  }
  const dades = await revisioPublica(params.token, enllac);
  return <RevisioPublicaClient token={params.token} inicial={dades} />;
}
