import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Landmark, Settings, ShieldCheck } from "lucide-react";
import { auth } from "@/lib/auth";
import { currentMunicipiUser, isClioAdmin, listUserEspais } from "@/lib/municipi-access";
import { EmptyState, HeroCard } from "@/components/municipi/tauler/ui";

/**
 * /municipi — municipis de l'usuari. Sense sessió, el middleware hi serveix
 * el login municipal. Un compte exclusiu amb un sol municipi hi entra directe.
 */
export default async function MunicipisPage() {
  const session = await auth();
  if (!session?.user) redirect("/acces-municipi");

  const user = await currentMunicipiUser(session);
  const espais = await listUserEspais(session.user.id);
  if (user.municipiOnly && espais.length === 1) redirect(`/municipi/${espais[0].slug}`);
  const admin = isClioAdmin(user);

  return (
    <div className="max-w-4xl space-y-20">
      <HeroCard
        icon={<Landmark size={20} />}
        title="Municipis"
        subtitle="Espais de treball compartimentats per municipi"
        right={
          admin && (
            <Link
              href="/admin/municipis"
              className="inline-flex items-center gap-6 h-[32px] text-[12px] font-semibold text-white px-12 rounded-small bg-white/10 hover:bg-white/20 ring-1 ring-inset ring-white/15 transition-colors"
            >
              <Settings size={13} /> Gestionar
            </Link>
          )
        }
      />

      {espais.length === 0 ? (
        <EmptyState
          className="border border-dashed border-border rounded-card bg-surface"
          icon={<Landmark size={20} />}
          title="No tens accés a cap municipi"
          text={
            admin
              ? `Com a ${session.user.master ? "master" : "administrador"} pots crear municipis i afegir-t'hi des de l'administració.`
              : "L'accés als municipis s'ha d'autoritzar expressament. Demana-ho a un administrador."
          }
        />
      ) : (
        <div className="space-y-8">
          <p className="text-[11px] font-bold uppercase tracking-[1px] text-text-secondary px-2">
            {espais.length === 1 ? "El teu municipi" : `Els teus municipis · ${espais.length}`}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
            {espais.map((e) => (
              <Link
                key={e.id}
                href={`/municipi/${e.slug}`}
                className="group flex items-center gap-12 px-16 py-14 rounded-card border border-border bg-surface shadow-card hover:shadow-card-hover hover:border-slate-300 hover:-translate-y-[1px] transition-all"
              >
                <div className="w-[40px] h-[40px] rounded-card bg-gradient-to-br from-slate-600 to-slate-900 flex items-center justify-center shrink-0 shadow-sm">
                  <Landmark size={17} className="text-white" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[15px] font-semibold text-text-primary truncate group-hover:text-brand transition-colors">{e.nom}</p>
                  {e.descripcio ? (
                    <p className="text-[12px] text-text-secondary truncate">{e.descripcio}</p>
                  ) : (
                    <p className="inline-flex items-center gap-4 text-[12px] text-text-secondary">
                      <ShieldCheck size={12} className="text-text-tertiary" /> {e.rolNom}
                    </p>
                  )}
                </div>
                {e.descripcio && (
                  <span className="hidden md:inline-flex text-[11px] font-medium px-8 py-[3px] rounded-pill border border-border text-text-secondary bg-background whitespace-nowrap">{e.rolNom}</span>
                )}
                <ChevronRight size={16} className="text-text-tertiary group-hover:text-brand group-hover:translate-x-[2px] transition-all shrink-0" />
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
