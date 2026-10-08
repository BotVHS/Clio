import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Landmark, Lock, ShieldCheck, KeyRound } from "lucide-react";
import { auth } from "@/lib/auth";
import { audit } from "@/lib/audit-logger";
import { canEnterMunicipi, currentMunicipiUser, getMunicipiAccess, municipiBasePath } from "@/lib/municipi-access";
import { isValidMunicipiSlug } from "@/lib/municipi-permissions";
import { etiquetaAccesGlobal } from "@/lib/roles";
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
        <div className="flex items-center gap-12 print:hidden">
          <div className="w-[40px] h-[40px] rounded-card bg-gradient-to-br from-slate-600 to-slate-900 shadow-card flex items-center justify-center shrink-0">
            <Landmark size={18} className="text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold tracking-[1.5px] uppercase text-text-secondary">Espai municipal</p>
            <h1 className="text-[20px] font-bold tracking-tight text-text-primary leading-tight truncate">{access.espai.nom}</h1>
          </div>
          <span
            className="inline-flex items-center gap-5 text-[11px] font-medium px-10 py-[4px] rounded-pill border border-border text-text-secondary bg-surface whitespace-nowrap shadow-card"
            title="El teu rol en aquest municipi"
          >
            <ShieldCheck size={12} className="text-text-tertiary" />
            {access.membre ? access.membre.rolNom : etiquetaAccesGlobal(session.user.master)}
          </span>
          {user.municipiOnly && (
            <Link
              href={`${basePath}/compte`}
              className="inline-flex items-center justify-center w-[32px] h-[32px] rounded-small border border-border bg-surface text-text-tertiary hover:text-text-primary hover:border-text-tertiary shadow-card"
              title="Canvia la contrasenya"
              aria-label="Canvia la contrasenya"
            >
              <KeyRound size={14} />
            </Link>
          )}
        </div>
        {!access.espai.actiu && (
          <p className="flex items-center gap-8 text-[12px] px-12 py-10 rounded-card border border-amber-200 bg-amber-50 text-amber-800 print:hidden" role="status">
            <Lock size={13} className="shrink-0" />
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
    <div className="max-w-[460px] mx-auto mt-24 sm:mt-48 rounded-[16px] border border-border bg-surface shadow-card-md">
      <div className="px-24 py-28 text-center space-y-14">
        <div className="w-[56px] h-[56px] mx-auto rounded-card bg-gradient-to-br from-slate-600 to-slate-900 shadow-card-md flex items-center justify-center">
          <Lock size={22} className="text-white" />
        </div>
        <div className="space-y-6">
          <h1 className="text-[18px] font-bold text-text-primary">No tens accés a aquest municipi</h1>
          <p className="text-[13px] text-text-secondary leading-relaxed">
            L&apos;accés als espais municipals s&apos;ha d&apos;autoritzar expressament. Si creus que hi hauries de tenir accés,
            demana-ho a un administrador del municipi.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-8 pt-4">
          <Link
            href="/municipi"
            className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-semibold shadow-sm hover:bg-brand-hover transition-colors"
          >
            <Landmark size={14} /> Els meus municipis
          </Link>
          {clioUser && (
            <Link
              href="/"
              className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small border border-border bg-surface text-text-primary text-[13px] font-semibold hover:border-slate-300 hover:bg-slate-50 transition-colors"
            >
              <ArrowLeft size={14} /> Tornar a Clio
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
