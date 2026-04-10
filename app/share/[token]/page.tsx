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

  if (share.expiresAt && share.expiresAt < new Date()) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="rounded-lg bg-white p-8 shadow text-center max-w-md">
          <div className="mb-4 text-5xl">⏰</div>
          <h1 className="text-2xl font-bold text-gray-800 mb-2">Enllaç caducat</h1>
          <p className="text-gray-500">
            Aquest enllaç de compartició ja no és vàlid perquè ha superat la data de caducitat.
          </p>
        </div>
      </div>
    );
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
