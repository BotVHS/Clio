"use client";

// Vistes públiques del kit de premsa i de l'embargament d'un enllaç (vegeu
// lib/drive-embargo.ts). Sense login.

import { useEffect, useState, type ReactNode } from "react";
import { Clock, Mail, Newspaper, Lock } from "lucide-react";
import { formatRestant, MITJA_MAX } from "@/lib/drive-comunicat-core";

function formatData(iso: string): string {
  return new Date(iso).toLocaleString("ca-ES", { dateStyle: "long", timeStyle: "short" });
}

/** Pàgina "embargat fins a …" amb compte enrere; es recarrega sola quan s'obre. */
export function EmbargoedShare({ actiuDes }: { actiuDes: string }) {
  const [now, setNow] = useState(() => Date.now());
  const target = new Date(actiuDes).getTime();

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    // Marge d'un segon: el servidor decideix amb el seu rellotge
    if (now >= target + 1000) window.location.reload();
  }, [now, target]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-16">
      <div className="w-full max-w-[440px] bg-surface border border-border rounded-card shadow-card-md p-24 text-center">
        <div className="inline-flex p-12 bg-amber-50 text-amber-700 rounded-card mb-12">
          <Lock size={22} />
        </div>
        <h1 className="text-[17px] font-semibold text-text-primary">Contingut embargat</h1>
        <p className="text-[13px] text-text-secondary mt-6">
          Aquest contingut estarà disponible el <strong className="text-text-primary">{formatData(actiuDes)}</strong>.
        </p>
        <p className="mt-16 inline-flex items-center gap-6 px-12 py-6 rounded-pill bg-amber-50 border border-amber-200 text-amber-800 text-[14px] font-mono tabular-nums" aria-live="polite">
          <Clock size={14} /> {formatRestant(target, now)}
        </p>
      </div>
    </div>
  );
}

export interface PressKitInfo {
  nomOrganitzacio: string;
  logoUrl: string | null;
  contacte: string | null;
  contacteEmail: string | null;
  comunicat: { nom: string; text: string | null; publicatAt: string | null } | null;
}

/**
 * Portada del kit de premsa: logo, comunicat, contacte i (si cal) formulari
 * "Mitjà" abans de mostrar els fitxers (`children`).
 */
export function PressKitLanding({ token, info, children }: { token: string; info: PressKitInfo; children: ReactNode }) {
  const [estat, setEstat] = useState<{ requerit: boolean; mitja: string | null } | null>(null);
  const [mitja, setMitja] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/share/${encodeURIComponent(token)}/mitja`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { requerit: false, mitja: null }))
      .then((d) => setEstat({ requerit: !!d.requerit, mitja: d.mitja ?? null }))
      .catch(() => setEstat({ requerit: false, mitja: null }));
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/share/${encodeURIComponent(token)}/mitja`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mitja }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error || "No s'ha pogut desar");
      setEstat({ requerit: true, mitja: d.mitja });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const blocked = !estat || (estat.requerit && !estat.mitja);

  return (
    <div className="bg-background">
      <section className="bg-surface border-b border-border">
        <div className="max-w-5xl mx-auto px-16 sm:px-24 py-24 sm:py-32">
          <div className="flex items-center gap-12">
            {info.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={info.logoUrl} alt={info.nomOrganitzacio} className="h-[40px] w-auto object-contain" />
            ) : (
              <span className="w-[40px] h-[40px] rounded-small bg-brand text-white flex items-center justify-center" aria-hidden>
                <Newspaper size={20} />
              </span>
            )}
            <div>
              <p className="text-[11px] uppercase tracking-[0.7px] text-text-tertiary">Sala de premsa</p>
              <h1 className="text-[18px] font-semibold text-text-primary">{info.nomOrganitzacio}</h1>
            </div>
          </div>

          {info.comunicat && (
            <article className="mt-20">
              <h2 className="text-[16px] font-semibold text-text-primary">{info.comunicat.nom.replace(/\.[^.]+$/, "")}</h2>
              {info.comunicat.publicatAt && (
                <p className="text-[12px] text-text-tertiary mt-2">{formatData(info.comunicat.publicatAt)}</p>
              )}
              {info.comunicat.text && (
                <div className="mt-12 text-[14px] leading-relaxed text-text-secondary whitespace-pre-wrap max-h-[480px] overflow-auto">
                  {info.comunicat.text}
                </div>
              )}
            </article>
          )}

          {(info.contacte || info.contacteEmail) && (
            <p className="mt-16 flex items-center gap-6 text-[13px] text-text-secondary flex-wrap">
              <Mail size={14} className="text-text-tertiary" /> Contacte de premsa:
              {info.contacte && <span className="font-medium text-text-primary">{info.contacte}</span>}
              {info.contacteEmail && (
                <a className="text-brand hover:underline" href={`mailto:${info.contacteEmail}`}>{info.contacteEmail}</a>
              )}
            </p>
          )}

          {estat?.requerit && (
            estat.mitja ? (
              <p className="mt-16 text-[12px] text-text-tertiary">Descarregant com a <strong className="text-text-secondary">{estat.mitja}</strong></p>
            ) : (
              <form onSubmit={submit} className="mt-20 max-w-[420px] space-y-8">
                <label htmlFor="kit-mitja" className="block text-[13px] font-medium text-text-primary">
                  Mitjà de comunicació <span className="text-red-600">*</span>
                </label>
                <div className="flex gap-8">
                  <input
                    id="kit-mitja"
                    required
                    minLength={2}
                    maxLength={MITJA_MAX}
                    value={mitja}
                    onChange={(e) => setMitja(e.target.value)}
                    placeholder="Nom del mitjà"
                    className="flex-1 min-w-0 h-[36px] px-10 rounded-small border border-border bg-surface text-[13px] focus:outline-none focus:border-brand"
                  />
                  <button
                    type="submit"
                    disabled={saving || mitja.trim().length < 2}
                    className="h-[36px] px-14 rounded-small bg-brand text-white text-[13px] font-medium disabled:opacity-50"
                  >
                    Continuar
                  </button>
                </div>
                {error && <p className="text-[12px] text-red-600">{error}</p>}
                <p className="text-[11px] text-text-tertiary">Cal indicar el mitjà per accedir als materials.</p>
              </form>
            )
          )}
        </div>
      </section>
      {!blocked && children}
    </div>
  );
}
