"use client";

/**
 * Diàleg per afegir referències com a recursos d'una reunió: decrets, acords
 * de la Junta de Govern, textos de la Base de Coneixement, plens anteriors
 * (sencers, només les intervencions d'un regidor o un interval) i reunions
 * anteriors. Crida les API de llista existents i desa amb POST /recursos.
 */

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, RotateCcw } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, Field, Modal, SearchInput, controlCls } from "@/components/municipi/tauler/ui";
import { RegidorPickerButton } from "@/components/municipi/plens/regidors-ui";
import { useGrups, useGrupsIndex } from "@/components/municipi/plens/useGrups";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import type { PlensLlistaResponse } from "@/lib/municipi-plens";
import type { TextConeixement } from "@/lib/municipi-coneixement-api";
import type { ReunioDetall } from "@/lib/municipi-reunions";
import { errorText, reunioFetch, reunioKey, useRecursosMutacions, useReunions, type RecursRefInput } from "./useReunions";

export type TipusRef = RecursRefInput["tipus"];

const TITOL: Record<TipusRef, string> = {
  DECRET: "Afegeix decrets d'Alcaldia",
  JUNTA_ACORD: "Afegeix acords de la Junta de Govern",
  CONEIXEMENT: "Afegeix textos de la Base de Coneixement",
  PLE: "Afegeix plens anteriors",
  REUNIO: "Afegeix reunions anteriors",
};
const SUBTITOL: Record<TipusRef, string> = {
  DECRET: "La IA en llegirà el resum i les dades clau.",
  JUNTA_ACORD: "Cerca acords per data o per text.",
  CONEIXEMENT: "Estudis, programes, notes internes… El text sencer passarà a la IA.",
  PLE: "Què han dit abans els interlocutors: tot el ple, només un regidor o un interval.",
  REUNIO: "Les conclusions de reunions anteriors amb els mateixos interlocutors.",
};

interface Item {
  id: string;
  titol: string;
  meta: string | null;
}

const fmtData = (d: string | null | undefined) => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" }) : null);

function avuiMenys(dies: number): string {
  const d = new Date(Date.now() - dies * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** «12:30» o «1:02:03» → segons (null si no és vàlid) */
function segonsDe(t: string): number | null {
  const s = t.trim();
  if (!s) return null;
  if (!/^\d{1,2}(:\d{1,2}){0,2}$/.test(s)) return NaN;
  return s.split(":").reduce((acc, x) => acc * 60 + Number(x), 0);
}

export function SelectorReferencies({ r, tipus, open, onClose, fase = "PREPARACIO" }: { r: ReunioDetall; tipus: TipusRef | null; open: boolean; onClose: () => void; fase?: "PREPARACIO" | "RESULTAT" }) {
  const { slug, apiBase } = useMunicipi();
  const toast = useToast();
  const m = useRecursosMutacions(r.id);
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  const [desde, setDesde] = useState(avuiMenys(90));
  const [fins, setFins] = useState(avuiMenys(-1));
  const [sel, setSel] = useState<Set<string>>(new Set());
  // Abast dels plens
  const regidorParticipant = r.participants.find((p) => p.tipus === "REGIDOR" && p.regidorId)?.regidorId ?? null;
  const [abast, setAbast] = useState<"tot" | "regidor" | "interval">(regidorParticipant ? "regidor" : "tot");
  const [regidorId, setRegidorId] = useState<string | null>(regidorParticipant);
  const [inici, setInici] = useState("");
  const [fi, setFi] = useState("");
  const grupsQ = useGrups();
  const index = useGrupsIndex(tipus === "PLE" ? grupsQ.data : undefined);

  useEffect(() => {
    if (!open) return;
    setSel(new Set());
    setQ("");
    setQd("");
  }, [open, tipus]);
  useEffect(() => {
    const t = window.setTimeout(() => setQd(q.trim()), 300);
    return () => window.clearTimeout(t);
  }, [q]);

  const jaHi = useMemo(() => new Set(r.recursos.filter((x) => x.tipus === tipus && !(tipus === "PLE" && x.refRang)).map((x) => x.refId)), [r.recursos, tipus]);

  const remot = useQuery({
    queryKey: reunioKey(slug, "selector", tipus, tipus === "JUNTA_ACORD" ? `${desde}|${fins}` : tipus === "DECRET" || tipus === "CONEIXEMENT" ? qd : ""),
    enabled: open && !!tipus && tipus !== "REUNIO",
    staleTime: 30_000,
    queryFn: async (): Promise<Item[]> => {
      switch (tipus) {
        case "DECRET": {
          const sp = new URLSearchParams({ limit: "50" });
          if (qd) sp.set("q", qd);
          const d = await reunioFetch<{ items: Array<{ id: string; titol: string; numero: string | null; data: string }> }>(`${apiBase}/decrets?${sp}`);
          return d.items.map((x) => ({ id: x.id, titol: `${x.numero ? `Decret ${x.numero} · ` : ""}${x.titol}`, meta: fmtData(x.data) }));
        }
        case "JUNTA_ACORD": {
          const sp = new URLSearchParams();
          if (desde) sp.set("desde", desde);
          if (fins) sp.set("fins", fins);
          const d = await reunioFetch<{ items: Array<{ id: string; titol: string; juntaNumero: string | null; data: string; expedient: string | null }> }>(`${apiBase}/juntes/acords?${sp}`);
          return d.items.map((x) => ({ id: x.id, titol: x.titol, meta: [`JGL${x.juntaNumero ? ` ${x.juntaNumero}` : ""}`, fmtData(x.data), x.expedient].filter(Boolean).join(" · ") }));
        }
        case "CONEIXEMENT": {
          const d = await reunioFetch<{ items: TextConeixement[] }>(`${apiBase}/coneixement/textos${qd ? `?q=${encodeURIComponent(qd)}` : ""}`);
          return d.items.map((x) => ({ id: x.id, titol: x.titol, meta: [x.tema, fmtData(x.data), x.pagines ? `${x.pagines} pàg.` : null].filter(Boolean).join(" · ") || null }));
        }
        case "PLE": {
          const d = await reunioFetch<PlensLlistaResponse>(`${apiBase}/plens`);
          return [...d.items]
            .filter((p) => p.estat === "COMPLETAT")
            .sort((a, b) => (b.dataPle ?? "").localeCompare(a.dataPle ?? ""))
            .map((p) => ({ id: p.id, titol: p.titol || "Ple", meta: fmtData(p.dataPle) }));
        }
        default:
          return [];
      }
    },
  });
  const reunions = useReunions();
  const totsItems = useMemo<Item[]>(
    () =>
      tipus === "REUNIO"
        ? (reunions.data ?? [])
            .filter((x) => x.id !== r.id)
            .map((x) => ({ id: x.id, titol: x.titol, meta: [fmtData(x.dataInici), x.conclusions.at ? "amb conclusions" : "sense conclusions"].filter(Boolean).join(" · ") }))
        : remot.data ?? [],
    [tipus, reunions.data, remot.data, r.id]
  );
  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    // Decrets i coneixement ja filtren al servidor
    if (!t || tipus === "DECRET" || tipus === "CONEIXEMENT") return totsItems;
    return totsItems.filter((x) => `${x.titol} ${x.meta ?? ""}`.toLowerCase().includes(t));
  }, [totsItems, q, tipus]);
  const carregant = tipus === "REUNIO" ? reunions.isLoading : remot.isLoading;
  const error = tipus === "REUNIO" ? reunions.error : remot.error;

  const commuta = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const errorRang = useMemo(() => {
    if (tipus !== "PLE" || abast !== "interval") return null;
    const a = segonsDe(inici);
    const b = segonsDe(fi);
    if (Number.isNaN(a) || Number.isNaN(b)) return "Escriu el temps com a mm:ss o h:mm:ss.";
    if (a != null && b != null && b <= a) return "El final ha de ser posterior a l'inici.";
    if (a == null && b == null) return "Indica l'inici o el final de l'interval.";
    return null;
  }, [tipus, abast, inici, fi]);

  const afegeix = () => {
    if (!tipus || !sel.size) return;
    let rang: RecursRefInput["rang"];
    if (tipus === "PLE" && abast === "regidor" && regidorId) rang = { regidorId };
    if (tipus === "PLE" && abast === "interval") {
      const a = segonsDe(inici);
      const b = segonsDe(fi);
      rang = { ...(a != null ? { inici: a } : {}), ...(b != null ? { fi: b } : {}) };
    }
    m.afegeixRefs.mutate(
      { tipus, refIds: Array.from(sel), rang, fase },
      {
        onSuccess: (res) => {
          toast.success(res.afegits.length === 1 ? "S'ha afegit 1 recurs" : `S'han afegit ${res.afegits.length} recursos`);
          if (res.omesos.length) toast.error(`No s'han pogut afegir: ${res.omesos.join(" · ")}`);
          onClose();
        },
        onError: (e) => toast.error(errorText(e)),
      }
    );
  };

  if (!tipus) return null;
  return (
    <Modal open={open} onClose={onClose} title={TITOL[tipus]} subtitle={SUBTITOL[tipus]} width={680}>
      <div className="space-y-10">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca…" aria-label="Cerca" autoFocus />
        {tipus === "JUNTA_ACORD" && (
          <div className="grid grid-cols-2 gap-10">
            <Field label="Des de">
              <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={controlCls} />
            </Field>
            <Field label="Fins a">
              <input type="date" value={fins} onChange={(e) => setFins(e.target.value)} className={controlCls} />
            </Field>
          </div>
        )}
        {tipus === "REUNIO" && (
          <p className="flex gap-6 rounded-small border border-amber-200 bg-amber-50 px-10 py-6 text-[12px] text-amber-900">
            <AlertTriangle size={13} className="shrink-0 mt-1" aria-hidden />
            Inclou les conclusions d&apos;aquella reunió, també les confidencials si n&apos;hi ha.
          </p>
        )}

        <p className="text-[12px] text-text-secondary" aria-live="polite">
          {carregant ? "Cercant…" : `${items.length.toLocaleString("ca-ES")} ${items.length === 1 ? "resultat" : "resultats"}${sel.size ? ` · ${sel.size} seleccionats` : ""}`}
        </p>

        {carregant ? (
          <div className="space-y-6" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[44px] w-full" />
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="flex flex-wrap items-center gap-10 rounded-small border border-red-200 bg-red-50 p-10">
            <p className="flex-1 text-[12px] text-red-800">No s&apos;ha pogut carregar la llista: {errorText(error)}</p>
            <ActionButton size="sm" variant="secondary" onClick={() => (tipus === "REUNIO" ? reunions.refetch() : remot.refetch())}>
              <RotateCcw size={12} aria-hidden /> Torna-ho a provar
            </ActionButton>
          </div>
        ) : items.length === 0 ? (
          <p className="py-20 text-center text-[12px] text-text-secondary">No hi ha cap resultat.</p>
        ) : (
          <ul className="max-h-[min(360px,45vh)] overflow-y-auto divide-y divide-border rounded-small border border-border">
            {items.map((x) => {
              const ja = jaHi.has(x.id);
              const on = sel.has(x.id);
              return (
                <li key={x.id}>
                  <label className={`flex items-start gap-10 px-10 py-8 min-h-[44px] ${ja ? "opacity-60" : "cursor-pointer hover:bg-background"}`}>
                    <input type="checkbox" checked={on || ja} disabled={ja} onChange={() => commuta(x.id)} className="mt-2 w-[16px] h-[16px] accent-[#0f4c81]" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] text-text-primary break-words">{x.titol}</span>
                      {(x.meta || ja) && (
                        <span className="block text-[11px] text-text-secondary">
                          {x.meta}
                          {ja ? `${x.meta ? " · " : ""}ja adjuntat` : ""}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}

        {tipus === "PLE" && (
          <fieldset className="rounded-small border border-border p-10 space-y-8">
            <legend className="px-4 text-[12px] font-semibold text-text-primary">Abast</legend>
            <div role="radiogroup" className="flex flex-wrap gap-6">
              {(
                [
                  ["tot", "Tot el ple"],
                  ["regidor", "Només les intervencions de…"],
                  ["interval", "Un interval"],
                ] as const
              ).map(([id, label]) => (
                <label
                  key={id}
                  className={`inline-flex items-center gap-6 h-[32px] px-10 rounded-pill border text-[12px] cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40 ${
                    abast === id ? "border-brand/40 bg-brand-light text-brand font-semibold" : "border-border bg-surface text-text-secondary"
                  }`}
                >
                  <input type="radio" name="abast-ple" className="sr-only" checked={abast === id} onChange={() => setAbast(id)} />
                  {abast === id && <Check size={12} aria-hidden />}
                  {label}
                </label>
              ))}
            </div>
            {abast === "regidor" && (
              <RegidorPickerButton index={index} valor={regidorId} onTria={setRegidorId} label="Regidor" placeholder="Tria un regidor" align="left" />
            )}
            {abast === "interval" && (
              <div className="grid grid-cols-2 gap-10">
                <Field label="Inici (mm:ss)">
                  <input value={inici} onChange={(e) => setInici(e.target.value)} placeholder="12:00" inputMode="numeric" className={controlCls} />
                </Field>
                <Field label="Final (mm:ss)">
                  <input value={fi} onChange={(e) => setFi(e.target.value)} placeholder="48:30" inputMode="numeric" className={controlCls} />
                </Field>
              </div>
            )}
            {errorRang && (
              <p role="alert" className="text-[12px] text-red-700">
                {errorRang}
              </p>
            )}
          </fieldset>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 pt-4">
          <ActionButton variant="secondary" onClick={onClose}>
            Cancel·la
          </ActionButton>
          <ActionButton onClick={afegeix} loading={m.afegeixRefs.isPending} disabled={!sel.size || !!errorRang || (tipus === "PLE" && abast === "regidor" && !regidorId)}>
            {sel.size ? `Afegeix-ne ${sel.size}` : "Afegeix"}
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}
