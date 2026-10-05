import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Landmark, ShieldCheck } from "lucide-react";
import { auth } from "@/lib/auth";
import {
  currentParlamentUser,
  esUsuariClio,
  isClioAdminParlament,
  listUserEspaisParlament,
  potCrearEspaisParlament,
} from "@/lib/parlament-espai-access";
import { listTotsEspaisParlament } from "@/lib/parlament-espai-db";
import { PARLAMENT_CARREC_LABELS, type ParlamentCarrecKey } from "@/lib/parlament-espai-permissions";
import { EmptyState, HeroCard } from "@/components/parlament/tauler/ui";
import { CrearEspaiParlament } from "@/components/parlament/CrearEspaiParlament";

/**
 * /parlament — espais parlamentaris de l'usuari (grup parlamentari, per
 * legislatura). Els administradors de Clio veuen també la resta d'espais per
 * gestionar-los; qui té el permís global «parlament» (EDIT) en pot crear.
 */
export default async function ParlamentPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const user = await currentParlamentUser(session);
  if (!esUsuariClio(user)) redirect("/");

  const [espais, potCrear] = await Promise.all([listUserEspaisParlament(user.id), potCrearEspaisParlament(user)]);
  const admin = isClioAdminParlament(user);
  const meus = new Set(espais.map((e) => e.id));
  const altres = admin ? (await listTotsEspaisParlament()).filter((e) => !meus.has(e.id)) : [];

  return (
    <div className="max-w-4xl space-y-20">
      <HeroCard
        icon={<Landmark size={20} />}
        eyebrow="Parlament de Catalunya"
        title="Parlament"
        subtitle="Espais de treball del grup parlamentari: activitat, tauler de l'equip i preparació de sessions"
        right={potCrear && <CrearEspaiParlament />}
      />

      {espais.length === 0 ? (
        <EmptyState
          className="border border-dashed border-border rounded-card bg-surface"
          icon={<Landmark size={20} />}
          title="No ets membre de cap espai parlamentari"
          text={
            potCrear
              ? "Crea l'espai del grup parlamentari i afegeix-hi l'equip."
              : "L'accés als espais parlamentaris s'ha d'autoritzar expressament. Demana-ho a un administrador de l'espai."
          }
        />
      ) : (
        <section className="space-y-8">
          <p className="text-[11px] font-bold uppercase tracking-[1px] text-text-secondary px-2">
            {espais.length === 1 ? "El teu espai" : `Els teus espais · ${espais.length}`}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
            {espais.map((e) => (
              <EspaiCard
                key={e.id}
                href={`/parlament/${e.slug}`}
                nom={e.nom}
                detall={[e.legislatura && `${e.legislatura} legislatura`, e.grupPropi].filter(Boolean).join(" · ") || e.descripcio}
                etiqueta={`${PARLAMENT_CARREC_LABELS[e.carrec as ParlamentCarrecKey] ?? e.carrec} · ${e.rolNom}`}
              />
            ))}
          </div>
        </section>
      )}

      {altres.length > 0 && (
        <section className="space-y-8">
          <p className="text-[11px] font-bold uppercase tracking-[1px] text-text-secondary px-2 flex items-center gap-6">
            <ShieldCheck size={12} /> Altres espais (gestió d&apos;administrador) · {altres.length}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
            {altres.map((e) => (
              <EspaiCard
                key={e.id}
                href={`/parlament/${e.slug}`}
                nom={e.nom}
                detall={`${e._count.membres} membres${e.actiu ? "" : " · desactivat"}`}
                etiqueta="Gestió"
                apagat={!e.actiu}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function EspaiCard({ href, nom, detall, etiqueta, apagat }: { href: string; nom: string; detall: string | null; etiqueta: string; apagat?: boolean }) {
  return (
    <Link
      href={href}
      className={`group flex items-center gap-12 px-16 py-14 rounded-card border border-border bg-surface shadow-card hover:shadow-card-hover hover:border-slate-300 hover:-translate-y-[1px] transition-all ${apagat ? "opacity-60" : ""}`}
    >
      <div className="w-[40px] h-[40px] rounded-card bg-gradient-to-br from-slate-600 to-slate-900 flex items-center justify-center shrink-0 shadow-sm">
        <Landmark size={17} className="text-white" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[15px] font-semibold text-text-primary truncate group-hover:text-brand transition-colors">{nom}</p>
        {detall && <p className="text-[12px] text-text-secondary truncate">{detall}</p>}
      </div>
      <span className="hidden md:inline-flex text-[11px] font-medium px-8 py-[3px] rounded-pill border border-border text-text-secondary bg-background whitespace-nowrap">{etiqueta}</span>
      <ChevronRight size={16} className="text-text-tertiary group-hover:text-brand group-hover:translate-x-[2px] transition-all shrink-0" />
    </Link>
  );
}
