import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { canEnterMunicipi, canMunicipi, currentMunicipiUser, getMunicipiAccess, municipiBasePath } from "@/lib/municipi-access";
import { isValidMunicipiSlug } from "@/lib/municipi-permissions";

/** Entrada de l'espai: primera secció a la qual l'usuari té accés. */
export default async function MunicipiEspaiIndex({ params }: { params: { slug: string } }) {
  const session = await auth();
  if (!session?.user || !isValidMunicipiSlug(params.slug)) return null;
  const access = await getMunicipiAccess(await currentMunicipiUser(session), params.slug);
  // Sense accés: el layout ja mostra l'avís
  if (!access || !canEnterMunicipi(access)) return null;

  const base = await municipiBasePath(access.espai.slug);
  // Mateix ordre que les pestanyes (components/municipi/MunicipiTabs.tsx)
  if (canMunicipi(access, "plens") || canMunicipi(access, "decrets") || canMunicipi(access, "juntes")) redirect(`${base}/cerca`);
  if (canMunicipi(access, "preparacio")) redirect(`${base}/preparacio`);
  if (canMunicipi(access, "membres")) redirect(`${base}/usuaris`);
  if (canMunicipi(access, "tauler")) redirect(`${base}/tauler`);
  if (canMunicipi(access, "permisos", "EDIT")) redirect(`${base}/configuracio`);

  return (
    <p className="text-[13px] text-text-secondary">
      El teu rol en aquest municipi encara no té cap permís assignat. Demana-ho a un administrador del municipi.
    </p>
  );
}
