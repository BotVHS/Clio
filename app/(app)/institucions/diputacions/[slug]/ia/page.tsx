"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { Sparkles, Send, ShieldAlert, RefreshCw, ChevronDown, ChevronUp } from "lucide-react";
import {
  useDiputacioIAHistorial, usePreguntaDiputacioIA,
  useDiputacioAnalisis, useGenerarDiputacioAnalisi, useMyPermissions,
} from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import type { DiputacioAnalisiResultat } from "@/lib/diputacions/detector-patrons";

const SUGGERIMENTS = [
  "Quin és el pressupost total i com ha evolucionat?",
  "Quins són els principals proveïdors adjudicataris?",
  "Quantes licitacions hi ha registrades i per quin import?",
  "Quina és la retribució mitjana dels càrrecs electes?",
];

const SEVERITAT_COLOR: Record<string, string> = { ALTA: "#DC2626", MITJANA: "#D97706", BAIXA: "#6B7A8D" };

export default function DiputacioIAPage() {
  const { slug } = useParams<{ slug: string }>();
  const [pregunta, setPregunta] = useState("");
  const [resposta, setResposta] = useState<string | null>(null);
  const [fonts, setFonts] = useState<Array<{ n: number; titol: string; ruta: string; tipus: string }>>([]);
  const { data: historial } = useDiputacioIAHistorial(slug);
  const pregunta_ = usePreguntaDiputacioIA(slug);
  const { error: toastError } = useToast();

  async function handleAsk(q: string) {
    setResposta(null);
    try {
      const res = await pregunta_.mutateAsync(q);
      setResposta(res.resposta);
      setFonts(res.fonts ?? []);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error consultant la IA");
    }
  }

  return (
    <div className="max-w-3xl space-y-24">
      <div>
        <h1 className="text-[18px] font-bold text-text-primary flex items-center gap-8">
          <Sparkles size={18} /> Pregunta a la IA
        </h1>
        <p className="text-[12px] text-text-tertiary mt-3">
          Fes preguntes en llenguatge natural sobre les dades d&apos;aquesta diputació — respostes basades
          només en les dades sincronitzades, mai inventades.
        </p>
      </div>

      <Card className="space-y-14">
        <form
          onSubmit={(e) => { e.preventDefault(); if (pregunta.trim()) handleAsk(pregunta.trim()); }}
          className="flex gap-8"
        >
          <Input
            value={pregunta}
            onChange={(e) => setPregunta(e.target.value)}
            placeholder="Escriu la teva pregunta…"
            className="flex-1"
          />
          <Button type="submit" loading={pregunta_.isPending} disabled={pregunta_.isPending || !pregunta.trim()}>
            <Send size={13} />
          </Button>
        </form>

        {!resposta && !pregunta_.isPending && (
          <div className="flex flex-wrap gap-6">
            {SUGGERIMENTS.map((s) => (
              <button
                key={s}
                onClick={() => { setPregunta(s); handleAsk(s); }}
                className="text-[11px] px-10 py-6 rounded-pill border border-border text-text-secondary hover:border-brand hover:text-brand transition-colors"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {pregunta_.isPending && <p className="text-[13px] text-text-tertiary">Consultant…</p>}

        {resposta && (
          <div className="bg-slate-50 border border-slate-200 rounded-card p-14">
            <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-wrap">{resposta}</p>
            {fonts.length > 0 && (
              <div className="mt-10 pt-10 border-t border-slate-200 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-text-tertiary">Fonts</p>
                {fonts.map((f) => (
                  <a key={f.n} href={f.ruta} className="block text-[12px] text-text-secondary hover:underline">[{f.n}] {f.titol}</a>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      {!!historial?.items?.length && (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary mb-8">Historial recent</p>
          <div className="space-y-6">
            {historial.items.map((h) => (
              <button key={h.id} onClick={() => { setPregunta(h.pregunta); setResposta(h.resposta); setFonts([]); }} className="w-full text-left">
                <Card hover className="!py-8">
                  <p className="text-[12px] font-medium text-text-primary truncate">{h.pregunta}</p>
                </Card>
              </button>
            ))}
          </div>
        </div>
      )}

      <DetectorPatrons slug={slug} />
    </div>
  );
}

function DetectorPatrons({ slug }: { slug: string }) {
  const { data: analisis } = useDiputacioAnalisis(slug);
  const generar = useGenerarDiputacioAnalisi(slug);
  const { data: perms } = useMyPermissions();
  const canGenerate = perms?.effective["institucions.diputacions.analisi"] === "EDIT";
  const { success: toastSuccess, error: toastError } = useToast();
  const [expanded, setExpanded] = useState<string | null>(null);

  async function handleGenerar() {
    try {
      await generar.mutateAsync(new Date().getFullYear());
      toastSuccess("Anàlisi generada");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error generant l'anàlisi");
    }
  }

  return (
    <div className="space-y-14 pt-10 border-t border-border">
      <div className="flex items-center justify-between flex-wrap gap-10">
        <div>
          <h2 className="text-[16px] font-bold text-text-primary flex items-center gap-8">
            <ShieldAlert size={16} /> Detector de patrons
          </h2>
          <p className="text-[12px] text-text-tertiary mt-3">
            Analitza les dades públiques a la recerca de patrons a revisar (concentració de proveïdors,
            pujades de pressupost, coincidències de noms). Mai és una acusació.
          </p>
        </div>
        {canGenerate && (
          <Button size="sm" variant="secondary" onClick={handleGenerar} loading={generar.isPending} disabled={generar.isPending}>
            <RefreshCw size={13} /> Generar per {new Date().getFullYear()}
          </Button>
        )}
      </div>

      {!analisis?.items?.length ? (
        <div className="text-center py-24 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">
          Encara no s&apos;ha generat cap anàlisi.
        </div>
      ) : (
        <div className="space-y-10">
          {analisis.items.map((a) => {
            const resultat = a.resultat as unknown as DiputacioAnalisiResultat;
            const isExpanded = expanded === a.id;
            return (
              <Card key={a.id}>
                <div className="flex items-center justify-between gap-10">
                  <p className="text-[13px] font-semibold text-text-primary">Any {a.anyExercici}</p>
                  <Badge label={`${resultat.patrons?.length ?? 0} patrons`} size="sm" />
                </div>
                <p className="text-[12px] text-text-secondary mt-8 leading-relaxed">{resultat.resumExecutiu}</p>

                {!!resultat.patrons?.length && (
                  <button
                    onClick={() => setExpanded(isExpanded ? null : a.id)}
                    className="flex items-center gap-4 text-[12px] text-text-tertiary hover:text-text-primary mt-8"
                  >
                    {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    {isExpanded ? "Amagar detall" : "Veure detall"}
                  </button>
                )}

                {isExpanded && (
                  <div className="mt-10 space-y-8">
                    {resultat.patrons.map((p, i) => (
                      <div key={i} className="border-l-2 pl-10" style={{ borderLeftColor: SEVERITAT_COLOR[p.severitat] }}>
                        <div className="flex items-center gap-6">
                          <Badge label={p.severitat} size="sm" color={SEVERITAT_COLOR[p.severitat]} />
                          <span className="text-[11px] text-text-tertiary">{p.categoria.replace(/_/g, " ")}</span>
                        </div>
                        <p className="text-[12px] text-text-primary mt-4">{p.descripcio}</p>
                        <p className="text-[11px] text-text-tertiary mt-2 italic">→ {p.recomanacio}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <p className="text-[10px] text-text-tertiary italic">
        Patrons detectats automàticament a partir de dades públiques, pendents de revisió humana. No constitueixen cap acusació.
      </p>
    </div>
  );
}
