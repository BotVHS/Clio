"use client";

/**
 * Capçalera de la fitxa d'un decret: barra fixada en fer scroll (tornar a la
 * llista, número, senyals i accions) i bloc de títol amb les metadades.
 * Accions: reanalitzar amb IA, compartir, copiar l'enllaç, imprimir i eliminar
 * (amb confirmació). Navegació al decret anterior i següent (per data).
 */

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, Calendar, ChevronLeft, ChevronRight, Landmark, Link2, Printer, RefreshCw, Share2, Sparkles, Trash2, User } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, Modal } from "@/components/municipi/tauler/ui";
import { copiaText } from "@/components/municipi/plens/ui";
import { MenuAccions, type ItemMenu } from "@/components/ui/MenuAccions";
import { useToast } from "@/components/ui/Toast";
import { useDeleteMunicipiDecret } from "@/lib/hooks";
import type { DecretVei } from "@/lib/types";
import { categoriaInfo, TIPUS_ACTE_LABEL, type AnalisiDecretIA } from "@/lib/municipi-decrets-ia";
import { CategoriaBadge } from "../ui";
import { RellevanciaMeter, SECCIONS } from "./comu";

interface Props {
  id: string;
  titol: string;
  numero: string | null;
  data: string | Date;
  ajuntament: string | null;
  signant: string | null;
  a: AnalisiDecretIA | null;
  /** Reanàlisi IA (null si no es pot fer ara) */
  reanalitza: (() => void) | null;
  reanalitzant: boolean;
  /** Decrets anterior i següent de l'espai (per data) */
  veins?: { anterior: DecretVei | null; seguent: DecretVei | null };
}

function etiquetaVei(d: DecretVei): string {
  const dia = new Date(d.data).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
  return `${d.numero ? `Decret ${d.numero}` : "Decret"} · ${dia} · ${d.titol}`;
}

/** Botó del decret anterior o següent (desactivat si no n'hi ha). */
function BotoVei({ d, dir }: { d: DecretVei | null; dir: "anterior" | "seguent" }) {
  const { basePath } = useMunicipi();
  const Icon = dir === "anterior" ? ChevronLeft : ChevronRight;
  const text = dir === "anterior" ? "Decret anterior" : "Decret següent";
  const cls = "inline-flex items-center justify-center w-[32px] h-[32px] rounded-small border border-border bg-surface";
  if (!d) {
    return (
      <span className={`${cls} text-text-tertiary opacity-50 cursor-not-allowed`} aria-disabled="true" title={`No hi ha ${dir === "anterior" ? "cap decret anterior" : "cap decret següent"}`}>
        <Icon size={15} aria-hidden />
        <span className="sr-only">{text} (no n&apos;hi ha)</span>
      </span>
    );
  }
  return (
    <Link
      href={`${basePath}/decrets/${encodeURIComponent(d.id)}`}
      className={`${cls} text-text-secondary hover:text-text-primary hover:bg-background transition-colors`}
      title={`${text}: ${etiquetaVei(d)}`}
      aria-label={`${text}: ${etiquetaVei(d)}`}
      rel={dir === "anterior" ? "prev" : "next"}
    >
      <Icon size={15} aria-hidden />
    </Link>
  );
}

export function CapcaleraDecret({ id, titol, numero, data, ajuntament, signant, a, reanalitza, reanalitzant, veins }: Props) {
  const { slug, basePath, can, clioUser } = useMunicipi();
  const router = useRouter();
  const { success, error } = useToast();
  const esborra = useDeleteMunicipiDecret(slug);
  const [confirmaEsborrar, setConfirmaEsborrar] = useState(false);
  const nAlertes = a?.alertes.length ?? 0;
  const altes = a?.alertes.filter((x) => x.gravetat >= 3).length ?? 0;
  const contradiccions = a?.relacionsPle.filter((r) => r.relacio === "CONTRADIU").length ?? 0;
  const etiqueta = numero ? `Decret ${numero}` : "Decret";
  const dataLlarga = new Date(data).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" });

  async function comparteix() {
    const url = window.location.href;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: `${etiqueta} · ${titol}`, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    if (await copiaText(url)) success("Enllaç copiat");
    else error("No s'ha pogut copiar l'enllaç");
  }

  async function elimina() {
    try {
      await esborra.mutateAsync(id);
      success("Decret eliminat");
      router.push(`${basePath}/decrets`);
    } catch (e) {
      error(e instanceof Error ? e.message : "No s'ha pogut eliminar el decret");
    }
  }

  const items: ItemMenu[] = [
    { id: "comparteix", label: "Comparteix", icon: <Share2 size={14} />, onSelect: () => void comparteix() },
    {
      id: "enllac",
      label: "Copia l'enllaç",
      icon: <Link2 size={14} />,
      onSelect: async () => {
        if (await copiaText(window.location.href)) success("Enllaç copiat");
      },
    },
    { id: "imprimeix", label: "Imprimeix o desa en PDF", icon: <Printer size={14} />, onSelect: () => window.print() },
  ];
  if (reanalitza) items.unshift({ id: "reanalitza", label: a ? "Reanalitza amb IA" : "Analitza amb IA", icon: <RefreshCw size={14} />, onSelect: reanalitza });
  if (can("decrets.eliminar", "EDIT"))
    items.push({ id: "elimina", label: "Elimina el decret", icon: <Trash2 size={14} />, tone: "danger", separat: true, onSelect: () => setConfirmaEsborrar(true) });

  return (
    <>
      {/* Barra fixada sota la capçalera de l'app */}
      <div
        className={`sticky z-30 -mx-16 px-16 py-8 bg-background/95 border-b border-border print:static print:border-0 ${clioUser ? "top-[48px] lg:top-[52px] lg:-mx-32 lg:px-32" : "top-[52px] lg:-mx-40 lg:px-40"}`}
      >
        <div className="max-w-6xl flex items-center gap-8 min-h-[36px]">
          <Link
            href={`${basePath}/decrets?vista=llista`}
            aria-label="Torna a la llista de decrets"
            className="inline-flex items-center gap-6 h-[32px] pl-6 pr-10 -ml-6 rounded-small text-[13px] font-medium text-text-secondary hover:text-text-primary hover:bg-surface transition-colors shrink-0 print:hidden"
          >
            <ArrowLeft size={15} aria-hidden />
            <span className="hidden sm:inline">Decrets</span>
          </Link>
          <span className="hidden sm:inline text-text-tertiary" aria-hidden>/</span>
          <nav aria-label="Ruta" className="flex-1 min-w-0">
            <p className="truncate text-[13px]">
              <span className="font-semibold text-text-primary font-mono" aria-current="page">{numero ?? "Decret"}</span>
              <span className="text-text-tertiary"> · </span>
              <span className="text-text-secondary">{titol}</span>
            </p>
          </nav>
          {nAlertes > 0 && (
            <a
              href={`#${SECCIONS.alertes}`}
              className={`inline-flex items-center gap-4 h-[26px] px-8 rounded-pill border text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                altes ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
              aria-label={`${nAlertes} ${nAlertes === 1 ? "alerta" : "alertes"}${altes ? `, ${altes} de gravetat alta` : ""}. Ves-hi`}
            >
              <AlertTriangle size={11} aria-hidden />
              <span className="tabular-nums">{nAlertes}</span>
              <span className="hidden sm:inline">{nAlertes === 1 ? "alerta" : "alertes"}</span>
            </a>
          )}
          {a && (
            <span className="hidden md:inline-flex shrink-0">
              <RellevanciaMeter valor={a.rellevancia} compacte />
            </span>
          )}
          {reanalitza && (
            <ActionButton size="sm" variant="secondary" onClick={reanalitza} loading={reanalitzant} className="hidden sm:inline-flex h-[32px] print:hidden">
              {!reanalitzant && (a ? <RefreshCw size={12} aria-hidden /> : <Sparkles size={12} aria-hidden />)}
              {a ? "Reanalitza" : "Analitza amb IA"}
            </ActionButton>
          )}
          {veins && (veins.anterior || veins.seguent) && (
            <nav aria-label="Decrets veïns" className="inline-flex items-center gap-4 shrink-0 print:hidden">
              <BotoVei d={veins.anterior} dir="anterior" />
              <BotoVei d={veins.seguent} dir="seguent" />
            </nav>
          )}
          <span className="print:hidden">
            <MenuAccions label="Més accions del decret" titol={etiqueta} items={items} width={250} />
          </span>
        </div>
      </div>

      {/* Títol i metadades */}
      <div className="max-w-6xl space-y-10 pt-4">
        <div className="flex flex-wrap items-center gap-6">
          {a && <CategoriaBadge categoria={a.categoria} />}
          {a && <span className="text-[11px] font-medium px-8 py-[2px] rounded-pill border border-border bg-surface text-text-secondary">{TIPUS_ACTE_LABEL[a.tipusActe]}</span>}
          {contradiccions > 0 && (
            <a href={`#${SECCIONS.plens}`} className="text-[11px] font-semibold px-8 py-[2px] rounded-pill border border-red-300 bg-red-50 text-red-800 hover:bg-red-100">
              Contradiu un acord de ple
            </a>
          )}
          {a && (
            <span className="sm:ml-auto">
              <RellevanciaMeter valor={a.rellevancia} />
            </span>
          )}
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
            Decret d&apos;Alcaldia{numero && <> · <span className="font-mono normal-case tracking-normal">{numero}</span></>}
          </p>
          <h2 className="mt-4 text-[20px] sm:text-[24px] font-bold text-text-primary leading-tight tracking-[-0.3px] break-words max-w-[60ch]">{titol}</h2>
        </div>
        <p className="flex flex-wrap items-center gap-x-14 gap-y-4 text-[12px] text-text-secondary">
          <span className="inline-flex items-center gap-5">
            <Calendar size={12} className="text-text-tertiary" aria-hidden />
            <time dateTime={new Date(data).toISOString().slice(0, 10)}>{dataLlarga}</time>
          </span>
          {ajuntament && (
            <span className="inline-flex items-center gap-5 min-w-0">
              <Landmark size={12} className="text-text-tertiary shrink-0" aria-hidden />
              <span className="truncate">{ajuntament}</span>
            </span>
          )}
          {signant && (
            <span className="inline-flex items-center gap-5 min-w-0">
              <User size={12} className="text-text-tertiary shrink-0" aria-hidden />
              <span className="truncate">Signa {signant}</span>
            </span>
          )}
          {a && (
            <span className="inline-flex items-center gap-5">
              <span className="w-[8px] h-[8px] rounded-full" style={{ backgroundColor: categoriaInfo(a.categoria).color }} aria-hidden />
              {a.subcategoria ?? categoriaInfo(a.categoria).label}
            </span>
          )}
        </p>
      </div>

      <Modal open={confirmaEsborrar} onClose={() => setConfirmaEsborrar(false)} title="Vols eliminar aquest decret?" subtitle={`${etiqueta} · ${titol}`} width={440}>
        <p className="text-[13px] text-text-secondary leading-relaxed">
          S&apos;esborraran el text, l&apos;anàlisi IA i l&apos;anàlisi de l&apos;Analista. Les targetes del tauler vinculades es conservaran, però sense el vincle. Aquesta acció no es pot desfer.
        </p>
        <div className="flex flex-wrap justify-end gap-8 mt-16">
          <ActionButton variant="secondary" onClick={() => setConfirmaEsborrar(false)}>
            Cancel·la
          </ActionButton>
          <ActionButton variant="danger" onClick={() => void elimina()} loading={esborra.isPending}>
            {!esborra.isPending && <Trash2 size={13} aria-hidden />} Elimina
          </ActionButton>
        </div>
      </Modal>
    </>
  );
}
