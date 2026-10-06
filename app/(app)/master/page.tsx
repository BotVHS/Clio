import Link from "next/link";
import { redirect } from "next/navigation";
import type { Prisma, Role } from "@prisma/client";
import {
  Activity, Building2, Gauge, KeyRound, Landmark, ScrollText, Search, Settings, ShieldCheck, Users, Vote,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { auditActionLabel } from "@/lib/audit-labels";
import { etiquetaRol, ROLS } from "@/lib/roles";
import { IMPERSONACIO_DURADA_MS } from "@/lib/impersonacio";
import { ConsolaUsuariAccions } from "@/components/master/ConsolaUsuariAccions";

export const dynamic = "force-dynamic";

/**
 * Consola Master — només per a usuaris MASTER (el middleware i aquesta pàgina
 * ho comproven; mentre s'impersona, no és accessible). Vista de sistema,
 * usuaris i punt d'entrada de la impersonació.
 */

const ESTATS = {
  tots: "Tots",
  actius: "Actius",
  bloquejats: "Bloquejats",
  mcp: "Només MCP",
  municipi: "Només municipi",
} as const;
type Estat = keyof typeof ESTATS;

function dataCurta(d: Date | null | undefined): string {
  if (!d) return "—";
  return d.toLocaleString("ca-ES", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default async function ConsolaMasterPage({
  searchParams,
}: {
  searchParams: { q?: string; rol?: string; estat?: string };
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!session.user.master || session.user.impersonador) redirect("/");

  const q = (searchParams.q ?? "").trim().slice(0, 100);
  const rol = ROLS.includes(searchParams.rol as (typeof ROLS)[number]) ? (searchParams.rol as Role) : null;
  const estat: Estat = searchParams.estat && searchParams.estat in ESTATS ? (searchParams.estat as Estat) : "tots";

  const where: Prisma.UserWhereInput = {
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : {}),
    ...(rol ? { role: rol } : {}),
    ...(estat === "actius" ? { active: true } : {}),
    ...(estat === "bloquejats" ? { active: false } : {}),
    ...(estat === "mcp" ? { mcpOnly: true } : {}),
    ...(estat === "municipi" ? { municipiOnly: true } : {}),
  };

  const ara = new Date();
  const [
    totalUsuaris, usuarisActius, perRol, espaisMunicipals, espaisMunicipalsActius, espaisParlament,
    sessionsActives, impersonacionsActives, eventsRecents, usuaris, totalFiltrats,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { active: true } }),
    prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
    prisma.espaiMunicipal.count(),
    prisma.espaiMunicipal.count({ where: { actiu: true } }),
    prisma.espaiParlamentari.count(),
    prisma.userSession.count({ where: { revokedAt: null, lastSeenAt: { gte: new Date(ara.getTime() - 4 * 60 * 60 * 1000) } } }),
    prisma.userSession.count({ where: { revokedAt: null, impersonantUserId: { not: null }, impersonacioExpiraAt: { gt: ara } } }),
    prisma.auditLog.findMany({
      orderBy: { timestamp: "desc" },
      take: 14,
      select: { id: true, timestamp: true, action: true, userEmail: true, outcome: true, severity: true },
    }),
    prisma.user.findMany({
      where,
      orderBy: [{ active: "desc" }, { name: "asc" }],
      take: 100,
      select: {
        id: true, name: true, email: true, role: true, active: true, mcpOnly: true, municipiOnly: true,
        twoFactorEnabled: true,
        sessions: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, lastSeenAt: true } },
      },
    }),
    prisma.user.count({ where }),
  ]);

  const comptePerRol = Object.fromEntries(perRol.map((r) => [r.role, r._count._all])) as Partial<Record<Role, number>>;

  const xifres = [
    { label: "Usuaris", valor: totalUsuaris, detall: `${usuarisActius} actius`, icon: Users },
    { label: "Admins / Masters", valor: (comptePerRol.ADMIN ?? 0) + (comptePerRol.MASTER ?? 0), detall: `${comptePerRol.MASTER ?? 0} master`, icon: ShieldCheck },
    { label: "Espais municipals", valor: espaisMunicipals, detall: `${espaisMunicipalsActius} actius`, icon: Landmark },
    { label: "Espais parlamentaris", valor: espaisParlament, detall: "mòdul Parlament", icon: Vote },
    { label: "Sessions actives", valor: sessionsActives, detall: "darreres 4 h", icon: Activity },
    { label: "Impersonacions", valor: impersonacionsActives, detall: "obertes ara", icon: KeyRound },
  ];

  const accions = [
    { href: "/admin", label: "Administració", icon: Settings },
    { href: "/admin/permisos", label: "Control de permisos", icon: ShieldCheck },
    { href: "/admin/municipis", label: "Espais municipals", icon: Landmark },
    { href: "/parlament", label: "Espais parlamentaris", icon: Vote },
    { href: "/admin/sistema", label: "Sistema", icon: Building2 },
    { href: "/logs", label: "Auditoria", icon: ScrollText },
  ];

  return (
    <div className="max-w-6xl space-y-24">
      {/* Capçalera "control" */}
      <div className="rounded-card bg-master text-white px-24 py-20 shadow-card-md">
        <div className="flex items-center gap-10">
          <Gauge size={20} className="text-master-accent" />
          <h1 className="text-[22px] font-bold tracking-tight">Consola Master</h1>
          <span className="text-[9px] font-bold tracking-[1.5px] uppercase text-master px-6 py-2 rounded-small bg-master-accent">Master</span>
        </div>
        <p className="text-[12px] text-white/60 mt-8 max-w-2xl">
          Accés complet a tots els mòduls, a l&apos;administració i a tots els espais municipals i parlamentaris.
          Pots veure Clio com qualsevol altre usuari (impersonació, {Math.round(IMPERSONACIO_DURADA_MS / 60000)} min com a màxim,
          auditada i amb les accions sensibles bloquejades).
        </p>
      </div>

      {/* Visió general */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-12">
        {xifres.map(({ label, valor, detall, icon: Icon }) => (
          <div key={label} className="rounded-card bg-surface border border-border shadow-card px-16 py-14">
            <div className="flex items-center gap-6 text-text-tertiary">
              <Icon size={13} />
              <p className="text-[11px] font-medium truncate">{label}</p>
            </div>
            <p className="text-[24px] font-bold text-text-primary mt-6 leading-none">{valor}</p>
            <p className="text-[11px] text-text-tertiary mt-4">{detall}</p>
          </div>
        ))}
      </section>

      {/* Accions ràpides */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-10">Accions ràpides</p>
        <div className="flex flex-wrap gap-8">
          {accions.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex items-center gap-8 rounded-small border border-border bg-surface px-12 py-8 text-[12px] font-medium text-text-secondary hover:text-text-primary hover:border-master-accent transition-colors"
            >
              <Icon size={14} />
              {label}
            </Link>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-20">
        {/* Usuaris */}
        <section className="xl:col-span-2 space-y-12">
          <div className="flex items-end justify-between gap-12 flex-wrap">
            <p className="text-section-label uppercase text-text-tertiary">
              Usuaris <span className="normal-case tracking-normal font-normal">({usuaris.length} de {totalFiltrats})</span>
            </p>
          </div>

          <form method="get" className="flex flex-wrap gap-8 items-center">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" />
              <input
                name="q"
                defaultValue={q}
                placeholder="Cerca per nom o email…"
                className="w-full rounded-small border border-border bg-surface pl-32 pr-10 py-8 text-[13px] focus:outline-none focus:border-master-accent"
              />
            </div>
            <select name="rol" defaultValue={rol ?? ""} className="rounded-small border border-border bg-surface px-10 py-8 text-[13px]">
              <option value="">Tots els rols</option>
              {ROLS.map((r) => (
                <option key={r} value={r}>{etiquetaRol(r)}</option>
              ))}
            </select>
            <select name="estat" defaultValue={estat} className="rounded-small border border-border bg-surface px-10 py-8 text-[13px]">
              {Object.entries(ESTATS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <button type="submit" className="rounded-small bg-master text-white px-14 py-8 text-[12px] font-semibold hover:bg-master-soft transition-colors">
              Filtrar
            </button>
          </form>

          <div className="rounded-card bg-surface border border-border shadow-card overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="text-left text-text-tertiary border-b border-border">
                  <th className="px-14 py-10 font-medium">Usuari</th>
                  <th className="px-10 py-10 font-medium">Rol</th>
                  <th className="px-10 py-10 font-medium">Estat</th>
                  <th className="px-10 py-10 font-medium whitespace-nowrap">Darrer accés</th>
                  <th className="px-14 py-10 font-medium text-right">Accions</th>
                </tr>
              </thead>
              <tbody>
                {usuaris.length === 0 && (
                  <tr><td colSpan={5} className="px-14 py-20 text-center text-text-tertiary italic">Cap usuari coincideix amb el filtre.</td></tr>
                )}
                {usuaris.map((u) => {
                  const darrera = u.sessions[0];
                  const isMe = u.id === session.user.id;
                  return (
                    <tr key={u.id} className={`border-b border-border last:border-0 ${u.active ? "" : "opacity-60"}`}>
                      <td className="px-14 py-10 min-w-[180px]">
                        <p className="font-medium text-text-primary truncate">
                          {u.name}
                          {isMe && <span className="ml-6 text-text-tertiary font-normal">(tu)</span>}
                        </p>
                        <p className="text-text-tertiary truncate">{u.email}</p>
                      </td>
                      <td className="px-10 py-10">
                        <span className={`inline-block text-[11px] font-semibold px-8 py-2 rounded-pill border whitespace-nowrap ${
                          u.role === "MASTER" ? "bg-master text-master-accent border-master"
                            : u.role === "ADMIN" ? "border-text-primary text-text-primary" : "border-border text-text-tertiary"
                        }`}>
                          {etiquetaRol(u.role)}
                        </span>
                      </td>
                      <td className="px-10 py-10">
                        <div className="flex flex-wrap gap-4">
                          <span className={u.active ? "text-green-600" : "text-red-500"}>{u.active ? "Actiu" : "Bloquejat"}</span>
                          {u.mcpOnly && <span className="text-brand">· MCP</span>}
                          {u.municipiOnly && <span className="text-brand">· Municipi</span>}
                          {u.twoFactorEnabled && <span className="text-text-tertiary">· 2FA</span>}
                        </div>
                      </td>
                      <td className="px-10 py-10 text-text-secondary whitespace-nowrap" title={darrera ? `Darrera activitat: ${dataCurta(darrera.lastSeenAt)}` : undefined}>
                        {dataCurta(darrera?.createdAt)}
                      </td>
                      <td className="px-14 py-10">
                        <ConsolaUsuariAccions
                          usuari={{ id: u.id, nom: u.name, role: u.role, active: u.active, municipiOnly: u.municipiOnly }}
                          esJo={isMe}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Activitat recent */}
        <section className="space-y-12">
          <div className="flex items-center justify-between">
            <p className="text-section-label uppercase text-text-tertiary">Auditoria recent</p>
            <Link href="/logs" className="text-[11px] text-text-tertiary hover:text-text-primary">Veure-ho tot →</Link>
          </div>
          <ul className="rounded-card bg-surface border border-border shadow-card divide-y divide-border">
            {eventsRecents.length === 0 && <li className="px-14 py-12 text-[12px] text-text-tertiary italic">Sense events.</li>}
            {eventsRecents.map((e) => (
              <li key={e.id} className="px-14 py-10">
                <div className="flex items-center gap-6">
                  <span className={`w-[6px] h-[6px] rounded-full shrink-0 ${
                    e.outcome !== "SUCCESS" ? "bg-red-500" : e.action.startsWith("MASTER_") || e.severity === "CRITICAL" ? "bg-master-accent" : "bg-text-tertiary"
                  }`} />
                  <p className="text-[12px] font-medium text-text-primary truncate">{auditActionLabel(e.action)}</p>
                </div>
                <p className="text-[11px] text-text-tertiary truncate mt-2">
                  {dataCurta(e.timestamp)} · {e.userEmail ?? "sistema"}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
