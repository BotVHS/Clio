import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { contextAltaveu, nivellEntrada } from "@/lib/altaveu/acces";
import { potAltaveu } from "@/lib/altaveu/db";
import { AltaveuApp } from "@/components/altaveu/AltaveuApp";

export const dynamic = "force-dynamic";

/**
 * Secció global Altaveu (docs/altaveu/v2-pla.md §3.1): subpestanyes Projectes ·
 * Mitjans · Exportacions · Marca. L'editor (/altaveu/p/[id]) té carcassa pròpia.
 * Hi entra qui té el permís global `altaveu` o és membre d'algun espai amb
 * Altaveu; els comptes `municipiOnly` ho fan pel muntatge de l'espai (middleware).
 */
export default async function AltaveuLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const ctx = await contextAltaveu(session);
  if (nivellEntrada(ctx) === "NONE") {
    return <p className="text-[13px] text-text-secondary">No tens accés a Altaveu. Demana-ho a un administrador.</p>;
  }
  return (
    <AltaveuApp ambit={{ espai: null, arrel: "/altaveu" }} pot={potAltaveu(ctx)}>
      {children}
    </AltaveuApp>
  );
}
