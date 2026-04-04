import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { BottomNav } from "@/components/ui/BottomNav";
import { SideNav } from "@/components/ui/SideNav";
import { TopBar } from "@/components/ui/TopBar";
import { ToastProvider } from "@/components/ui/Toast";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { AlertRenderer } from "@/components/ui/AlertRenderer";
import { DesktopHeader } from "@/components/ui/DesktopHeader";
import { InterventionPreviewPanel } from "@/components/ui/InterventionPreviewPanel";
import { MainContentWrapper } from "@/components/ui/MainContentWrapper";
import { InterventionPreviewProvider } from "@/contexts/InterventionPreviewContext";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  return (
    <ToastProvider>
      <InterventionPreviewProvider>
        <div className="min-h-screen">
          <SideNav userName={session.user.name} userRole={session.user.role} userEmail={session.user.email} />
          <TopBar userName={session.user.name} />
          <DesktopHeader userName={session.user.name} userRole={session.user.role} />
          <MainContentWrapper>
            <ErrorBoundary>{children}</ErrorBoundary>
          </MainContentWrapper>
          <BottomNav userRole={session.user.role} userEmail={session.user.email} />
          <InterventionPreviewPanel />
          <AlertRenderer />
        </div>
      </InterventionPreviewProvider>
    </ToastProvider>
  );
}
