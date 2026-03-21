import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { BottomNav } from "@/components/ui/BottomNav";
import { SideNav } from "@/components/ui/SideNav";
import { TopBar } from "@/components/ui/TopBar";
import { ToastProvider } from "@/components/ui/Toast";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";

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
        <SideNav userName={session.user.name} userRole={session.user.role} />
        <TopBar userName={session.user.name} />
        <div className="pt-[48px] pb-[72px] lg:pt-0 lg:pb-0 lg:pl-[200px]">
          <main className="px-16 py-20 lg:px-32 lg:py-28">
            <ErrorBoundary>{children}</ErrorBoundary>
          </main>
        </div>
        <BottomNav userRole={session.user.role} />
      </div>
    </ToastProvider>
  );
}
