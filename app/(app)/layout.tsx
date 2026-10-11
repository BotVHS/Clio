import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getUserVisibleModules } from "@/lib/module-permissions";
import { prisma } from "@/lib/prisma";
import { espaisAmbPermis } from "@/lib/municipi-access";
import { BottomNav } from "@/components/ui/BottomNav";
import { SideNav } from "@/components/ui/SideNav";
import { TopBar } from "@/components/ui/TopBar";
import { ToastProvider } from "@/components/ui/Toast";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { AlertRenderer } from "@/components/ui/AlertRenderer";
import { TwoFactorGateModal } from "@/components/ui/TwoFactorGateModal";
import { CommandPalette } from "@/components/ui/CommandPalette";
import { DesktopHeader } from "@/components/ui/DesktopHeader";
import { InterventionPreviewPanel } from "@/components/ui/InterventionPreviewPanel";
import { MainContentWrapper } from "@/components/ui/MainContentWrapper";
import { InterventionPreviewProvider } from "@/contexts/InterventionPreviewContext";
import { McpOnlyTopBar } from "@/components/ui/McpOnlyTopBar";
import { MunicipiOnlyTopBar } from "@/components/municipi/MunicipiOnlyTopBar";
import { ImpersonacioBanner, ImpersonacioMarc, type ImpersonacioInfo } from "@/components/master/ImpersonacioBanner";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  // Impersonació (MASTER): avís persistent a totes les pàgines — vegeu lib/impersonacio.ts.
  // Mai flota sobre el contingut: marc ambre a la vora + avís integrat a la
  // capçalera (DesktopHeader / TopBar) o, sense capçalera, franja dins del flux.
  const imp = session.user.impersonador;
  const impersonacio: ImpersonacioInfo | null = imp
    ? { nom: session.user.name, email: session.user.email, masterNom: imp.name, expiraAt: imp.expiraAt }
    : null;
  const marcImpersonacio = impersonacio ? <ImpersonacioMarc /> : null;

  // Comptes "només MCP": sense sidenav ni navegació normal — el middleware ja
  // restringeix la navegació a /compte/*, aquí només amaguem la interfície.
  if (session.user.mcpOnly) {
    return (
      <ToastProvider>
        <div className="min-h-screen">
          {marcImpersonacio}
          {impersonacio ? (
            <div className="sticky top-0 z-40">
              <ImpersonacioBanner info={impersonacio} />
              <McpOnlyTopBar />
            </div>
          ) : (
            <McpOnlyTopBar />
          )}
          <main className="px-16 py-24 lg:px-40 lg:py-40">
            <ErrorBoundary>{children}</ErrorBoundary>
          </main>
          <AlertRenderer />
          <TwoFactorGateModal />
        </div>
      </ToastProvider>
    );
  }

  // Comptes exclusius de municipi: sense res de Clio — el middleware ja els
  // limita a /municipi/*; aquí només es mostra la barra de l'espai municipal.
  if (session.user.municipiOnly) {
    return (
      <ToastProvider>
        <div className="min-h-screen">
          {marcImpersonacio}
          {impersonacio ? (
            <div className="sticky top-0 z-40">
              <ImpersonacioBanner info={impersonacio} />
              <MunicipiOnlyTopBar userName={session.user.name} />
            </div>
          ) : (
            <MunicipiOnlyTopBar userName={session.user.name} />
          )}
          <main className="px-16 py-24 lg:px-40 lg:py-32 print:!p-0">
            <ErrorBoundary>{children}</ErrorBoundary>
          </main>
        </div>
      </ToastProvider>
    );
  }

  const [visibleModules, joventResponsable, espaisMunicipals, espaisParlament, espaisAltaveu] = await Promise.all([
    getUserVisibleModules(session.user.id, session.user.role),
    prisma.joventResponsable.findUnique({ where: { userId: session.user.id }, select: { id: true } }),
    prisma.municipiMembre.count({ where: { userId: session.user.id, espai: { actiu: true } } }),
    prisma.parlamentMembre.count({ where: { userId: session.user.id, espai: { actiu: true } } }),
    espaisAmbPermis(session.user.id, "altaveu", "VIEW").catch(() => []),
  ]);
  // Municipis: fora del catàleg global de permisos — el mòdul només es mostra a
  // qui és membre d'algun espai municipal (i als admins, que els gestionen)
  if (espaisMunicipals > 0 || session.user.role === "ADMIN") visibleModules.add("municipi");
  // Parlament: permís global «parlament» (admins i delegats, ja inclòs a
  // visibleModules) o ser membre d'algun espai parlamentari actiu
  if (espaisParlament > 0) visibleModules.add("parlament");
  // Altaveu: permís global «altaveu» o ser membre d'algun espai municipal actiu
  // amb el permís municipal `altaveu ≥ VIEW` (hi veu els projectes d'aquells espais)
  if (espaisAltaveu.length > 0) visibleModules.add("altaveu");
  const visibleModulesList = Array.from(visibleModules);
  const hasJovent =
    (!!joventResponsable && visibleModules.has("jovent")) || session.user.role === "ADMIN";

  return (
    <ToastProvider>
      <InterventionPreviewProvider>
        <div className="min-h-screen">
          {marcImpersonacio}
          <SideNav
            userName={session.user.name}
            userRole={session.user.role}
            userEmail={session.user.email}
            visibleModules={visibleModulesList}
            hasJovent={hasJovent}
            isMaster={!!session.user.master}
          />
          <TopBar userName={session.user.name} isMaster={!!session.user.master} impersonacio={impersonacio} />
          <DesktopHeader
            userName={session.user.name}
            userRole={session.user.role}
            isMaster={!!session.user.master}
            impersonacio={impersonacio}
          />
          <MainContentWrapper>
            <ErrorBoundary>{children}</ErrorBoundary>
          </MainContentWrapper>
          <BottomNav
            userRole={session.user.role}
            userEmail={session.user.email}
            visibleModules={visibleModulesList}
            hasJovent={hasJovent}
            isMaster={!!session.user.master}
          />
          <InterventionPreviewPanel />
          <AlertRenderer />
          <TwoFactorGateModal />
          <CommandPalette />
        </div>
      </InterventionPreviewProvider>
    </ToastProvider>
  );
}
