import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Landmark, Lock, ShieldCheck } from "lucide-react";
import { auth } from "@/lib/auth";
import { audit } from "@/lib/audit-logger";
import { canEnterParlament, currentParlamentUser, getParlamentAccess, parlamentBasePath } from "@/lib/parlament-espai-access";
import { PARLAMENT_CARREC_LABELS, isParlamentCarrec, isValidParlamentSlug } from "@/lib/parlament-espai-permissions";
import { ParlamentProvider } from "@/components/parlament/ParlamentContext";
import { ParlamentTabs } from "@/components/parlament/ParlamentTabs";

/**
 * Espai parlamentari. L'accés es decideix aquí (i a cada API): només membres
 * de l'espai, o administradors de Clio per a la gestió.
 */
export default async function ParlamentEspaiLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { slug: string };
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const user = await currentParlamentUser(session);
  const access = isValidParlamentSlug(params.slug) ? await getParlamentAccess(user, params.slug) : null;

  if (!access || !canEnterParlament(access)) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "PARLAMENT_ACCESS_DENIED",
      resource: "EspaiParlamentari",
      resourceId: access?.espai.id ?? params.slug.slice(0, 64),
      details: { reason: access ? "NOT_MEMBER" : "NOT_FOUND", via: "page", ...(access && { espaiId: access.espai.id }) },
      outcome: "FAILURE",
      severity: "WARN",
    }).catch(() => null);
    return <SenseAcces />;
  }

  const { espai } = access;
  const basePath = parlamentBasePath(espai.slug);
  const carrec = access.membre && isParlamentCarrec(access.membre.carrec) ? PARLAMENT_CARREC_LABELS[access.membre.carrec] : null;
  const subtitol = [espai.legislatura && `${espai.legislatura} legislatura`, espai.grupPropi].filter(Boolean).join(" · ");

  return (
    <ParlamentProvider
      value={{
        slug: espai.slug,
        nom: espai.nom,
        legislatura: espai.legislatura,
        grupPropi: espai.grupPropi,
        basePath,
        apiBase: `/api/parlament/espais/${espai.slug}`,
        permisos: access.permisos,
        rolNom: access.membre?.rolNom ?? null,
        carrec: access.membre?.carrec ?? null,
        clioAdmin: access.clioAdmin,
      }}
    >
      {/* Sense amplada màxima: el tauler kanban ocupa tota l'amplada; cada pàgina limita la seva */}
      <div className="space-y-16">
        <div className="flex items-center gap-12">
          <div className="w-[40px] h-[40px] rounded-card bg-gradient-to-br from-slate-600 to-slate-900 shadow-card flex items-center justify-center shrink-0">
            <Landmark size={18} className="text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold tracking-[1.5px] uppercase text-text-secondary">
              Espai parlamentari{subtitol && <span className="normal-case tracking-normal font-medium"> · {subtitol}</span>}
            </p>
            <h1 className="text-[20px] font-bold tracking-tight text-text-primary leading-tight truncate">{espai.nom}</h1>
          </div>
          <span
            className="inline-flex items-center gap-5 text-[11px] font-medium px-10 py-[4px] rounded-pill border border-border text-text-secondary bg-surface whitespace-nowrap shadow-card"
            title="El teu rol en aquest espai"
          >
            <ShieldCheck size={12} className="text-text-tertiary" />
            {access.membre ? [carrec, access.membre.rolNom].filter(Boolean).join(" · ") : "Administrador de Clio"}
          </span>
        </div>
        {!espai.actiu && (
          <p className="flex items-center gap-8 text-[12px] px-12 py-10 rounded-card border border-amber-200 bg-amber-50 text-amber-800" role="status">
            <Lock size={13} className="shrink-0" />
            Aquest espai està desactivat: els seus membres no hi poden entrar.
          </p>
        )}
        <ParlamentTabs />
        {children}
      </div>
    </ParlamentProvider>
  );
}

function SenseAcces() {
  return (
    <div className="max-w-[460px] mx-auto mt-24 sm:mt-48 rounded-[16px] border border-border bg-surface shadow-card-md">
      <div className="px-24 py-28 text-center space-y-14">
        <div className="w-[56px] h-[56px] mx-auto rounded-card bg-gradient-to-br from-slate-600 to-slate-900 shadow-card-md flex items-center justify-center">
          <Lock size={22} className="text-white" />
        </div>
        <div className="space-y-6">
          <h1 className="text-[18px] font-bold text-text-primary">No tens accés a aquest espai</h1>
          <p className="text-[13px] text-text-secondary leading-relaxed">
            L&apos;accés als espais parlamentaris s&apos;ha d&apos;autoritzar expressament. Si creus que hi hauries de tenir accés,
            demana-ho a un administrador de l&apos;espai.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-8 pt-4">
          <Link
            href="/parlament"
            className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-semibold shadow-sm hover:bg-brand-hover transition-colors"
          >
            <Landmark size={14} /> Els meus espais
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small border border-border bg-surface text-text-primary text-[13px] font-semibold hover:border-slate-300 hover:bg-slate-50 transition-colors"
          >
            <ArrowLeft size={14} /> Tornar a Clio
          </Link>
        </div>
      </div>
    </div>
  );
}
