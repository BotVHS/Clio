"use client";

/**
 * Barra inferior mòbil reduïda (ADMIN i MASTER): «Inici» + fins a 3 mòduls
 * fixats + «Més», que obre un full inferior accessible amb tots els mòduls
 * agrupats per àrea, cercador i opció de fixar-los a la barra.
 * Només es mostra per sota de `lg`; l'escriptori no canvia.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Building2, CalendarDays, CircleUser, Clapperboard, FileText, Gauge, HardDrive, Home, Landmark, LayoutGrid,
  ClipboardCheck, Library, Map as MapIcon, Network, Newspaper, Pin, ScrollText, Search, Share2, ShieldCheck, Users, Vote, Waypoints, X,
  type LucideIcon,
} from "lucide-react";
import {
  FIXATS_PER_DEFECTE, MAX_FIXATS, desarFixats, esborrarFixats, hrefActiu, llegirFixats,
} from "@/lib/navegacio-mobil";

type Grup = "Treball parlamentari" | "Municipal" | "Organització i eleccions" | "Coneixement i arxius" | "Comunicació" | "Administració";
const GRUPS: Grup[] = ["Treball parlamentari", "Municipal", "Organització i eleccions", "Coneixement i arxius", "Comunicació", "Administració"];

interface ItemNav {
  href: string;
  icon: LucideIcon;
  /** Nom complet (full inferior i lectors de pantalla) */
  label: string;
  /** Nom curt per a la barra (≈78px d'amplada) */
  curt: string;
  grup: Grup;
  /** Altres rutes que també marquen l'element com a actiu */
  prefixos?: string[];
  /** Clau de mòdul de permisos; null = sempre visible */
  module: string | null;
}

const CATALEG: ItemNav[] = [
  { href: "/intervencions",  icon: FileText,     label: "Activitat Parlamentària", curt: "Activitat",   grup: "Treball parlamentari", module: "intervencions", prefixos: ["/intervencio", "/nova", "/transcripcions", "/propostes-resolucio"] },
  { href: "/parlament",      icon: Vote,         label: "Parlament",               curt: "Parlament",   grup: "Treball parlamentari", module: "parlament" },
  { href: "/agenda",         icon: CalendarDays, label: "Agenda",                  curt: "Agenda",      grup: "Treball parlamentari", module: "agenda" },
  { href: "/institucions",   icon: Building2,    label: "Institucions",            curt: "Institucions", grup: "Treball parlamentari", module: "institucions" },
  { href: "/municipi",       icon: Landmark,     label: "Municipi",                curt: "Municipi",    grup: "Municipal",            module: "municipi" },
  { href: "/atles",          icon: MapIcon,      label: "Atles territorial",       curt: "Atles",       grup: "Organització i eleccions", module: "atles" },
  { href: "/dia-d",          icon: ClipboardCheck, label: "Dia D",                 curt: "Dia D",       grup: "Organització i eleccions", module: "diad" },
  { href: "/cerca-universal", icon: Search,      label: "Cerca universal",         curt: "Cerca",       grup: "Coneixement i arxius", module: null, prefixos: ["/cerca", "/cerca-ia"] },
  { href: "/coneixement",    icon: Library,      label: "Base Coneixement",        curt: "Coneixement", grup: "Coneixement i arxius", module: "coneixement" },
  { href: "/arxius",         icon: HardDrive,    label: "Arxius",                  curt: "Arxius",      grup: "Coneixement i arxius", module: "drive" },
  { href: "/organigrama",    icon: Network,      label: "Organigrama",             curt: "Organigrama", grup: "Coneixement i arxius", module: "organigrama" },
  { href: "/investigacio",   icon: Waypoints,    label: "Investigació",            curt: "Investigació", grup: "Coneixement i arxius", module: "investigacio" },
  { href: "/xarxes-socials", icon: Share2,       label: "Xarxes Socials",          curt: "Xarxes",      grup: "Comunicació",          module: "xarxes-socials" },
  { href: "/altaveu",        icon: Clapperboard, label: "Altaveu",                 curt: "Altaveu",     grup: "Comunicació",          module: "altaveu" },
  { href: "/xarxes-socials/premsa", icon: Newspaper, label: "Premsa",              curt: "Premsa",      grup: "Comunicació",          module: "premsa", prefixos: ["/premsa"] },
  { href: "/jovent",         icon: Users,        label: "Jovent",                  curt: "Jovent",      grup: "Comunicació",          module: null },
  { href: "/master",         icon: Gauge,        label: "Consola Master",          curt: "Master",      grup: "Administració",        module: null },
  { href: "/admin",          icon: ShieldCheck,  label: "Administració",           curt: "Admin",       grup: "Administració",        module: null },
  { href: "/logs",           icon: ScrollText,   label: "Auditoria",               curt: "Auditoria",   grup: "Administració",        module: null },
  { href: "/compte",         icon: CircleUser,   label: "El meu compte",           curt: "Compte",      grup: "Administració",        module: null },
];

const INICI = { href: "/", icon: Home, label: "Inici", curt: "Inici" };

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface Props {
  visibleModules?: string[];
  mostraJovent: boolean;
  mostraAdmin: boolean;
  /** Només usuaris MASTER (no impersonant) */
  mostraMaster?: boolean;
  mostraAuditoria: boolean;
}

/** Normalitza per cercar sense accents ni majúscules. */
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function BottomNavReduida({ visibleModules, mostraJovent, mostraAdmin, mostraMaster = false, mostraAuditoria }: Props) {
  const pathname = usePathname();
  const sheetId = useId();
  const titolId = useId();

  const disponibles = useMemo(
    () =>
      CATALEG.filter((it) => {
        if (it.href === "/jovent") return mostraJovent;
        if (it.href === "/master") return mostraMaster;
        if (it.href === "/admin") return mostraAdmin;
        if (it.href === "/logs") return mostraAuditoria;
        return it.module === null || !visibleModules || visibleModules.includes(it.module);
      }),
    [visibleModules, mostraJovent, mostraAdmin, mostraMaster, mostraAuditoria]
  );

  // Fixats: null = per defecte. Es llegeixen després del muntatge (sense desajust d'hidratació).
  const [fixatsDesats, setFixatsDesats] = useState<string[] | null>(null);
  useEffect(() => setFixatsDesats(llegirFixats()), []);

  const fixats = useMemo(() => {
    const base = fixatsDesats ?? FIXATS_PER_DEFECTE;
    return base
      .map((h) => disponibles.find((d) => d.href === h))
      .filter((d): d is ItemNav => !!d)
      .slice(0, MAX_FIXATS);
  }, [fixatsDesats, disponibles]);

  const [obert, setObert] = useState(false);
  const [cerca, setCerca] = useState("");
  const [avis, setAvis] = useState("");
  const botoMesRef = useRef<HTMLButtonElement>(null);

  const actiu = hrefActiu(pathname, [INICI, ...disponibles]);
  const actiuEsFixat = actiu === "/" || fixats.some((f) => f.href === actiu);
  const actiuAlFull = !!actiu && !actiuEsFixat;
  const itemActiuAlFull = actiuAlFull ? disponibles.find((d) => d.href === actiu) : undefined;

  const tanca = useCallback(() => setObert(false), []);

  // Tanca en canviar de ruta
  useEffect(() => {
    setObert(false);
  }, [pathname]);

  function alternaFixat(item: ItemNav) {
    const actuals = fixats.map((f) => f.href);
    let nous: string[];
    let missatge: string;
    if (actuals.includes(item.href)) {
      nous = actuals.filter((h) => h !== item.href);
      missatge = `${item.label} s'ha tret de la barra.`;
    } else if (actuals.length >= MAX_FIXATS) {
      const tret = fixats[0];
      nous = [...actuals.slice(1), item.href];
      missatge = `${item.label} s'ha fixat a la barra; s'ha tret ${tret.label}.`;
    } else {
      nous = [...actuals, item.href];
      missatge = `${item.label} s'ha fixat a la barra.`;
    }
    setFixatsDesats(nous);
    desarFixats(nous);
    setAvis(missatge);
  }

  function restableix() {
    setFixatsDesats(null);
    esborrarFixats();
    setAvis("S'han restablert els mòduls per defecte de la barra.");
  }

  const esPerDefecte = fixatsDesats === null;

  const itemClass = (active: boolean) =>
    `relative flex flex-col items-center justify-center gap-[3px] min-w-0 h-full px-4 transition-colors duration-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-inset rounded-small ${
      active ? "text-white" : "text-white/70 active:text-white"
    }`;

  const indicador = (active: boolean) =>
    active ? (
      <span aria-hidden className="absolute top-0 left-1/2 -translate-x-1/2 h-[3px] w-[24px] rounded-b-full bg-white" />
    ) : null;

  const slots = [INICI, ...fixats];

  return (
    <>
      <nav
        aria-label="Navegació principal"
        className="fixed bottom-0 left-0 right-0 z-50 bg-brand border-t border-brand-hover pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div
          className="grid h-[56px] max-w-lg mx-auto px-4"
          style={{ gridTemplateColumns: `repeat(${slots.length + 1}, minmax(0, 1fr))` }}
        >
          {slots.map(({ href, icon: Icon, curt, label }) => {
            const active = actiu === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                aria-label={curt !== label ? label : undefined}
                className={itemClass(active)}
              >
                {indicador(active)}
                <Icon size={20} strokeWidth={active ? 2 : 1.6} aria-hidden />
                <span className="text-[10px] font-medium leading-none truncate max-w-full">{curt}</span>
              </Link>
            );
          })}
          <button
            ref={botoMesRef}
            type="button"
            onClick={() => setObert(true)}
            aria-haspopup="dialog"
            aria-expanded={obert}
            aria-controls={obert ? sheetId : undefined}
            aria-label={itemActiuAlFull ? `Més mòduls (secció actual: ${itemActiuAlFull.label})` : "Més mòduls"}
            className={itemClass(actiuAlFull || obert)}
          >
            {indicador(actiuAlFull)}
            <LayoutGrid size={20} strokeWidth={actiuAlFull || obert ? 2 : 1.6} aria-hidden />
            <span className="text-[10px] font-medium leading-none truncate max-w-full">Més</span>
          </button>
        </div>
      </nav>

      <p aria-live="polite" className="sr-only">{avis}</p>

      {obert && (
        <FullModuls
          id={sheetId}
          titolId={titolId}
          onClose={tanca}
          retornFocus={botoMesRef}
          disponibles={disponibles}
          fixats={fixats.map((f) => f.href)}
          actiu={actiu}
          cerca={cerca}
          setCerca={setCerca}
          onAlternaFixat={alternaFixat}
          onRestableix={esPerDefecte ? undefined : restableix}
        />
      )}
    </>
  );
}

function FullModuls({
  id, titolId, onClose, retornFocus, disponibles, fixats, actiu, cerca, setCerca, onAlternaFixat, onRestableix,
}: {
  id: string;
  titolId: string;
  onClose: () => void;
  retornFocus: React.RefObject<HTMLButtonElement>;
  disponibles: ItemNav[];
  fixats: string[];
  actiu: string | null;
  cerca: string;
  setCerca: (v: string) => void;
  onAlternaFixat: (item: ItemNav) => void;
  onRestableix?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [dy, setDy] = useState(0);
  const arrossega = useRef<{ y: number; t: number } | null>(null);

  // Escape, focus atrapat, bloqueig de scroll i retorn del focus
  useEffect(() => {
    const boto = retornFocus.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => {
      ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      const el = ref.current;
      if (e.key !== "Tab" || !el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    // Si la finestra passa a escriptori amb el full obert, es tanca
    const mq = window.matchMedia("(min-width: 1024px)");
    const onMq = () => mq.matches && onClose();
    mq.addEventListener("change", onMq);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      mq.removeEventListener("change", onMq);
      document.body.style.overflow = overflow;
      boto?.focus();
    };
  }, [onClose, retornFocus]);

  // Arrossegar cap avall per tancar (només des de la nansa / capçalera)
  function onPointerDown(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest("button, input, a")) return;
    arrossega.current = { y: e.clientY, t: performance.now() };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!arrossega.current) return;
    setDy(Math.max(0, e.clientY - arrossega.current.y));
  }
  function onPointerUp(e: React.PointerEvent) {
    const inici = arrossega.current;
    arrossega.current = null;
    if (!inici) return;
    const dist = Math.max(0, e.clientY - inici.y);
    const vel = dist / Math.max(1, performance.now() - inici.t);
    if (dist > 96 || (dist > 24 && vel > 0.6)) onClose();
    else setDy(0);
  }

  const q = norm(cerca.trim());
  const filtrats = q ? disponibles.filter((d) => norm(d.label).includes(q) || norm(d.grup).includes(q)) : disponibles;

  return (
    <div className="lg:hidden">
      <style>{`@keyframes clio-sheet-in{from{transform:translateY(32px);opacity:.4}to{transform:none;opacity:1}}@keyframes clio-fade-in{from{opacity:0}to{opacity:1}}`}</style>
      <div
        aria-hidden
        onClick={onClose}
        className="fixed inset-0 z-[60] bg-slate-900/40 animate-[clio-fade-in_150ms_ease-out] motion-reduce:animate-none"
      />
      <div
        ref={ref}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titolId}
        style={dy ? { transform: `translateY(${dy}px)` } : undefined}
        className={`fixed bottom-0 inset-x-0 z-[61] mx-auto max-w-lg min-h-[60dvh] max-h-[85dvh] flex flex-col bg-surface rounded-t-card shadow-card-md outline-none pb-[env(safe-area-inset-bottom)] animate-[clio-sheet-in_200ms_cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:animate-none ${
          dy ? "" : "transition-transform duration-150 motion-reduce:transition-none"
        }`}
      >
        {/* Nansa + capçalera (zona arrossegable) */}
        <div
          className="shrink-0 touch-none select-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="flex justify-center pt-8 pb-4">
            <span aria-hidden className="h-[4px] w-[36px] rounded-pill bg-border" />
          </div>
          <div className="flex items-center justify-between gap-12 px-16 pb-10">
            <h2 id={titolId} className="text-[15px] font-semibold text-text-primary">Tots els mòduls</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tanca"
              className="flex items-center justify-center w-[32px] h-[32px] rounded-small text-text-secondary hover:bg-background hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
          <div className="px-16 pb-12 border-b border-border">
            <label className="relative block">
              <span className="sr-only">Cerca un mòdul</span>
              <Search size={14} aria-hidden className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" />
              <input
                data-autofocus
                type="search"
                value={cerca}
                onChange={(e) => setCerca(e.target.value)}
                placeholder="Cerca un mòdul…"
                autoComplete="off"
                className="w-full h-[36px] pl-32 pr-10 rounded-small border border-border bg-background text-[13px] text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand/40"
              />
            </label>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-16 pt-12 pb-16">
          <p className="text-[11px] text-text-secondary leading-snug mb-12">
            Fixa fins a {MAX_FIXATS} mòduls a la barra inferior amb el botó <Pin size={11} aria-hidden className="inline -mt-[2px]" />.
            {onRestableix && (
              <>
                {" "}
                <button
                  type="button"
                  onClick={onRestableix}
                  className="font-medium text-brand underline underline-offset-2 hover:text-brand-hover"
                >
                  Restableix
                </button>
              </>
            )}
          </p>

          {filtrats.length === 0 ? (
            <div className="py-24 text-center">
              <p className="text-[13px] text-text-secondary">Cap mòdul coincideix amb «{cerca.trim()}».</p>
              <button
                type="button"
                onClick={() => setCerca("")}
                className="mt-8 h-[32px] px-12 rounded-small text-[12px] font-medium text-brand hover:bg-brand-light"
              >
                Esborra la cerca
              </button>
            </div>
          ) : (
            <div className="space-y-16">
              {GRUPS.map((grup) => {
                const items = filtrats.filter((d) => d.grup === grup);
                if (items.length === 0) return null;
                return (
                  <section key={grup} aria-label={grup}>
                    <h3 className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-6">{grup}</h3>
                    <ul className="grid grid-cols-2 gap-6">
                      {items.map((item) => {
                        const active = actiu === item.href;
                        const fixat = fixats.includes(item.href);
                        const Icon = item.icon;
                        return (
                          <li
                            key={item.href}
                            className={`flex items-stretch rounded-small border transition-colors motion-reduce:transition-none ${
                              active ? "bg-brand-light border-brand/20" : "bg-surface border-border"
                            }`}
                          >
                            <Link
                              href={item.href}
                              onClick={onClose}
                              aria-current={active ? "page" : undefined}
                              className={`flex-1 min-w-0 flex items-center gap-8 pl-10 pr-4 py-8 min-h-[44px] rounded-l-small text-[13px] leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                                active ? "text-brand font-semibold" : "text-text-primary font-medium"
                              }`}
                            >
                              <Icon size={16} aria-hidden className={active ? "text-brand shrink-0" : "text-text-tertiary shrink-0"} />
                              <span className="line-clamp-2">{item.label}</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => onAlternaFixat(item)}
                              aria-pressed={fixat}
                              aria-label={fixat ? `Treu ${item.label} de la barra` : `Fixa ${item.label} a la barra`}
                              className={`shrink-0 flex items-center justify-center w-[32px] rounded-r-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                                fixat ? "text-brand" : "text-text-tertiary hover:text-text-secondary"
                              }`}
                            >
                              <Pin size={14} aria-hidden className={fixat ? "fill-current" : ""} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
