import Link from "next/link";
import { redirect } from "next/navigation";
import { Landmark, Lock } from "lucide-react";
import { auth } from "@/lib/auth";
import { audit } from "@/lib/audit-logger";
import { canEnterMunicipi, currentMunicipiUser, getMunicipiAccess, municipiBasePath } from "@/lib/municipi-access";
import { isValidMunicipiSlug } from "@/lib/municipi-permissions";
import { MunicipiProvider } from "@/components/municipi/MunicipiContext";
import { MunicipiTabs } from "@/components/municipi/MunicipiTabs";

/**
 * Espai d'un municipi. L'accés es decideix aquí (i a cada API): només membres
 * de l'espai, o administradors de Clio per a la gestió d'usuaris i permisos.
 */
export default async function MunicipiEspaiLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { slug: string };
}) {
  const session = await auth();
  if (!session?.user) redirect("/municipi");

  const user = await currentMunicipiUser(session);
  const access = isValidMunicipiSlug(params.slug) ? await getMunicipiAccess(user, params.slug) : null;

  if (!access || !canEnterMunicipi(access)) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "MUNICIPI_ACCESS_DENIED",
      resource: "EspaiMunicipal",
      resourceId: params.slug,
      details: { reason: access ? "NOT_MEMBER" : "NOT_FOUND", via: "page" },
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);
    return <SenseAcces clioUser={!user.municipiOnly} />;
  }

  const basePath = await municipiBasePath(access.espai.slug);

  return (
    <MunicipiProvider
      value={{
        slug: access.espai.slug,
        nom: access.espai.nom,
        basePath,
        apiBase: `/api/municipi/${access.espai.slug}`,
        permisos: access.permisos,
        rolNom: access.membre?.rolNom ?? null,
        clioUser: !user.municipiOnly,
        clioAdmin: access.clioAdmin,
      }}
    >
      {/* Sense amplada màxima: el tauler kanban ocupa tota l'amplada; cada pàgina limita la seva */}
      <div className="space-y-16">
        <div className="flex items-center gap-12">
          <div className="w-[36px] h-[36px] rounded-card bg-gradient-to-br from-slate-600 to-slate-900 flex items-center justify-center shrink-0">
            <Landmark size={17} className="text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold tracking-[1.5px] uppercase text-text-tertiary">Espai municipal</p>
            <h1 className="text-[18px] font-bold text-text-primary leading-tight truncate">{access.espai.nom}</h1>
          </div>
          <span className="text-[11px] px-8 py-[3px] rounded-pill border border-border text-text-secondary bg-surface whitespace-nowrap">
            {access.membre ? access.membre.rolNom : "Administrador de Clio"}
          </span>
        </div>
        {!access.espai.actiu && (
          <p className="text-[12px] px-12 py-8 rounded-card border border-amber-200 bg-amber-50 text-amber-700">
            Aquest municipi està desactivat: els seus membres no hi poden entrar.
          </p>
        )}
        <MunicipiTabs />
        {children}
      </div>
    </MunicipiProvider>
  );
}

function SenseAcces({ clioUser }: { clioUser: boolean }) {
  return (
    <div className="max-w-md mx-auto mt-40 text-center space-y-12">
      <div className="w-[48px] h-[48px] mx-auto rounded-full bg-surface border border-border flex items-center justify-center">
        <Lock size={20} className="text-text-tertiary" />
      </div>
      <h1 className="text-[18px] font-bold text-text-primary">No tens accés a aquest municipi</h1>
      <p className="text-[13px] text-text-secondary">
        L&apos;accés als espais municipals s&apos;ha d&apos;autoritzar expressament. Si creus que hi hauries de tenir accés,
        demana-ho a un administrador del municipi.
      </p>
      <div className="flex items-center justify-center gap-12 text-[13px]">
        <Link href="/municipi" className="text-brand underline">Els meus municipis</Link>
        {clioUser && <Link href="/" className="text-text-tertiary hover:text-text-primary">Tornar a Clio</Link>}
      </div>
    </div>
  );
}
