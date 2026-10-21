"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { Home, LogOut, ShieldCheck, ScrollText, Share2, HardDrive, FileText, Users, Landmark, Library, Search, Building2, Network, CalendarDays, Vote, Gauge, Clapperboard, Map as MapIcon, ClipboardCheck, Waypoints } from "lucide-react";

const LOGS_OWNER_EMAIL = "xlbert@proton.me";

const navItems = [
  { href: "/",               icon: Home,      label: "Inici",             module: null              },
  { href: "/cerca-universal", icon: Search,   label: "Cerca universal",   module: null              },
  { href: "/intervencions",  icon: FileText,  label: "Activitat Parlamentària", module: "intervencions"   },
  { href: "/agenda",         icon: CalendarDays, label: "Agenda",         module: "agenda"          },
  { href: "/municipi",       icon: Landmark,  label: "Municipi",          module: "municipi"        },
  { href: "/parlament",      icon: Vote,      label: "Parlament",         module: "parlament"       },
  { href: "/institucions",   icon: Building2, label: "Institucions",      module: "institucions"    },
  { href: "/coneixement",    icon: Library,   label: "Base Coneixement",  module: "coneixement"     },
  { href: "/arxius",         icon: HardDrive, label: "Arxius",            module: "drive"           },
  { href: "/organigrama",    icon: Network,   label: "Organigrama",       module: "organigrama"     },
  { href: "/investigacio",   icon: Waypoints, label: "Investigació",      module: "investigacio"    },
  { href: "/atles",          icon: MapIcon,   label: "Atles territorial", module: "atles"           },
  { href: "/dia-d",          icon: ClipboardCheck, label: "Dia D",        module: "diad"            },
  { href: "/xarxes-socials", icon: Share2,    label: "Xarxes Socials",    module: "xarxes-socials"  },
  { href: "/altaveu",        icon: Clapperboard, label: "Altaveu",        module: "altaveu"         },
];

interface SideNavProps {
  userName?: string | null;
  userRole?: string | null;
  userEmail?: string | null;
  visibleModules?: string[];
  hasJovent?: boolean;
  /** Usuari MASTER (no impersonant): tema "control" fosc i accés a la Consola Master */
  isMaster?: boolean;
}

export function SideNav({ userName, userRole, userEmail, visibleModules, hasJovent, isMaster }: SideNavProps) {
  const pathname = usePathname();

  async function handleSignOut() {
    // No fem servir callbackUrl absolut: darrere del reverse proxy de Docker,
    // NextAuth pot resoldre'l cap a l'adreça interna del contenidor en lloc del
    // domini públic. Naveguem nosaltres mateixos, sempre relatiu.
    await signOut({ redirect: false });
    window.location.href = "/login";
  }

  const navLinkClass = (active: boolean) =>
    `relative flex items-center gap-10 px-12 py-[10px] rounded-card text-[13px] font-medium transition-all duration-150 ${
      active
        ? `bg-white/15 text-white before:absolute before:left-0 before:top-1/2 before:-translate-y-1/2 before:h-[18px] before:w-[3px] before:rounded-r-full ${isMaster ? "before:bg-master-accent" : "before:bg-white"}`
        : "text-white/60 hover:text-white hover:bg-white/10 active:bg-white/15"
    }`;

  const filteredItems = navItems.filter(
    ({ module }) => module === null || !visibleModules || visibleModules.includes(module)
  );

  return (
    <aside className={`hidden lg:flex print:!hidden fixed left-0 top-0 h-screen w-[220px] flex-col z-50 ${isMaster ? "bg-master border-r border-master-accent/30" : "bg-brand"}`}>
      {/* Logo */}
      <div className="px-20 pt-24 pb-20 border-b border-white/10">
        <p className="text-[9px] font-bold tracking-[2px] uppercase text-white/40 mb-8">Aliança Catalana</p>
        <div className="flex items-center gap-8">
          <p className="text-[22px] font-bold tracking-tight text-white leading-none">Clio</p>
          {isMaster && (
            <span className="text-[9px] font-bold tracking-[1.5px] uppercase text-master px-6 py-2 rounded-small bg-master-accent leading-none" title="Categoria MASTER: accés complet">
              Master
            </span>
          )}
        </div>
        {userName && (
          <Link href="/compte" className="text-[11px] text-white/45 hover:text-white/80 mt-10 truncate leading-none block transition-colors" title="El meu compte">
            {userName}
          </Link>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 px-10 py-16 space-y-[2px] overflow-y-auto">
        <p className="text-[9px] font-bold tracking-[1.5px] uppercase text-white/25 px-12 mb-8">Navegació</p>

        {filteredItems.map(({ href, icon: Icon, label }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link key={href} href={href} className={navLinkClass(active)}>
              <Icon size={15} strokeWidth={active ? 2.2 : 1.8} />
              {label}
            </Link>
          );
        })}

        {(hasJovent || userRole === "ADMIN") && (
          <Link href="/jovent" className={navLinkClass(pathname.startsWith("/jovent"))}>
            <Users size={15} strokeWidth={pathname.startsWith("/jovent") ? 2.2 : 1.8} />
            Jovent
          </Link>
        )}

        {(isMaster || userRole === "ADMIN" || visibleModules?.includes("admin") || userEmail === LOGS_OWNER_EMAIL) && (
          <div className="pt-12 mt-4 border-t border-white/10">
            <p className="text-[9px] font-bold tracking-[1.5px] uppercase text-white/25 px-12 mb-8">Sistema</p>
            {isMaster && (
              <Link href="/master" className={`${navLinkClass(pathname.startsWith("/master"))} ${pathname.startsWith("/master") ? "" : "text-master-accent/90 hover:text-master-accent"}`}>
                <Gauge size={15} strokeWidth={pathname.startsWith("/master") ? 2.2 : 1.8} />
                Consola Master
              </Link>
            )}
            {(userRole === "ADMIN" || visibleModules?.includes("admin")) && (
              <Link href="/admin" className={navLinkClass(pathname.startsWith("/admin"))}>
                <ShieldCheck size={15} strokeWidth={pathname.startsWith("/admin") ? 2.2 : 1.8} />
                Admin
              </Link>
            )}
            {(userEmail === LOGS_OWNER_EMAIL || isMaster) && (
              <Link href="/logs" className={navLinkClass(pathname.startsWith("/logs"))}>
                <ScrollText size={15} strokeWidth={pathname.startsWith("/logs") ? 2.2 : 1.8} />
                Auditoria
              </Link>
            )}
          </div>
        )}
      </nav>

      {/* Logout */}
      <div className="px-10 py-16 border-t border-white/10">
        <button
          onClick={handleSignOut}
          className="flex items-center gap-10 px-12 py-[10px] w-full rounded-card text-[13px] font-medium text-white/45 hover:text-white hover:bg-white/10 active:bg-white/15 transition-all duration-150"
        >
          <LogOut size={15} strokeWidth={1.8} />
          Tancar sessió
        </button>
      </div>
    </aside>
  );
}
