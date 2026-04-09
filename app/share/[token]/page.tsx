// Pàgina pública d'accés per token — sense necessitat de login
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PublicShareClient } from "./PublicShareClient";

interface Props {
  params: Promise<{ token: string }>;
}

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

  return (
    <PublicShareClient
      nodeId={share.node.id}
      nom={share.node.nom}
      mimetype={share.node.mimetype}
      mida={share.node.mida ? Number(share.node.mida) : null}
      tipus={share.node.tipus}
    />
  );
}
