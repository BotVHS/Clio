// Pàgina pública d'accés per token — sense necessitat de login
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PublicShareClient } from "./PublicShareClient";

interface Props {
  params: Promise<{ token: string }>;
}

// Sempre dinàmica: la caducitat i la revocació de l'enllaç s'han de comprovar a cada visita
export const dynamic = "force-dynamic";

// Els enllaços públics no s'han d'indexar ni filtrar el nom del fitxer als cercadors
export const metadata: Metadata = {
  title: "Fitxer compartit · Clio",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function SharePage({ params }: Props) {
  const { token } = await params;

  const share = await prisma.driveShare.findUnique({
    where: { token },
    include: {
      node: {
        select: {
          id: true,
          nom: true,
          mimetype: true,
          mida: true,
          tipus: true,
          eliminat: true,
        },
      },
    },
  });

  if (!share || share.node.eliminat || share.tipus !== "PUBLIC") {
    notFound();
  }

  if (share.expiresAt && share.expiresAt < new Date()) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 p-16">
        <div className="rounded-2xl bg-white p-32 shadow-xl text-center max-w-md">
          <div className="mb-16 text-5xl">⏰</div>
          <h1 className="text-[22px] font-bold text-gray-800 mb-8">Enllaç caducat</h1>
          <p className="text-[14px] text-gray-500">
            Aquest enllaç de compartició ja no és vàlid perquè ha superat la data de caducitat.
          </p>
        </div>
      </div>
    );
  }

  return (
    <PublicShareClient
      token={token}
      nodeId={share.node.id}
      nom={share.node.nom}
      mimetype={share.node.mimetype}
      mida={share.node.mida ? Number(share.node.mida) : null}
      tipus={share.node.tipus}
    />
  );
}
