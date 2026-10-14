import { auth } from "@/lib/auth";
import { getEffectivePermissions } from "@/lib/permissions";
import { requireModuleAccess } from "@/lib/check-module-access";
import { COMARQUES, MUNICIPIS, VEGUERIES } from "@/lib/territori-catalunya";
import type { Nivell, TerritoriDiaD } from "@/components/dia-d/DiaDContext";
import { DiaDShell } from "@/components/dia-d/DiaDShell";

export const dynamic = "force-dynamic";

/** Diccionari territorial compacte per al client (noms de vegueries, comarques i municipis). */
function territori(): TerritoriDiaD {
  return {
    vegueries: VEGUERIES.map((v) => ({ codi: v.codi, nom: v.nom })),
    comarques: COMARQUES.map((c) => ({ codi: c.codi, nom: c.nom, vegueries: c.vegueries })),
    municipis: MUNICIPIS.map((m) => [m.ine, m.nom, m.comarca, m.vegueria, m.pob]),
  };
}

/** Permisos efectius del mòdul (diad.*). Si no es poden llegir, es deixen a NONE: l'API decideix. */
async function permisosDiaD(): Promise<Record<string, Nivell>> {
  const session = await auth();
  if (!session?.user) return {};
  try {
    const tots = await getEffectivePermissions(session.user.id, session.user.role);
    return Object.fromEntries(Object.entries(tots).filter(([k]) => k === "diad" || k.startsWith("diad."))) as Record<string, Nivell>;
  } catch {
    return { diad: "VIEW" };
  }
}

export default async function EleccioLayout({ children, params }: { children: React.ReactNode; params: { eleccioId: string } }) {
  await requireModuleAccess("diad");
  const permisos = await permisosDiaD();
  return (
    <DiaDShell eleccioId={params.eleccioId} permisos={permisos} territori={territori()}>
      {children}
    </DiaDShell>
  );
}
