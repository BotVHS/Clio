import { Suspense } from "react";
import { auth } from "@/lib/auth";
import { requireModuleAccess } from "@/lib/check-module-access";
import { hasPermission } from "@/lib/permissions";
import { AtlesTabs } from "@/components/atles/comu/AtlesTabs";

export const metadata = { title: "Atles territorial · Clio" };

/**
 * Mòdul Atles d'implantació territorial. La guarda de pàgina és el permís «atles»; cada
 * API comprova també el seu permís i l'abast territorial de l'usuari. Les pestanyes
 * de Candidatures, Importació i Configuració només es mostren a qui hi té accés.
 */
export default async function AtlesLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("atles");
  const session = await auth();
  const u = session!.user;
  const [importar, configuracio, candidatures] = await Promise.all([
    hasPermission(u.id, u.role, "atles.importar", "EDIT").catch(() => false),
    hasPermission(u.id, u.role, "atles.configuracio", "EDIT").catch(() => false),
    hasPermission(u.id, u.role, "atles.candidatures", "VIEW").catch(() => false),
  ]);
  return (
    <div className="max-w-[1680px] mx-auto flex flex-col gap-16">
      <Suspense fallback={<div className="h-[41px] border-b border-border" />}>
        <AtlesTabs importar={importar} configuracio={configuracio} candidatures={candidatures} />
      </Suspense>
      {children}
    </div>
  );
}
