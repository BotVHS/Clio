import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { JoventTabs } from "@/components/jovent/JoventTabs";
import { getTerritoriFull } from "@/lib/jovent-data";
import { permisosTaulerJovent } from "@/lib/jovent-tauler-access";
import "./jovent.css";

export default async function JoventLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const responsable = await prisma.joventResponsable.findUnique({
    where: { userId: session.user.id },
  });

  // Allow access if ADMIN or registered responsable
  if (!responsable && session.user.role !== "ADMIN") {
    redirect("/");
  }

  // Permís granular: un admin pot ocultar la secció Jovent a un responsable
  const allowed = await hasPermission(session.user.id, session.user.role, "jovent", "VIEW");
  if (!allowed) redirect("/");

  const rol       = responsable?.rol   ?? "ASSESSOR_GENERAL";
  const territori = responsable?.territori ?? null;
  const territoriFull = territori ? getTerritoriFull(territori) : null;
  const tauler = await permisosTaulerJovent(session.user);

  return (
    // Jovent usa blau (#0F4C81) com a color de marca, no el vermell global del portal
    <div className="pt-[52px]" style={{
      "--brand":       "#0F4C81",
      "--brand-hover": "#0a3a63",
      "--brand-light": "#e8f0f9",
    } as React.CSSProperties}>
      <JoventTabs
        isAdmin={session.user.role === "ADMIN"}
        territori={territoriFull?.nom ?? null}
        rol={rol}
        tauler={tauler.veure}
      />
      <div style={{ padding: "24px 28px" }}>
        {children}
      </div>
    </div>
  );
}
