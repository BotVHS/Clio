"use client";

/**
 * Línia de temps d'activitat del punt (paginada), amb frases en català.
 */

import {
  Activity, ArrowRightLeft, CheckSquare, Combine, Download, FilePlus2, FileText, ListChecks, MessageSquare, Pencil, PlusCircle, Sparkles, Trash2, Plug, type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useActivitat } from "@/lib/hooks-programa";
import { PUNT_ESTAT_LABEL, type PuntEstatT } from "@/lib/programa/constants";
import { TIPUS_CATALEG, type TipusElementT } from "@/lib/programa/tipus";
import { OPERACIONS_PUNT, OPERACIONS_PROGRAMA } from "@/lib/programa/ia-contracte";
import type { ActivitatDTO } from "@/lib/programa/types";
import { CHIP, EmptyState, fa } from "../ui";
import { ErrorBox, ListSkeleton } from "./shared";

const ICONA: Record<string, LucideIcon> = {
  PUNT_CREAT: FilePlus2,
  PUNT_ACTUALITZAT: Pencil,
  ESTAT_CANVIAT: ArrowRightLeft,
  ELEMENT_AFEGIT: PlusCircle,
  ELEMENT_ACTUALITZAT: Pencil,
  ELEMENT_ELIMINAT: Trash2,
  TEXT_DEFINITIU_DESAT: FileText,
  IA_EXECUTADA: Sparkles,
  COMENTARI_AFEGIT: MessageSquare,
  CONVERTIT_A_MESURA: ListChecks,
  IDEES_FUSIONADES: Combine,
  DOCUMENT_EXPORTAT: Download,
};

const CAMP_LABEL: Record<string, string> = {
  titol: "el títol", codi: "el codi", resum: "el resum", diagnosi: "la diagnosi", problema: "el problema", missatgeClau: "el missatge clau",
  prioritat: "la prioritat", eixId: "l'eix", responsableId: "el responsable", dataLimit: "la data límit", ambits: "els àmbits",
  transversals: "els transversals", ods: "els ODS", estat: "l'estat", contingut: "el contingut", dades: "les dades", assignatId: "l'assignació",
  data: "la data", puntId: "el punt", puntIds: "els punts relacionats", confidencial: "la confidencialitat", ordre: "l'ordre",
};

const DOC_LABEL: Record<string, string> = {
  informe_treball: "l'informe de treball", document_definitiu: "el document definitiu", fitxa_debat: "la fitxa de debat",
  programa_complet: "el programa complet", argumentari: "l'argumentari",
};

function llistaCamps(camps: unknown): string {
  if (!Array.isArray(camps) || !camps.length) return "";
  const l = (camps as string[]).map((c) => CAMP_LABEL[c] ?? c);
  return l.length === 1 ? l[0] : `${l.slice(0, -1).join(", ")} i ${l[l.length - 1]}`;
}

const tipusLabel = (t: unknown) => (typeof t === "string" && t in TIPUS_CATALEG ? TIPUS_CATALEG[t as TipusElementT].label.toLowerCase() : "element");
const estatLabel = (e: unknown) => (typeof e === "string" && e in PUNT_ESTAT_LABEL ? PUNT_ESTAT_LABEL[e as PuntEstatT] : String(e ?? "—"));

export function fraseActivitat(a: ActivitatDTO): { frase: React.ReactNode; detall?: string | null } {
  const d = a.detalls ?? {};
  const titol = typeof d.titol === "string" ? d.titol : null;
  const t = titol ? <> «<span className="text-text-primary">{titol}</span>»</> : null;
  switch (a.accio) {
    case "PUNT_CREAT": return { frase: <>ha creat el punt{t}</> };
    case "PUNT_ACTUALITZAT": return { frase: <>ha actualitzat {llistaCamps(d.camps) || "el punt"}</> };
    case "ESTAT_CANVIAT": return { frase: <>ha canviat l&apos;estat de <strong>{estatLabel(d.de)}</strong> a <strong>{estatLabel(d.a)}</strong></>, detall: typeof d.comentari === "string" ? d.comentari : null };
    case "ELEMENT_AFEGIT": return { frase: <>ha afegit {tipusLabel(d.tipus)}{t}</> };
    case "ELEMENT_ACTUALITZAT": {
      if (d.a && d.de) return { frase: <>ha canviat {tipusLabel(d.tipus)}{t} a <strong>{typeof d.tipus === "string" && d.tipus in TIPUS_CATALEG ? TIPUS_CATALEG[d.tipus as TipusElementT].estats[d.a as "PENDENT"] ?? String(d.a) : String(d.a)}</strong></> };
      return { frase: <>ha editat {tipusLabel(d.tipus)}{t}{Array.isArray(d.camps) && d.camps.length ? <> ({llistaCamps(d.camps)})</> : null}</> };
    }
    case "ELEMENT_ELIMINAT": return { frase: <>ha eliminat {tipusLabel(d.tipus)}{t}</> };
    case "TEXT_DEFINITIU_DESAT": return { frase: <>ha desat el text definitiu <strong>v{String(d.versio ?? "?")}</strong>{typeof d.paraules === "number" ? <> ({d.paraules} paraules)</> : null}</>, detall: typeof d.motiu === "string" ? d.motiu : null };
    case "IA_EXECUTADA": {
      const op = typeof d.operacio === "string" ? d.operacio : "";
      const label = (OPERACIONS_PUNT as Record<string, { label: string }>)[op]?.label ?? (OPERACIONS_PROGRAMA as Record<string, { label: string }>)[op]?.label ?? op;
      return { frase: <>ha fet servir l&apos;assistent IA: <strong>{label.toLowerCase()}</strong></> };
    }
    case "COMENTARI_AFEGIT": return { frase: <>ha comentat</>, detall: typeof d.extracte === "string" ? d.extracte : null };
    case "CONVERTIT_A_MESURA": return { frase: <>ha convertit {tipusLabel(d.tipus)}{t} en mesura</> };
    case "IDEES_FUSIONADES": return { frase: <>ha fusionat {String(d.n ?? "")} idees a{t}</> };
    case "DOCUMENT_EXPORTAT": return { frase: <>ha exportat {DOC_LABEL[String(d.document)] ?? "un document"} ({String(d.format ?? "").toUpperCase()})</> };
    default: return { frase: <>{a.accio.toLowerCase().replace(/_/g, " ")}</> };
  }
}

export function ActivitatTimeline({ programaId, puntId }: { programaId: string; puntId: string }) {
  const q = useActivitat(programaId, puntId);
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  if (q.isLoading) return <ListSkeleton rows={4} />;
  if (q.isError) return <ErrorBox onRetry={() => q.refetch()} />;
  if (!items.length) return <EmptyState icon={Activity} title="Sense activitat">Aquí veureu tot el que passa al punt: canvis, aportacions i ús de l&apos;assistent.</EmptyState>;
  return (
    <div>
      <ol className="relative space-y-12 before:absolute before:left-[13px] before:top-[6px] before:bottom-[6px] before:w-[2px] before:bg-border">
        {items.map((a) => {
          const I = ICONA[a.accio] ?? (a.accio.startsWith("ELEMENT") ? CheckSquare : Activity);
          const { frase, detall } = fraseActivitat(a);
          return (
            <li key={a.id} className="relative flex gap-10 pl-0">
              <span className={`relative z-[1] w-[28px] h-[28px] rounded-full border flex items-center justify-center flex-shrink-0 ${a.via === "IA" ? "bg-violet-50 border-violet-200 text-violet-600" : a.via === "MCP" ? "bg-cyan-50 border-cyan-200 text-cyan-700" : "bg-surface border-border text-text-secondary"}`}>
                <I size={12} aria-hidden />
              </span>
              <div className="min-w-0 flex-1 pt-[4px]">
                <p className="text-[12px] text-text-secondary leading-snug">
                  <strong className="text-text-primary font-semibold">{a.usuariNom ?? "Sistema"}</strong> {frase}
                  {a.via === "IA" && <span className={`${CHIP} ml-6 text-violet-700 bg-violet-50 border-violet-200`}><Sparkles size={9} aria-hidden />IA</span>}
                  {a.via === "MCP" && <span className={`${CHIP} ml-6 text-cyan-700 bg-cyan-50 border-cyan-200`} title="Via client MCP"><Plug size={9} aria-hidden />{a.clientNom ?? "MCP"}</span>}
                </p>
                {detall && <p className="text-[12px] text-text-primary mt-4 bg-background border border-border rounded-small px-8 py-5 italic line-clamp-3">{detall}</p>}
                <p className="text-[10px] text-text-tertiary mt-2" title={new Date(a.createdAt).toLocaleString("ca-ES")}>{fa(a.createdAt)}</p>
              </div>
            </li>
          );
        })}
      </ol>
      {q.hasNextPage && (
        <div className="flex justify-center mt-14">
          <Button size="sm" variant="secondary" onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>Carregar més</Button>
        </div>
      )}
    </div>
  );
}
