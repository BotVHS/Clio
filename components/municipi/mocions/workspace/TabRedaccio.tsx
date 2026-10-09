"use client";

/**
 * Pestanya «Redacció»: editor estructurat (exposició de motius, acords amb
 * numeració ordinal, trasllats), avisos de forma en viu, vista prèvia del
 * document formal, desat amb nota de versió, IA (redactar / millorar) i
 * historial de versions amb comparació i restauració.
 */

import { useMemo, useState } from "react";
import { AlertTriangle, Bot, Eye, GitCompare, History, PenLine, PlugZap, RotateCcw, Save, Undo2, User } from "lucide-react";
import { ActionButton, Field, Modal, controlCls, labelCls, textareaCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { useToast } from "@/components/ui/Toast";
import { Confirmacio, Segmentat, tempsRelatiu } from "@/components/municipi/preparacio/ui";
import { errorText } from "@/components/municipi/preparacio/usePreparacio";
import { MarkdownView } from "@/components/programa/ui";
import { DiffView } from "@/components/programa/punt/VersionsPanel";
import { avisosMocio, composaTextMocio, ordinal, type VersioMocio } from "@/lib/municipi-mocions-api";
import { LlistaEditor, XipsInput } from "@/components/municipi/coneixement/editors";
import { useRestauraVersio } from "../useMocions";
import { BotoIA, useMocioCtx, type EsborranyRedaccio } from "./context";

function iguals(a: string[], b: string[]) {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** Text pla d'una versió (per comparar-les) */
function textVersio(v: Pick<VersioMocio, "titol" | "exposicioMotius" | "acords" | "trasllats">): string {
  return [
    v.titol,
    "",
    "EXPOSICIÓ DE MOTIUS",
    v.exposicioMotius,
    "",
    "ACORDS",
    ...v.acords.map((a, i) => `${ordinal(i)}.– ${a}`),
    ...(v.trasllats.length ? ["", `Trasllat: ${v.trasllats.join(", ")}`] : []),
  ].join("\n");
}

export function TabRedaccio() {
  const { m, config, potEditar, desa, desant, esborrany, setEsborrany, iaEnCurs } = useMocioCtx();
  const [vista, setVista] = useState<"editor" | "document">("editor");
  const vigentId = m.versions.length ? [...m.versions].sort((a, b) => b.numero - a.numero)[0].id : null;

  // Valors de l'editor: l'esborrany si n'hi ha; si no, el text vigent
  const d: EsborranyRedaccio = esborrany ?? { exposicioMotius: m.exposicioMotius, acords: m.acords, trasllats: m.trasllats, nota: "", baseVersioId: vigentId };
  const brut = !!esborrany && (esborrany.exposicioMotius !== m.exposicioMotius || !iguals(esborrany.acords, m.acords) || !iguals(esborrany.trasllats, m.trasllats));
  const conflicte = !!esborrany && esborrany.baseVersioId !== vigentId;
  const canvia = (c: Partial<EsborranyRedaccio>) => {
    const nou = { ...d, ...c };
    const igualVigent = nou.exposicioMotius === m.exposicioMotius && iguals(nou.acords, m.acords) && iguals(nou.trasllats, m.trasllats) && !nou.nota.trim();
    setEsborrany(igualVigent ? null : nou);
  };

  const avisos = useMemo(() => {
    const viu = avisosMocio({
      tipus: m.tipus,
      estat: m.estat,
      titol: m.titol,
      exposicioMotius: d.exposicioMotius,
      acords: d.acords,
      justificacioUrgencia: m.justificacioUrgencia,
      dataLimit: m.dataLimit,
      dataPle: m.dataPle,
      signants: m.signants,
    });
    // Els del servidor (calculats sobre el text desat) només si no hi ha canvis locals
    const extra = brut ? [] : m.avisos.filter((a) => !viu.includes(a));
    return [...viu, ...extra];
  }, [m, d.exposicioMotius, d.acords, brut]);

  const document = useMemo(
    () =>
      composaTextMocio({
        titol: m.titol,
        tipus: m.tipus,
        exposicioMotius: d.exposicioMotius,
        acords: d.acords,
        trasllats: d.trasllats,
        signants: m.signants,
        grupsConjunts: m.grupsConjunts,
        justificacioUrgencia: m.justificacioUrgencia,
        config,
      }),
    [m, d.exposicioMotius, d.acords, d.trasllats, config]
  );

  const desaVersio = async () => {
    const ok = await desa(
      {
        exposicioMotius: d.exposicioMotius,
        acords: d.acords.map((a) => a.trim()).filter(Boolean),
        trasllats: d.trasllats,
        notaVersio: d.nota.trim() || null,
      },
      "Versió desada"
    );
    if (ok) setEsborrany(null);
  };

  const paraules = d.exposicioMotius.trim() ? d.exposicioMotius.trim().split(/\s+/).length : 0;
  const buida = !m.exposicioMotius.trim() && m.acords.length === 0;

  const editor = (
    <div className="space-y-14 min-w-0">
      {conflicte && (
        <div role="alert" className="flex flex-col sm:flex-row sm:items-center gap-8 rounded-small border border-amber-300 bg-amber-50 px-12 py-10">
          <AlertTriangle size={14} className="text-amber-700 shrink-0" aria-hidden />
          <p className="flex-1 text-[12px] text-amber-900">Mentre editaves s&apos;ha desat una versió nova (potser de la IA). Si deses ara, la substituiràs amb el teu text.</p>
          <ActionButton size="sm" variant="secondary" onClick={() => setEsborrany(null)}>
            Carrega la versió nova
          </ActionButton>
        </div>
      )}
      {buida && potEditar && !esborrany && (
        <div className="rounded-small border border-dashed border-brand/30 bg-brand-light/40 px-12 py-12 flex flex-col sm:flex-row sm:items-center gap-10">
          <p className="flex-1 text-[12px] text-text-secondary">
            Encara no hi ha text. La IA pot redactar un primer esborrany a partir de la idea i el context, o pots començar a escriure.
          </p>
          <BotoIA operacio="REDACTAR" label="Redacta-la amb IA" variant="primary" />
        </div>
      )}

      <div>
        <div className="flex items-center gap-8">
          <label htmlFor="mocio-exposicio" className={`${labelCls} flex-1`}>
            Exposició de motius
          </label>
          <span className="mb-5 text-[10px] text-text-tertiary tabular-nums">{paraules} paraules</span>
        </div>
        <textarea
          id="mocio-exposicio"
          value={d.exposicioMotius}
          disabled={!potEditar}
          onChange={(e) => canvia({ exposicioMotius: e.target.value })}
          className={`${textareaCls} resize-y min-h-[280px] text-[13px]`}
          placeholder="Context, dades i marc normatiu que justifiquen la moció. Admet Markdown (**negreta**, llistes amb -)."
        />
      </div>

      <LlistaEditor
        label="Acords"
        valor={d.acords}
        onChange={(acords) => canvia({ acords })}
        disabled={!potEditar}
        files={3}
        afegeixLabel="Afegeix un acord"
        placeholder="Comença amb un infinitiu: Instar…, Demanar…, Encarregar…"
        buit="Encara no hi ha cap acord."
      />

      <XipsInput
        label="Traslladar els acords a"
        valor={d.trasllats}
        onChange={(trasllats) => canvia({ trasllats })}
        suggeriments={config.trasllatsHabituals}
        disabled={!potEditar}
        placeholder="P. ex. el Departament d'Interior"
        hint="Es redacta com a darrer acord automàticament."
      />

      {avisos.length > 0 && (
        <div className="rounded-small border border-amber-200 bg-amber-50/70 px-12 py-10" aria-live="polite">
          <p className="flex items-center gap-6 text-[12px] font-semibold text-amber-900">
            <AlertTriangle size={13} aria-hidden /> Revisa la forma ({avisos.length})
          </p>
          <ul className="mt-4 space-y-2 text-[12px] text-amber-900 list-disc pl-18">
            {avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}

      {potEditar && (
        <div className="sticky bottom-[calc(56px+env(safe-area-inset-bottom))] lg:bottom-0 z-[30] rounded-card border border-border bg-surface/95 backdrop-blur-sm shadow-card-md p-10 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end gap-8">
            <Field label="Nota de la versió" className="flex-1">
              <input
                value={d.nota}
                onChange={(e) => canvia({ nota: e.target.value })}
                maxLength={200}
                className={`${controlCls} h-[34px]`}
                placeholder={brut ? "Què has canviat? (opcional)" : "Fes canvis per desar una versió"}
                disabled={!brut}
              />
            </Field>
            <div className="flex gap-8">
              {brut && (
                <ActionButton variant="ghost" onClick={() => setEsborrany(null)} disabled={desant}>
                  <Undo2 size={14} aria-hidden /> Descarta
                </ActionButton>
              )}
              <ActionButton onClick={desaVersio} disabled={!brut} loading={desant && brut} className="flex-1 sm:flex-none">
                {!(desant && brut) && <Save size={14} aria-hidden />} Desa la versió
              </ActionButton>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-8 pt-8 border-t border-border">
            <span className="text-[11px] text-text-tertiary">IA:</span>
            <BotoIA operacio="REDACTAR" label={buida ? "Redacta-la" : "Torna a redactar"} size="sm" />
            <BotoIA operacio="MILLORAR" label="Millora el text" size="sm" />
            {iaEnCurs && <span className="text-[11px] text-indigo-800">La IA està treballant…</span>}
          </div>
        </div>
      )}
    </div>
  );

  const preview = (
    <section aria-label="Vista prèvia del document" className="rounded-card border border-border bg-surface shadow-card min-w-0">
      <div className="flex items-center gap-8 px-14 py-10 border-b border-border">
        <Eye size={14} className="text-text-tertiary" aria-hidden />
        <h3 className="flex-1 text-[13px] font-semibold text-text-primary">Document formal</h3>
        {brut && <span className="text-[11px] text-amber-800">amb canvis sense desar</span>}
      </div>
      <div className="px-16 sm:px-24 py-16 max-h-[75vh] overflow-y-auto">
        <MarkdownView text={document} className="[&_h1]:text-[15px] [&_h1]:leading-snug [&_h1]:text-center [&_h2]:text-center" />
      </div>
    </section>
  );

  return (
    <div className="space-y-16">
      <div className="lg:hidden">
        <Segmentat<"editor" | "document">
          label="Vista"
          valor={vista}
          onChange={setVista}
          opcions={[
            { id: "editor", label: "Edita", icon: PenLine },
            { id: "document", label: "Document", icon: Eye },
          ]}
        />
      </div>
      <div className="grid gap-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start">
        <div className={vista === "editor" ? "" : "hidden lg:block"}>{editor}</div>
        <div className={`lg:sticky lg:top-16 ${vista === "document" ? "" : "hidden lg:block"}`}>{preview}</div>
      </div>
      <Versions textEditor={textVersio({ titol: m.titol, exposicioMotius: d.exposicioMotius, acords: d.acords, trasllats: d.trasllats })} />
    </div>
  );
}

// ─── Versions ────────────────────────────────────────────────────────────────

const ORIGEN_VERSIO: Record<VersioMocio["origen"], { label: string; icon: typeof Bot; cls: string }> = {
  MANUAL: { label: "Manual", icon: User, cls: "bg-slate-50 text-slate-700 border-slate-200" },
  IA: { label: "IA", icon: Bot, cls: "bg-sky-50 text-sky-700 border-sky-200" },
  MCP: { label: "IA externa", icon: PlugZap, cls: "bg-violet-50 text-violet-700 border-violet-200" },
  RESTAURADA: { label: "Restaurada", icon: RotateCcw, cls: "bg-amber-50 text-amber-800 border-amber-200" },
};

function Versions({ textEditor }: { textEditor: string }) {
  const { m, potEditar, esborrany, setEsborrany } = useMocioCtx();
  const toast = useToast();
  const restaura = useRestauraVersio(m.id);
  const [sel, setSel] = useState<string[]>([]);
  const [compara, setCompara] = useState(false);
  const [confirma, setConfirma] = useState<VersioMocio | null>(null);
  const versions = useMemo(() => [...m.versions].sort((a, b) => b.numero - a.numero), [m.versions]);
  const vigent = versions[0]?.id;
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id].slice(-2)));
  const triades = versions.filter((v) => sel.includes(v.id)).sort((a, b) => a.numero - b.numero);

  return (
    <Seccio
      id="mocio-versions"
      titol="Versions"
      icon={<History size={14} />}
      n={versions.length}
      subtitol="Cada desat (teu o de la IA) en crea una. Marca'n una per comparar-la amb l'editor, o dues per comparar-les entre elles."
      dreta={
        sel.length > 0 ? (
          <ActionButton size="sm" variant="secondary" onClick={() => setCompara(true)}>
            <GitCompare size={12} aria-hidden /> {sel.length === 2 ? `Compara v${triades[0]?.numero} i v${triades[1]?.numero}` : `Compara v${triades[0]?.numero} amb l'editor`}
          </ActionButton>
        ) : undefined
      }
      flush
    >
      {versions.length === 0 ? (
        <p className="px-14 sm:px-16 pb-14 text-[12px] text-text-tertiary">Encara no hi ha cap versió desada.</p>
      ) : (
        <ul className="divide-y divide-border border-t border-border max-h-[420px] overflow-y-auto">
          {versions.map((v) => {
            const o = ORIGEN_VERSIO[v.origen];
            const Icona = o.icon;
            return (
              <li key={v.id} className={`flex items-start gap-10 px-14 sm:px-16 py-8 ${sel.includes(v.id) ? "bg-brand-light/50" : ""}`}>
                <input
                  type="checkbox"
                  checked={sel.includes(v.id)}
                  onChange={() => toggle(v.id)}
                  aria-label={`Selecciona la versió ${v.numero} per comparar`}
                  className="mt-[3px] w-[16px] h-[16px] accent-[#0f4c81]"
                />
                <div className="flex-1 min-w-0">
                  <p className="flex flex-wrap items-center gap-6">
                    <span className="font-mono text-[12px] font-bold text-text-primary">v{v.numero}</span>
                    {v.id === vigent && <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-[4px] px-4 py-[1px]">Vigent</span>}
                    <span className={`inline-flex items-center gap-3 px-6 py-[1px] rounded-pill border text-[10px] font-semibold ${o.cls}`}>
                      <Icona size={10} aria-hidden /> {o.label}
                    </span>
                    <span className="text-[12px] text-text-primary truncate">{v.nota ?? (v.origen === "IA" ? "Proposta de la IA" : "Sense nota")}</span>
                  </p>
                  <p className="text-[11px] text-text-tertiary mt-2">
                    {v.autorNom ?? "—"} · {tempsRelatiu(v.createdAt)} · {v.acords.length} {v.acords.length === 1 ? "acord" : "acords"}
                    {v.model ? ` · ${v.model.split("/").pop()}` : ""}
                  </p>
                </div>
                {potEditar && v.id !== vigent && (
                  <ActionButton size="sm" variant="ghost" onClick={() => setConfirma(v)}>
                    <RotateCcw size={12} aria-hidden /> Restaura
                  </ActionButton>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {compara && triades.length > 0 && (
        <Modal open onClose={() => setCompara(false)} title="Compara versions" subtitle="Afegits en verd, eliminats en vermell ratllat." width={880}>
          <DiffView
            a={textVersio(triades[0])}
            b={triades[1] ? textVersio(triades[1]) : textEditor}
            etiquetaA={`v${triades[0].numero}`}
            etiquetaB={triades[1] ? `v${triades[1].numero}` : "Text de l'editor"}
          />
        </Modal>
      )}
      <Confirmacio
        open={!!confirma}
        onClose={() => setConfirma(null)}
        titol={`Restaurar la versió ${confirma?.numero ?? ""}?`}
        text={`Es crearà una versió nova amb aquest text. No es perd res: la versió actual queda a l'historial.${esborrany ? " Es descartaran els canvis de l'editor que no hagis desat." : ""}`}
        accio="Restaura"
        variant="primary"
        loading={restaura.isPending}
        onConfirm={() =>
          confirma &&
          restaura.mutate(confirma.id, {
            onSuccess: () => {
              toast.success(`Restaurada la v${confirma.numero}`);
              setConfirma(null);
              setEsborrany(null);
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
    </Seccio>
  );
}
