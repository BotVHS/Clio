import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { BottomNav } from "@/components/ui/BottomNav";
import { SideNav } from "@/components/ui/SideNav";
import { TopBar } from "@/components/ui/TopBar";
import { ToastProvider } from "@/components/ui/Toast";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { AlertRenderer } from "@/components/ui/AlertRenderer";
import { DesktopHeader } from "@/components/ui/DesktopHeader";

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
      <div className="min-h-screen">
        <SideNav userName={session.user.name} userRole={session.user.role} userEmail={session.user.email} />
        <TopBar userName={session.user.name} />
        <DesktopHeader userName={session.user.name} userRole={session.user.role} />
        <div className="pt-[48px] pb-[72px] lg:pt-[52px] lg:pb-0 lg:pl-[220px]">
          <main className="px-16 py-20 lg:px-32 lg:py-28">
            <ErrorBoundary>{children}</ErrorBoundary>
          </main>
        </div>
        <BottomNav userRole={session.user.role} userEmail={session.user.email} />
        <AlertRenderer />
      </div>
    </ToastProvider>
  );
}
