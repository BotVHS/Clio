import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Landmark, Settings } from "lucide-react";
import { auth } from "@/lib/auth";
import { currentMunicipiUser, isClioAdmin, listUserEspais } from "@/lib/municipi-access";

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
    <div className="max-w-3xl space-y-20">
      <div className="relative overflow-hidden rounded-card bg-gradient-to-br from-slate-600 via-slate-700 to-slate-900 px-24 py-20 shadow-card-md">
        <div className="absolute -top-12 -right-12 w-[140px] h-[140px] rounded-full bg-white/5 pointer-events-none" />
        <div className="relative flex items-center gap-14">
          <div className="w-[44px] h-[44px] rounded-card bg-white/15 flex items-center justify-center flex-shrink-0">
            <Landmark size={20} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-[20px] font-bold text-white leading-tight">Municipis</h1>
            <p className="text-[12px] text-white/70 mt-3">Espais de treball compartimentats per municipi</p>
          </div>
          {admin && (
            <Link
              href="/admin/municipis"
              className="flex items-center gap-6 text-[12px] font-medium text-white/80 hover:text-white px-10 py-6 rounded-card bg-white/10 hover:bg-white/15 transition-colors"
            >
              <Settings size={13} /> Gestionar
            </Link>
          )}
        </div>
      </div>

      {espais.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-10 py-40 text-center border border-dashed border-border rounded-card">
          <Landmark size={28} className="text-text-tertiary" />
          <div className="max-w-sm">
            <p className="text-[14px] font-medium text-text-primary">No tens accés a cap municipi</p>
            <p className="text-[12px] text-text-tertiary mt-3">
              {admin
                ? "Com a administrador pots crear municipis i afegir-t'hi des de l'administració."
                : "L'accés als municipis s'ha d'autoritzar expressament. Demana-ho a un administrador."}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {espais.map((e) => (
            <Link
              key={e.id}
              href={`/municipi/${e.slug}`}
              className="flex items-center gap-12 px-16 py-14 rounded-card border border-border bg-surface hover:border-slate-300 hover:bg-slate-50 transition-colors"
            >
              <div className="w-[34px] h-[34px] rounded-card bg-slate-100 flex items-center justify-center shrink-0">
                <Landmark size={16} className="text-slate-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[14px] font-semibold text-text-primary truncate">{e.nom}</p>
                {e.descripcio && <p className="text-[12px] text-text-tertiary truncate">{e.descripcio}</p>}
              </div>
              <span className="text-[11px] px-8 py-[2px] rounded-pill border border-border text-text-secondary">{e.rolNom}</span>
              <ChevronRight size={15} className="text-text-tertiary" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
