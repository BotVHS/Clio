import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getUserVisibleModules } from "@/lib/module-permissions";
import { prisma } from "@/lib/prisma";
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

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  // Comptes "només MCP": sense sidenav ni navegació normal — el middleware ja
  // restringeix la navegació a /compte/*, aquí només amaguem la interfície.
  if (session.user.mcpOnly) {
    return (
      <ToastProvider>
        <div className="min-h-screen">
          <McpOnlyTopBar />
          <main className="px-16 py-24 lg:px-40 lg:py-40">
            <ErrorBoundary>{children}</ErrorBoundary>
          </main>
          <AlertRenderer />
          <TwoFactorGateModal />
        </div>
      </ToastProvider>
    );
  }

  const [visibleModules, joventResponsable] = await Promise.all([
    getUserVisibleModules(session.user.id, session.user.role),
    prisma.joventResponsable.findUnique({ where: { userId: session.user.id }, select: { id: true } }),
  ]);
  const visibleModulesList = Array.from(visibleModules);
  const hasJovent =
    (!!joventResponsable && visibleModules.has("jovent")) || session.user.role === "ADMIN";

  return (
    <ToastProvider>
      <InterventionPreviewProvider>
        <div className="min-h-screen">
          <SideNav
            userName={session.user.name}
            userRole={session.user.role}
            userEmail={session.user.email}
            visibleModules={visibleModulesList}
            hasJovent={hasJovent}
          />
          <TopBar userName={session.user.name} />
          <DesktopHeader userName={session.user.name} userRole={session.user.role} />
          <MainContentWrapper>
            <ErrorBoundary>{children}</ErrorBoundary>
          </MainContentWrapper>
          <BottomNav
            userRole={session.user.role}
            userEmail={session.user.email}
            visibleModules={visibleModulesList}
            hasJovent={hasJovent}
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
