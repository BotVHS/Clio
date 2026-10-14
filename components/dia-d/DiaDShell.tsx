"use client";

/**
 * Carcassa d'una elecció del Dia D: capçalera (nom, data, estat, compte enrere o «En directe»)
 * i pestanyes agrupades per mode (Preparació | Dia D), filtrades pels permisos de l'usuari.
 */

import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  ClipboardCheck,
  FileCheck2,
  KeyRound,
  LayoutDashboard,
  Network,
  Settings,
  Siren,
  Upload,
  Users,
  UserCheck,
  School,
  SearchX,
  type LucideIcon,
} from "lucide-react";
import { DIAD_RUTES, type WarRoomResposta } from "@/lib/diad-contracte";
import { DiaDProvider, claus, useDiaD, useEleccio, type Nivell, type TerritoriDiaD } from "./DiaDContext";
import { E, TO_ELECCIO } from "./etiquetes";
import { diesFins, fmtDataLlarga, textDiesFins } from "./format";
import { EstatBuit, Segmentat, StatusPill } from "./ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { DiaDApiError, diadFetch, missatgeError } from "./api";

type Mode = "preparacio" | "diad";

interface Pestanya {
  seg: string;
  label: string;
  icona: LucideIcon;
  mode: Mode;
  perm: [string, "VIEW" | "EDIT"][];
}

const PESTANYES: Pestanya[] = [
  { seg: "", label: "Resum", icona: LayoutDashboard, mode: "preparacio", perm: [["diad", "VIEW"]] },
  { seg: "meses", label: "Col·legis i meses", icona: School, mode: "preparacio", perm: [["diad", "VIEW"]] },
  { seg: "importacio", label: "Importacions", icona: Upload, mode: "preparacio", perm: [["diad.import", "EDIT"]] },
  { seg: "persones", label: "Persones", icona: Users, mode: "preparacio", perm: [["diad.persones", "VIEW"]] },
  { seg: "assignacions", label: "Assignacions", icona: UserCheck, mode: "preparacio", perm: [["diad.persones", "VIEW"]] },
  { seg: "coordinacio", label: "Coordinació", icona: Network, mode: "preparacio", perm: [["diad.coordinacio", "VIEW"]] },
  { seg: "accessos", label: "Accessos", icona: KeyRound, mode: "preparacio", perm: [["diad.accessos", "EDIT"]] },
  { seg: "configuracio", label: "Configuració", icona: Settings, mode: "preparacio", perm: [["diad", "VIEW"]] },
  { seg: "war-room", label: "War room", icona: Activity, mode: "diad", perm: [["diad.warroom", "VIEW"]] },
  { seg: "incidencies", label: "Incidències i sol·licituds", icona: Siren, mode: "diad", perm: [["diad.incidencies", "VIEW"], ["diad.warroom", "VIEW"]] },
  { seg: "actes", label: "Actes", icona: FileCheck2, mode: "diad", perm: [["diad.actes", "VIEW"]] },
  { seg: "resultats", label: "Resultats", icona: BarChart3, mode: "diad", perm: [["diad.actes", "VIEW"]] },
];

export function DiaDShell({ eleccioId, permisos, territori, children }: { eleccioId: string; permisos: Record<string, Nivell>; territori: TerritoriDiaD; children: React.ReactNode }) {
  const value = useMemo(() => ({ eleccioId, permisos, territori }), [eleccioId, permisos, territori]);
  return (
    <DiaDProvider value={value}>
      <Contingut>{children}</Contingut>
    </DiaDProvider>
  );
}

/** Si l'elecció no existeix (404), no té sentit mostrar pestanyes ni fer peticions de cada pantalla. */
function Contingut({ children }: { children: React.ReactNode }) {
  const q = useEleccio();
  const noExisteix = q.error instanceof DiaDApiError && q.error.status === 404;
  if (noExisteix) {
    return (
      <div className="bg-surface border border-border rounded-card shadow-card">
        <EstatBuit
          icona={SearchX}
          titol="Aquesta elecció no existeix"
          text="Potser s'ha eliminat o l'enllaç és incorrecte."
          accio={
            <Link href="/dia-d" className="inline-flex items-center gap-6 h-[36px] px-14 rounded-small bg-brand text-white text-[13px] font-medium hover:bg-brand-hover">
              <ArrowLeft size={14} aria-hidden="true" /> Totes les eleccions
            </Link>
          }
        />
      </div>
    );
  }
  return (
    <div className="space-y-16">
      <Capcalera />
      <Pestanyes />
      <div>{children}</div>
    </div>
  );
}

function Capcalera() {
  const q = useEleccio();
  const e = q.data;
  const dies = e ? diesFins(e.data) : null;
  const directe = e?.estat === "ACTIVA" || e?.estat === "ESCRUTINI";
  return (
    <div className="flex flex-col gap-10 sm:flex-row sm:items-center print:hidden">
      <div className="flex items-center gap-12 min-w-0 flex-1">
        <Link
          href="/dia-d"
          aria-label="Totes les eleccions"
          title="Totes les eleccions"
          className="inline-flex items-center justify-center w-[36px] h-[36px] rounded-small border border-border bg-surface text-text-secondary hover:text-text-primary hover:border-text-tertiary shadow-card shrink-0"
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </Link>
        <div className="w-[40px] h-[40px] rounded-card bg-brand shadow-card flex items-center justify-center shrink-0" aria-hidden="true">
          <ClipboardCheck size={18} className="text-white" />
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-[1.5px] uppercase text-text-secondary">Dia D · {e ? E.tipusEleccio[e.tipus] : "Elecció"}</p>
          {q.isLoading ? (
            <Skeleton className="h-[22px] w-[220px] mt-2" />
          ) : q.isError ? (
            <h1 className="text-[18px] font-bold text-text-primary leading-tight">Elecció no disponible</h1>
          ) : (
            <h1 title={e?.nom} className="text-[18px] sm:text-[20px] font-bold tracking-tight text-text-primary leading-tight line-clamp-2 break-words sm:line-clamp-1">{e?.nom}</h1>
          )}
          {e && <p className="text-[12px] text-text-secondary first-letter:uppercase">{fmtDataLlarga(e.data)}{e.ambitDescripcio ? ` · ${e.ambitDescripcio}` : ""}</p>}
          {q.isError && <p className="text-[12px] text-red-700">{missatgeError(q.error)}</p>}
        </div>
      </div>
      {e && (
        <div className="flex flex-wrap items-center gap-8 sm:justify-end">
          {directe ? (
            <span className="inline-flex items-center gap-6 rounded-pill border border-emerald-200 bg-emerald-50 px-10 py-[3px] text-[12px] font-bold text-emerald-800 uppercase tracking-[1px]">
              <span className="w-[8px] h-[8px] rounded-pill bg-emerald-500 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
              {e.estat === "ESCRUTINI" ? "Escrutini" : "En directe"}
            </span>
          ) : (
            <StatusPill to={TO_ELECCIO[e.estat]}>{E.estatEleccio[e.estat]}</StatusPill>
          )}
          {dies !== null && e.estat === "PREPARACIO" && <StatusPill to={dies <= 3 && dies >= 0 ? "avis" : "neutre"} senseIcona>{textDiesFins(dies)}</StatusPill>}
        </div>
      )}
    </div>
  );
}

function Pestanyes() {
  const { eleccioId, can } = useDiaD();
  const pathname = usePathname();
  const router = useRouter();
  const base = `/dia-d/${eleccioId}`;
  const rest = pathname.startsWith(base) ? pathname.slice(base.length).replace(/^\//, "") : "";
  const segActual = rest.split("/")[0] ?? "";
  const visibles = PESTANYES.filter((p) => p.perm.some(([k, n]) => can(k, n)));
  const actual = visibles.find((p) => p.seg === segActual) ?? PESTANYES.find((p) => p.seg === segActual);
  const mode: Mode = actual?.mode ?? "preparacio";
  const deMode = visibles.filter((p) => p.mode === mode);
  const potDiaD = visibles.some((p) => p.mode === "diad");
  const potPrep = visibles.some((p) => p.mode === "preparacio");

  // Comptador de safata (si el war room ja és a la memòria cau, sense fer cap petició nova)
  const wr = useQuery<WarRoomResposta>({ queryKey: claus(eleccioId).warroom, queryFn: () => diadFetch<WarRoomResposta>(DIAD_RUTES.warroom(eleccioId)), enabled: false });
  const vencudes = wr.data?.kpis.vencudes ?? 0;

  const activeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [segActual]);

  const canviaMode = (m: Mode) => {
    if (m === mode) return;
    const primera = visibles.find((p) => p.mode === m);
    if (primera) router.push(primera.seg ? `${base}/${primera.seg}` : base);
  };

  return (
    <div className="space-y-10 print:hidden">
      {potDiaD && potPrep && (
        <Segmentat<Mode>
          etiqueta="Mode"
          valor={mode}
          onChange={canviaMode}
          opcions={[
            { valor: "preparacio", text: "Preparació" },
            { valor: "diad", text: "Dia D" },
          ]}
        />
      )}
      <nav aria-label={mode === "diad" ? "Seccions del Dia D" : "Seccions de preparació"} className="flex items-end border-b border-border overflow-x-auto hide-scrollbar -mx-16 px-16 sm:mx-0 sm:px-0">
        {deMode.map((p) => {
          const actiu = p.seg === segActual;
          const href = p.seg ? `${base}/${p.seg}` : base;
          const Icona = p.icona;
          return (
            <Link
              key={p.seg}
              href={href}
              ref={actiu ? activeRef : undefined}
              aria-current={actiu ? "page" : undefined}
              className={`flex items-center gap-6 px-12 py-10 min-h-[40px] text-[13px] whitespace-nowrap transition-colors border-b-2 -mb-px ${
                actiu ? "border-brand text-text-primary font-semibold" : "border-transparent font-medium text-text-secondary hover:text-text-primary hover:border-border"
              }`}
            >
              <Icona size={14} className={actiu ? "text-brand" : "text-text-tertiary"} aria-hidden="true" />
              {p.label}
              {p.seg === "incidencies" && vencudes > 0 && (
                <span className="ml-2 rounded-pill bg-red-600 text-white px-6 text-[11px] font-bold tabular-nums" aria-label={`${vencudes} vençudes`}>
                  {vencudes}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
