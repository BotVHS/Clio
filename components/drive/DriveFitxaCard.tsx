"use client";

/**
 * Fitxa IA d'un document (panell de detalls del Drive): tipus, autor o grup,
 * data, 3 punts clau i entitats esmentades. Els municipis i diputats que
 * coincideixen amb registres de Clio es marquen; els municipis es poden
 * vincular al fitxer (DriveEnllac MUNICIPI) amb un clic. Autocontingut: llegeix
 * /api/drive/nodes/[id]/fitxa i es torna a carregar quan canvia l'estat IA.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Calendar, FileText, Landmark, Link2, Loader2, Check, User, Users, ScrollText } from "lucide-react";
import { useToast } from "@/components/ui/Toast";

interface FitxaResponse {
  canVincular: boolean;
  fitxa: {
    tipusDocument: string | null;
    autorOGrup: string | null;
    data: string | null;
    puntsClau: string[];
    persones: Array<{ text: string; persona: { id: string; nom: string } | null; url: string }>;
    organitzacions: Array<{ text: string; url: string }>;
    municipis: Array<{ text: string; municipi: { id: string; nom: string; vinculat: boolean } | null; url: string }>;
  } | null;
}

function Chip({ href, children, tone, title }: { href: string; children: React.ReactNode; tone: string; title?: string }) {
  return (
    <Link
      href={href}
      title={title}
      className={`inline-flex items-center gap-4 max-w-full min-h-[24px] px-8 rounded-pill text-[11px] font-medium truncate transition-colors ${tone}`}
    >
      {children}
    </Link>
  );
}

export function DriveFitxaCard({ nodeId, estat }: { nodeId: string; estat?: string }) {
  const { toast } = useToast();
  const [data, setData] = useState<FitxaResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/fitxa`);
      setData(res.ok ? ((await res.json()) as FitxaResponse) : null);
    } catch {
      setData(null);
    }
  }, [nodeId]);

  useEffect(() => { setData(null); load(); }, [load, estat]);

  async function vincular(municipiId: string) {
    setBusy(municipiId);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entitatTipus: "MUNICIPI", entitatId: municipiId }),
      });
      if (!res.ok && res.status !== 409) {
        const d = await res.json().catch(() => null);
        toast(d?.error ?? "No s'ha pogut vincular el municipi", "error");
        return;
      }
      toast("Municipi vinculat", "success");
      setData((prev) => prev?.fitxa ? {
        ...prev,
        fitxa: {
          ...prev.fitxa,
          municipis: prev.fitxa.municipis.map((m) =>
            m.municipi?.id === municipiId ? { ...m, municipi: { ...m.municipi, vinculat: true } } : m
          ),
        },
      } : prev);
    } finally {
      setBusy(null);
    }
  }

  const f = data?.fitxa;
  if (!f) return null;
  const hasEntitats = f.persones.length + f.organitzacions.length + f.municipis.length > 0;

  return (
    <section aria-label="Fitxa del document" className="rounded-small border border-border bg-surface px-12 py-10 space-y-10">
      <div className="flex items-center gap-6">
        <ScrollText size={12} className="text-text-tertiary" />
        <p className="text-section-label uppercase text-text-tertiary">Fitxa IA</p>
      </div>

      {(f.tipusDocument || f.autorOGrup || f.data) && (
        <dl className="grid grid-cols-1 gap-4 text-[12px]">
          {f.tipusDocument && (
            <div className="flex items-center gap-6"><FileText size={12} className="text-text-tertiary shrink-0" /><dt className="sr-only">Tipus</dt><dd className="font-medium text-text-primary first-letter:uppercase">{f.tipusDocument}</dd></div>
          )}
          {f.autorOGrup && (
            <div className="flex items-center gap-6"><User size={12} className="text-text-tertiary shrink-0" /><dt className="sr-only">Autor</dt><dd className="text-text-primary">{f.autorOGrup}</dd></div>
          )}
          {f.data && (
            <div className="flex items-center gap-6"><Calendar size={12} className="text-text-tertiary shrink-0" /><dt className="sr-only">Data</dt><dd className="text-text-secondary tabular-nums">{f.data}</dd></div>
          )}
        </dl>
      )}

      {f.puntsClau.length > 0 && (
        <ul className="space-y-4 text-[12px] text-text-primary leading-relaxed list-disc pl-16">
          {f.puntsClau.map((p, i) => <li key={i}>{p}</li>)}
        </ul>
      )}

      {hasEntitats && (
        <div className="flex flex-wrap gap-6">
          {f.municipis.map((m) => (
            <span key={`m:${m.text}`} className="inline-flex items-center gap-2 max-w-full">
              <Chip
                href={m.url}
                title={m.municipi ? `Municipi de Clio: ${m.municipi.nom}` : "Cerca aquest municipi als arxius"}
                tone={m.municipi ? "bg-teal-50 text-teal-800 hover:bg-teal-100" : "bg-background text-text-secondary hover:text-text-primary"}
              >
                <Landmark size={11} className="shrink-0" /> {m.municipi?.nom ?? m.text}
              </Chip>
              {m.municipi && data?.canVincular && (
                m.municipi.vinculat ? (
                  <span className="inline-flex items-center text-teal-700 px-2" title="Ja vinculat"><Check size={12} /></span>
                ) : (
                  <button
                    type="button"
                    onClick={() => vincular(m.municipi!.id)}
                    disabled={busy === m.municipi.id}
                    className="inline-flex items-center gap-2 min-h-[24px] px-6 rounded-pill text-[10px] font-semibold text-teal-800 border border-teal-200 hover:bg-teal-50 disabled:opacity-50"
                    title={`Vincula el fitxer a ${m.municipi.nom}`}
                  >
                    {busy === m.municipi.id ? <Loader2 size={10} className="animate-spin" /> : <Link2 size={10} />} Vincular
                  </button>
                )
              )}
            </span>
          ))}
          {f.persones.map((p) => (
            <Chip
              key={`p:${p.text}`}
              href={p.url}
              title={p.persona ? `Diputat/da: ${p.persona.nom}` : undefined}
              tone={p.persona ? "bg-blue-50 text-blue-800 hover:bg-blue-100" : "bg-background text-text-secondary hover:text-text-primary"}
            >
              <User size={11} className="shrink-0" /> {p.persona?.nom ?? p.text}
            </Chip>
          ))}
          {f.organitzacions.map((o) => (
            <Chip key={`o:${o.text}`} href={o.url} tone="bg-background text-text-secondary hover:text-text-primary">
              {/^(grup|partit|psc|erc|junts|pp|vox|cup|comuns|cs)\b/i.test(o.text) ? <Users size={11} className="shrink-0" /> : <Building2 size={11} className="shrink-0" />} {o.text}
            </Chip>
          ))}
        </div>
      )}
    </section>
  );
}
