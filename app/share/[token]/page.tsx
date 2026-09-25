// Pàgina pública d'accés per token — sense necessitat de login
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PublicShareClient, ExpiredShare } from "./PublicShareClient";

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
    return <ExpiredShare />;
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
