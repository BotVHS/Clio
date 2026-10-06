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
import { CountBadge, EmptyState, PageHeader, SectionLabel, StatusBadge } from "@/components/parlament/ui";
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
    <div className="max-w-[1100px] space-y-24">
      <PageHeader
        icon={<Landmark size={18} />}
        eyebrow="Parlament de Catalunya"
        title="Espais parlamentaris"
        subtitle="Espais de treball del grup parlamentari: composició de la cambra, tauler de l'equip i preparació de sessions."
        actions={potCrear && <CrearEspaiParlament />}
      />

      {espais.length === 0 ? (
        <EmptyState
          icon={<Landmark size={20} />}
          title="No ets membre de cap espai parlamentari"
          text={
            potCrear
              ? "Crea l'espai del grup parlamentari i afegeix-hi l'equip."
              : "L'accés als espais parlamentaris s'ha d'autoritzar expressament. Demana-ho a un administrador de l'espai."
          }
          action={potCrear && <CrearEspaiParlament />}
        />
      ) : (
        <section className="space-y-10" aria-labelledby="espais-meus">
          <SectionLabel>
            <span id="espais-meus">{espais.length === 1 ? "El teu espai" : "Els teus espais"}</span>
            <CountBadge value={espais.length} />
          </SectionLabel>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-12">
            {espais.map((e) => (
              <li key={e.id} className="min-w-0">
                <EspaiCard
                  href={`/parlament/${e.slug}`}
                  nom={e.nom}
                  legislatura={e.legislatura}
                  grupPropi={e.grupPropi}
                  descripcio={e.descripcio}
                  etiqueta={`${PARLAMENT_CARREC_LABELS[e.carrec as ParlamentCarrecKey] ?? e.carrec} · ${e.rolNom}`}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {altres.length > 0 && (
        <section className="space-y-10" aria-labelledby="espais-altres">
          <SectionLabel>
            <ShieldCheck size={12} aria-hidden />
            <span id="espais-altres">Altres espais · {session.user.master ? "accés de master" : <>gestió d&apos;administrador</>}</span>
            <CountBadge value={altres.length} />
          </SectionLabel>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-12">
            {altres.map((e) => (
              <li key={e.id} className="min-w-0">
                <EspaiCard
                  href={`/parlament/${e.slug}`}
                  nom={e.nom}
                  legislatura={e.legislatura}
                  grupPropi={e.grupPropi}
                  descripcio={`${e._count.membres} ${e._count.membres === 1 ? "membre" : "membres"} · ${e._count.tasques} targetes`}
                  etiqueta="Gestió"
                  apagat={!e.actiu}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function EspaiCard({
  href, nom, legislatura, grupPropi, descripcio, etiqueta, apagat,
}: {
  href: string;
  nom: string;
  legislatura: string | null;
  grupPropi: string | null;
  descripcio: string | null;
  etiqueta: string;
  apagat?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`group flex flex-col h-full gap-12 px-18 py-16 rounded-card border border-border bg-surface shadow-card hover:shadow-card-hover hover:border-slate-300 transition-[border-color,box-shadow] motion-reduce:transition-none ${apagat ? "opacity-70" : ""}`}
    >
      <div className="flex items-start gap-12">
        <span className="w-[40px] h-[40px] rounded-card bg-brand-light text-brand flex items-center justify-center shrink-0" aria-hidden>
          <Landmark size={18} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-semibold text-text-primary leading-snug group-hover:text-brand transition-colors">{nom}</p>
          {grupPropi && <p className="text-[12px] text-text-secondary truncate mt-2">{grupPropi}</p>}
        </div>
        <ChevronRight size={16} className="text-text-tertiary group-hover:text-brand group-hover:translate-x-[2px] motion-reduce:group-hover:translate-x-0 transition-all shrink-0 mt-2" aria-hidden />
      </div>
      {descripcio && <p className="text-[13px] text-text-secondary leading-relaxed line-clamp-2">{descripcio}</p>}
      <div className="flex flex-wrap items-center gap-6 mt-auto pt-2">
        {legislatura && <StatusBadge tone="brand" size="xs">{legislatura} legislatura</StatusBadge>}
        <StatusBadge size="xs">{etiqueta}</StatusBadge>
        {apagat && <StatusBadge size="xs" tone="warning">Desactivat</StatusBadge>}
      </div>
    </Link>
  );
}
