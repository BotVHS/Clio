// Pàgina pública d'accés per token — sense necessitat de login
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PublicShareClient, ExpiredShare } from "./PublicShareClient";
import { FileRequestClient } from "./FileRequestClient";
import { EmbargoedShare, PressKitLanding } from "./PressKit";
import { isEmbargoed } from "@/lib/drive-comunicat-core";
import { loadPressKitInfo } from "@/lib/drive-premsa-kit";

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
          owner: { select: { active: true } },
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

  // Embargament: no s'envia res del contingut fins a actiuDes (lib/drive-embargo.ts)
  if (share.actiuDes && isEmbargoed(share.actiuDes)) {
    return <EmbargoedShare actiuDes={share.actiuDes.toISOString()} />;
  }

  // Sol·licitud de fitxers: només zona de pujada. No s'envia res de la carpeta
  // (ni nom, ni id, ni contingut) al navegador.
  if (share.permis === "NOMES_PUJADA") {
    if (share.node.tipus !== "CARPETA" || !share.node.owner?.active) notFound();
    return (
      <FileRequestClient
        token={token}
        missatge={share.missatge}
        requiresPassword={!!share.passwordHash}
        maxFitxers={share.maxFitxers}
        maxBytes={share.maxBytes !== null ? share.maxBytes.toString() : null}
      />
    );
  }

  const view = (
    <PublicShareClient
      token={token}
      nodeId={share.node.id}
      nom={share.node.nom}
      mimetype={share.node.mimetype}
      mida={share.node.mida ? Number(share.node.mida) : null}
      tipus={share.node.tipus}
    />
  );
  if (!share.kitPremsa) return view;
  return <PressKitLanding token={token} info={await loadPressKitInfo(share.node.id)}>{view}</PressKitLanding>;
}
