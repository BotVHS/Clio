"use client";

/**
 * Pestanya «Fitxa» d'una reunió. A l'esquerra el contingut (objectiu, de què
 * anirà, temes, estratègia, instruccions per a la IA i notes del resultat); a
 * la dreta els participants, les dades pràctiques i les vinculacions (ple,
 * preparació, punt de l'ordre del dia i reunió anterior). Tot es desa sol.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bot, CalendarClock, ClipboardCheck, ExternalLink, FileText, Link2, NotebookPen, Target } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { controlCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { useToast } from "@/components/ui/Toast";
import type { PlensLlistaResponse } from "@/lib/municipi-plens";
import type { PreparacioLlista } from "@/lib/municipi-preparacio-api";
import {
  CONVOCANTS,
  FORMATS_REUNIO,
  FORMAT_REUNIO_LABEL,
  IDIOMES_REUNIO,
  IDIOMA_LABEL,
  TIPUS_REUNIO,
  TIPUS_REUNIO_LABEL,
  type FitxaReunioInput,
  type ReunioDetall,
} from "@/lib/municipi-reunions";
import { TemesEditor } from "./TemesEditor";
import { ParticipantsPanel } from "./ParticipantsPanel";
import { errorText, reunioFetch, usePatchReunio, useReunions } from "./useReunions";
import { TextAutodesat, dataReunio, isoDeLocal, partsDataLocal } from "./ui";

const CONVOCANT_LABEL: Record<(typeof CONVOCANTS)[number], string> = { NOSALTRES: "Nosaltres", GOVERN: "El govern", ALTRE: "Una altra part" };

export function FitxaReunio({ r, potEditar }: { r: ReunioDetall; potEditar: boolean }) {
  const passada = !!r.dataInici && new Date(r.dataInici).getTime() < Date.now();
  return (
    <div className="grid gap-16 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
      <div className="space-y-16 min-w-0">
        {!potEditar && <p className="text-[12px] text-text-secondary">El teu rol només permet consultar aquesta reunió.</p>}
        <Seccio id="fitxa-objectiu" titol="Objectiu" icon={<Target size={14} />} subtitol="Què volem aconseguir d'aquesta reunió.">
          <TextAutodesat
            reunioId={r.id}
            camp="objectiu"
            valor={r.objectiu}
            potEditar={potEditar}
            files={3}
            label="Objectiu de la reunió"
            placeholder="P. ex. Saber si el capítol 6 del Pressupost 2027 inclou la reforma de la piscina i amb quin calendari, abans de votar-lo al ple."
          />
        </Seccio>
        <Seccio id="fitxa-context" titol="De què anirà" icon={<FileText size={14} />} subtitol="Context, antecedents i tot el que convé saber abans d'entrar-hi.">
          <TextAutodesat
            reunioId={r.id}
            camp="context"
            valor={r.context}
            potEditar={potEditar}
            files={6}
            label="De què anirà la reunió"
            placeholder="P. ex. Ens ha convocat la regidora d'Economia per explicar el pressupost. Fa dos plens va dir que la piscina era prioritària, però no surt al capítol 6…"
          />
        </Seccio>
        <TemesEditor reunioId={r.id} temes={r.temes} potEditar={potEditar} />
        <Seccio id="fitxa-estrategia" titol="Estratègia" icon={<ClipboardCheck size={14} />}>
          <div className="grid gap-14 sm:grid-cols-2">
            <div>
              <p className="text-[12px] font-semibold text-text-primary mb-6">Sortirem satisfets si…</p>
              <TextAutodesat
                reunioId={r.id}
                camp="resultatDesitjat"
                valor={r.resultatDesitjat}
                potEditar={potEditar}
                files={3}
                label="Resultat desitjat"
                placeholder="Ens comprometen una partida o una data concreta."
              />
            </div>
            <div>
              <p className="text-[12px] font-semibold text-text-primary mb-6">Línies vermelles</p>
              <TextAutodesat
                reunioId={r.id}
                camp="liniesVermelles"
                valor={r.liniesVermelles}
                potEditar={potEditar}
                files={3}
                label="Línies vermelles"
                placeholder="No ens comprometrem a votar a favor sense veure el detall."
              />
            </div>
          </div>
        </Seccio>
        <Seccio id="fitxa-ia" titol="Instruccions per a la IA" icon={<Bot size={14} />} subtitol="Les tindrà en compte en fer l'anàlisi prèvia i les conclusions.">
          <TextAutodesat
            reunioId={r.id}
            camp="instruccionsIA"
            valor={r.instruccionsIA}
            potEditar={potEditar}
            files={3}
            label="Instruccions per a la IA"
            placeholder="P. ex. La regidora és nova al càrrec i és tècnica, no política. No volem trencar la negociació de les esmenes: to constructiu."
          />
        </Seccio>
        <Seccio
          id="fitxa-resultat"
          titol="Notes del resultat"
          icon={<NotebookPen size={14} />}
          subtitol={passada ? "Què va passar, segons l'equip. La IA les farà servir per a les conclusions." : "Després de la reunió: què va passar, segons l'equip."}
        >
          <TextAutodesat
            reunioId={r.id}
            camp="notesResultat"
            valor={r.notesResultat}
            potEditar={potEditar}
            files={passada ? 6 : 3}
            label="Notes del resultat"
            placeholder="P. ex. Ens han promès el detall per partides abans del 19 de novembre. Sobre l'IBI no s'hi han volgut pronunciar."
          />
        </Seccio>
      </div>

      <div className="space-y-16 min-w-0">
        <ParticipantsPanel r={r} potEditar={potEditar} />
        <DadesPanel r={r} potEditar={potEditar} />
        <VinculacionsPanel r={r} potEditar={potEditar} />
      </div>
    </div>
  );
}

// ─── Dades pràctiques ────────────────────────────────────────────────────────

function useDesa(id: string) {
  const patch = usePatchReunio(id);
  const toast = useToast();
  return (c: Partial<FitxaReunioInput>) => patch.mutate(c, { onError: (e) => toast.error(`No s'ha pogut desar: ${errorText(e)}`) });
}

function CampText({
  valor,
  onDesa,
  label,
  placeholder,
  max = 300,
  type = "text",
}: {
  valor: string | null;
  onDesa: (v: string | null) => void;
  label: string;
  placeholder?: string;
  max?: number;
  type?: string;
}) {
  const [text, setText] = useState(valor ?? "");
  useEffect(() => setText(valor ?? ""), [valor]);
  return (
    <input
      type={type}
      value={text}
      aria-label={label}
      maxLength={max}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const t = text.trim();
        if (t !== (valor ?? "")) onDesa(t || null);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className={`${controlCls} h-[34px]`}
    />
  );
}

function Fila({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-4 sm:grid-cols-[110px_minmax(0,1fr)] sm:items-center">
      <span className="text-[12px] text-text-secondary">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function DadesPanel({ r, potEditar }: { r: ReunioDetall; potEditar: boolean }) {
  const desa = useDesa(r.id);
  const inicial = partsDataLocal(r.dataInici);
  const [data, setData] = useState(inicial.data);
  const [hora, setHora] = useState(inicial.hora);
  useEffect(() => {
    const p = partsDataLocal(r.dataInici);
    setData(p.data);
    setHora(p.hora);
  }, [r.dataInici]);

  const desaData = (d: string, h: string) => {
    if (!d) {
      if (r.dataInici) desa({ dataInici: null });
      return;
    }
    const iso = isoDeLocal(d, h);
    if (iso && iso !== r.dataInici) desa({ dataInici: iso });
  };

  if (!potEditar) {
    return (
      <Seccio id="fitxa-dades" titol="Dades" icon={<CalendarClock size={14} />}>
        <dl className="space-y-6 text-[13px]">
          <FilaLectura label="Data" valor={r.dataInici ? `${dataReunio(r.dataInici)} · ${partsDataLocal(r.dataInici).hora}` : "Sense data"} />
          <FilaLectura label="Durada prevista" valor={r.duradaPrevistaMin ? `${r.duradaPrevistaMin} min` : "—"} />
          <FilaLectura label="Tipus" valor={TIPUS_REUNIO_LABEL[r.tipus]} />
          <FilaLectura label="Format" valor={FORMAT_REUNIO_LABEL[r.format]} />
          <FilaLectura label="Lloc" valor={r.lloc ?? "—"} />
          <FilaLectura label="Convocada per" valor={r.convocant ? CONVOCANT_LABEL[r.convocant as (typeof CONVOCANTS)[number]] ?? r.convocant : "—"} />
          <FilaLectura label="Idioma" valor={IDIOMA_LABEL[r.idioma as (typeof IDIOMES_REUNIO)[number]] ?? r.idioma} />
          {r.etiquetes.length > 0 && <FilaLectura label="Etiquetes" valor={r.etiquetes.join(", ")} />}
        </dl>
      </Seccio>
    );
  }

  return (
    <Seccio id="fitxa-dades" titol="Dades" icon={<CalendarClock size={14} />}>
      <div className="space-y-10">
        <Fila label="Data i hora">
          <div className="flex gap-6">
            <input
              type="date"
              aria-label="Data de la reunió"
              value={data}
              onChange={(e) => {
                setData(e.target.value);
                if (!e.target.value || /^(19|20)\d{2}-\d{2}-\d{2}$/.test(e.target.value)) desaData(e.target.value, hora);
              }}
              className={`${controlCls} h-[34px] flex-1 min-w-0`}
            />
            <input
              type="time"
              aria-label="Hora de la reunió"
              value={hora}
              onChange={(e) => setHora(e.target.value)}
              onBlur={() => desaData(data, hora)}
              className={`${controlCls} h-[34px] w-[110px]`}
            />
          </div>
        </Fila>
        <Fila label="Durada (min)">
          <CampText
            type="number"
            valor={r.duradaPrevistaMin != null ? String(r.duradaPrevistaMin) : null}
            label="Durada prevista en minuts"
            placeholder="60"
            onDesa={(v) => {
              const n = v ? Math.round(Number(v)) : null;
              if (n === null || (n >= 1 && n <= 1440)) desa({ duradaPrevistaMin: n });
            }}
          />
        </Fila>
        <Fila label="Tipus">
          <select value={r.tipus} onChange={(e) => desa({ tipus: e.target.value as ReunioDetall["tipus"] })} aria-label="Tipus de reunió" className={`${controlCls} h-[34px]`}>
            {TIPUS_REUNIO.map((t) => (
              <option key={t} value={t}>
                {TIPUS_REUNIO_LABEL[t]}
              </option>
            ))}
          </select>
        </Fila>
        <Fila label="Format">
          <select value={r.format} onChange={(e) => desa({ format: e.target.value as ReunioDetall["format"] })} aria-label="Format de la reunió" className={`${controlCls} h-[34px]`}>
            {FORMATS_REUNIO.map((f) => (
              <option key={f} value={f}>
                {FORMAT_REUNIO_LABEL[f]}
              </option>
            ))}
          </select>
        </Fila>
        <Fila label="Lloc">
          <CampText valor={r.lloc} label="Lloc" placeholder="Sala de juntes, 2a planta" onDesa={(v) => desa({ lloc: v })} />
        </Fila>
        <Fila label="Enllaç">
          <CampText valor={r.enllac} label="Enllaç de la videotrucada" placeholder="https://…" max={600} onDesa={(v) => desa({ enllac: v })} />
        </Fila>
        <Fila label="Convocada per">
          <div className="flex flex-col sm:flex-row gap-6">
            <select
              value={r.convocant ?? ""}
              onChange={(e) => desa({ convocant: (e.target.value || null) as FitxaReunioInput["convocant"] })}
              aria-label="Qui convoca la reunió"
              className={`${controlCls} h-[34px] sm:w-[150px]`}
            >
              <option value="">Sense indicar</option>
              {CONVOCANTS.map((c) => (
                <option key={c} value={c}>
                  {CONVOCANT_LABEL[c]}
                </option>
              ))}
            </select>
            {r.convocant && r.convocant !== "NOSALTRES" && (
              <CampText valor={r.convocantDetall} label="Detall de qui convoca" placeholder="Regidoria d'Economia" onDesa={(v) => desa({ convocantDetall: v })} />
            )}
          </div>
        </Fila>
        <Fila label="Idioma">
          <select value={r.idioma} onChange={(e) => desa({ idioma: e.target.value as FitxaReunioInput["idioma"] })} aria-label="Idioma principal de la reunió" className={`${controlCls} h-[34px]`}>
            {IDIOMES_REUNIO.map((i) => (
              <option key={i} value={i}>
                {IDIOMA_LABEL[i]}
              </option>
            ))}
          </select>
        </Fila>
        <Fila label="Etiquetes">
          <CampText
            valor={r.etiquetes.join(", ")}
            label="Etiquetes separades per comes"
            placeholder="pressupost, piscina"
            max={1200}
            onDesa={(v) =>
              desa({
                etiquetes: Array.from(new Set((v ?? "").split(",").map((x) => x.trim().slice(0, 60)).filter(Boolean))).slice(0, 20),
              })
            }
          />
        </Fila>
      </div>
    </Seccio>
  );
}

function FilaLectura({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="flex gap-10">
      <dt className="w-[110px] shrink-0 text-[12px] text-text-secondary">{label}</dt>
      <dd className="min-w-0 text-text-primary break-words">{valor}</dd>
    </div>
  );
}

// ─── Vinculacions ────────────────────────────────────────────────────────────

function VinculacionsPanel({ r, potEditar }: { r: ReunioDetall; potEditar: boolean }) {
  const { slug, apiBase, basePath, can } = useMunicipi();
  const desa = useDesa(r.id);
  const potPlens = can("plens");
  const potPrep = can("preparacio");
  const plensQ = useQuery({
    queryKey: ["municipi-reunions", slug, "vincle-plens"],
    queryFn: () => reunioFetch<PlensLlistaResponse>(`${apiBase}/plens`).then((x) => x.items),
    enabled: potEditar && potPlens,
    staleTime: 60_000,
  });
  const prepQ = useQuery({
    queryKey: ["municipi-reunions", slug, "vincle-preparacions"],
    queryFn: () => reunioFetch<{ items: PreparacioLlista[] }>(`${apiBase}/preparacions`).then((x) => x.items),
    enabled: potEditar && potPrep,
    staleTime: 60_000,
  });
  const reunionsQ = useReunions();
  const altres = (reunionsQ.data ?? []).filter((x) => x.id !== r.id);

  const plens = useMemo(() => [...(plensQ.data ?? [])].sort((a, b) => (b.dataPle ?? "").localeCompare(a.dataPle ?? "")), [plensQ.data]);
  const pleTriat = plens.find((p) => p.id === r.pleId);
  const puntsOrdre = useMemo(
    () =>
      (pleTriat?.ordreDia ?? "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 80),
    [pleTriat]
  );
  const nomPle = (p: { titol: string | null; dataPle: string | null }) =>
    `${p.titol || "Ple"}${p.dataPle ? ` · ${new Date(p.dataPle).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" })}` : ""}`;

  const enllac = (href: string, text: string) => (
    <Link href={href} className="inline-flex items-center gap-4 text-[12px] font-semibold text-brand hover:underline min-h-[28px]">
      {text} <ExternalLink size={11} aria-hidden />
    </Link>
  );

  return (
    <Seccio id="fitxa-vinculacions" titol="Vinculacions" icon={<Link2 size={14} />} subtitol="Relaciona la reunió amb un ple, la seva preparació o una reunió anterior.">
      <div className="space-y-12">
        <Fila label="Ple">
          {potEditar && potPlens ? (
            <select value={r.pleId ?? ""} onChange={(e) => desa({ pleId: e.target.value || null })} aria-label="Ple vinculat" className={`${controlCls} h-[34px]`}>
              <option value="">Cap</option>
              {r.ple && !plens.some((p) => p.id === r.ple!.id) && <option value={r.ple.id}>{nomPle(r.ple)}</option>}
              {plens.map((p) => (
                <option key={p.id} value={p.id}>
                  {nomPle(p)}
                </option>
              ))}
            </select>
          ) : r.ple ? (
            enllac(`${basePath}/plens/${encodeURIComponent(r.ple.id)}`, nomPle(r.ple))
          ) : (
            <span className="text-[12px] text-text-secondary">Cap</span>
          )}
        </Fila>
        {(r.pleId || r.puntOrdreDia) && (
          <Fila label="Punt de l'ordre del dia">
            {potEditar ? (
              <>
                <CampTextLlista valor={r.puntOrdreDia} opcions={puntsOrdre} onDesa={(v) => desa({ puntOrdreDia: v })} />
              </>
            ) : (
              <span className="text-[13px] text-text-primary">{r.puntOrdreDia ?? "—"}</span>
            )}
          </Fila>
        )}
        <Fila label="Preparació">
          {potEditar && potPrep ? (
            <div className="flex items-center gap-6">
              <select value={r.preparacioId ?? ""} onChange={(e) => desa({ preparacioId: e.target.value || null })} aria-label="Preparació vinculada" className={`${controlCls} h-[34px] flex-1 min-w-0`}>
                <option value="">Cap</option>
                {r.preparacio && !(prepQ.data ?? []).some((p) => p.id === r.preparacio!.id) && <option value={r.preparacio.id}>{r.preparacio.titol}</option>}
                {(prepQ.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.titol}
                  </option>
                ))}
              </select>
              {r.preparacio && enllac(`${basePath}/preparacio/${encodeURIComponent(r.preparacio.id)}`, "Obre")}
            </div>
          ) : r.preparacio ? (
            enllac(`${basePath}/preparacio/${encodeURIComponent(r.preparacio.id)}`, r.preparacio.titol)
          ) : (
            <span className="text-[12px] text-text-secondary">Cap</span>
          )}
        </Fila>
        <Fila label="Reunió anterior">
          {potEditar ? (
            <select
              value={r.reunioAnteriorId ?? ""}
              onChange={(e) => desa({ reunioAnteriorId: e.target.value || null })}
              aria-label="Reunió anterior relacionada"
              className={`${controlCls} h-[34px]`}
            >
              <option value="">Cap</option>
              {altres.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.titol}
                  {x.dataInici ? ` · ${new Date(x.dataInici).toLocaleDateString("ca-ES", { day: "numeric", month: "short" })}` : ""}
                </option>
              ))}
            </select>
          ) : r.reunioAnteriorId ? (
            enllac(`${basePath}/reunions/${encodeURIComponent(r.reunioAnteriorId)}`, altres.find((x) => x.id === r.reunioAnteriorId)?.titol ?? "Reunió anterior")
          ) : (
            <span className="text-[12px] text-text-secondary">Cap</span>
          )}
        </Fila>
      </div>
    </Seccio>
  );
}

function CampTextLlista({ valor, opcions, onDesa }: { valor: string | null; opcions: string[]; onDesa: (v: string | null) => void }) {
  const [text, setText] = useState(valor ?? "");
  useEffect(() => setText(valor ?? ""), [valor]);
  return (
    <>
      <input
        value={text}
        list={opcions.length ? "reunio-punts-ordre" : undefined}
        aria-label="Punt de l'ordre del dia"
        maxLength={300}
        placeholder={opcions.length ? "Tria'n un o escriu-lo" : "P. ex. 5. Aprovació inicial del Pressupost 2027"}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const t = text.trim();
          if (t !== (valor ?? "")) onDesa(t || null);
        }}
        className={`${controlCls} h-[34px]`}
      />
      {opcions.length > 0 && (
        <datalist id="reunio-punts-ordre">
          {opcions.map((o) => (
            <option key={o} value={o.slice(0, 300)} />
          ))}
        </datalist>
      )}
    </>
  );
}
