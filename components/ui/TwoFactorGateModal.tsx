"use client";

import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ShieldAlert } from "lucide-react";

/**
 * Avís obligatori i NO tancable per a ADMIN sense 2FA activat (visualment calcat
 * a l'AlertModal d'AlertRenderer.tsx, però sense botó de tancar ni click-fora).
 * Desapareix sol quan `session.user.twoFactorEnabled` passa a true (revalidació
 * de sessió cada 60s, o a l'instant via `update()` en confirmar el 2FA).
 */
export function TwoFactorGateModal() {
  const { data: session, status } = useSession();
  const pathname = usePathname();
  const router = useRouter();

  if (status !== "authenticated" || !session?.user) return null;
  if (session.user.role !== "ADMIN" || session.user.twoFactorEnabled) return null;
  if (pathname?.startsWith("/compte/seguretat")) return null;

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-16 bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-[440px] bg-surface rounded-card border border-border shadow-xl overflow-hidden">
        <div className="flex items-center gap-12 px-20 py-16 border-b bg-red-100 border-red-200">
          <ShieldAlert size={20} className="text-red-500" />
          <h2 className="text-[15px] font-semibold text-text-primary flex-1">
            Cal activar la verificació en dos passos
          </h2>
        </div>
        <div className="px-20 py-16">
          <p className="text-[14px] text-text-secondary leading-relaxed">
            Els comptes d&apos;administrador han de tenir activat un segon factor (TOTP o una clau
            d&apos;accés) abans de continuar. Aquest avís es tancarà automàticament un cop el
            configuris.
          </p>
        </div>
        <div className="px-20 pb-20">
          <button
            onClick={() => router.push("/compte/seguretat")}
            className="w-full py-10 bg-brand text-white text-[14px] font-medium rounded-small hover:bg-brand-hover transition-colors"
          >
            Configurar ara
          </button>
        </div>
      </div>
    </div>
  );
}
