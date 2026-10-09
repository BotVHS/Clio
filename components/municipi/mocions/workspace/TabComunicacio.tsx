"use client";

/**
 * Pestanya «Comunicació»: nota de premsa i peces per a xarxes, cadascuna amb
 * botó de copiar i comptador de caràcters (límit de 280 per a X).
 */

import { AtSign, Facebook, Instagram, Megaphone, MessageCircle, Newspaper, Send } from "lucide-react";
import { EmptyState } from "@/components/municipi/tauler/ui";
import { BotoCopia, Seccio } from "@/components/municipi/decrets/detall/comu";
import { tempsRelatiu } from "@/components/municipi/preparacio/ui";
import type { ComunicacioMocio } from "@/lib/municipi-mocions-api";
import { BotoIA, useMocioCtx } from "./context";

type Canal = ComunicacioMocio["xarxes"][number]["canal"];
const CANAL: Record<Canal, { label: string; icon: typeof AtSign; limit: number | null }> = {
  X: { label: "X (Twitter)", icon: AtSign, limit: 280 },
  INSTAGRAM: { label: "Instagram", icon: Instagram, limit: 2200 },
  FACEBOOK: { label: "Facebook", icon: Facebook, limit: null },
  WHATSAPP: { label: "WhatsApp", icon: MessageCircle, limit: null },
  TELEGRAM: { label: "Telegram", icon: Send, limit: 4096 },
};

/** Comptador de caràcters: X compta els caràcters «visibles» (aprox. amb Array.from) */
function Comptador({ text, limit }: { text: string; limit: number | null }) {
  const n = Array.from(text).length;
  const passa = limit != null && n > limit;
  return (
    <span className={`text-[11px] tabular-nums ${passa ? "font-semibold text-rose-700" : "text-text-tertiary"}`} aria-live="polite">
      {n.toLocaleString("ca-ES")}
      {limit != null ? ` / ${limit.toLocaleString("ca-ES")}` : ""} caràcters{passa ? " · massa llarg" : ""}
    </span>
  );
}

export function TabComunicacio() {
  const { m } = useMocioCtx();
  const c = m.comunicacio;
  if (!c) {
    return (
      <div className="rounded-card border border-border bg-surface shadow-card">
        <EmptyState
          icon={<Megaphone size={20} />}
          title="Encara no hi ha materials de comunicació"
          text="Nota de premsa, posts per a X, Instagram i Facebook, i un missatge de WhatsApp per difondre la moció."
          action={<BotoIA operacio="COMUNICACIO" label="Prepara la comunicació" variant="primary" />}
        />
      </div>
    );
  }
  const nota = `${c.notaPremsa.titular}\n\n${c.notaPremsa.subtitol}\n\n${c.notaPremsa.cos}`;
  return (
    <div className="space-y-16">
      <div className="flex flex-wrap items-center gap-8">
        {c.eslogan && (
          <p className="flex-1 min-w-[200px] text-[15px] font-bold text-brand">
            «{c.eslogan}» <BotoCopia text={c.eslogan} label="Copia l'eslògan" size={28} className="align-middle" />
          </p>
        )}
        <span className="text-[11px] text-text-tertiary">Generada {tempsRelatiu(m.comunicacioAt)}</span>
        <BotoIA operacio="COMUNICACIO" label="Torna a generar" size="sm" />
      </div>

      <div className="grid gap-16 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
        <Seccio id="comunicacio-nota" titol="Nota de premsa" icon={<Newspaper size={14} />} dreta={<BotoCopia text={nota} label="Copia la nota de premsa sencera" />}>
          <article className="space-y-8">
            <div className="flex items-start gap-6">
              <h4 className="flex-1 text-[18px] font-bold leading-snug text-text-primary">{c.notaPremsa.titular}</h4>
              <BotoCopia text={c.notaPremsa.titular} label="Copia el titular" size={28} />
            </div>
            <p className="text-[14px] font-medium leading-relaxed text-text-secondary">{c.notaPremsa.subtitol}</p>
            <div className="text-[13px] leading-[1.7] text-text-primary whitespace-pre-wrap">{c.notaPremsa.cos}</div>
            <p className="pt-6 border-t border-border">
              <Comptador text={nota} limit={null} />
            </p>
          </article>
        </Seccio>

        <div className="space-y-12 min-w-0">
          {c.xarxes.map((x, i) => {
            const info = CANAL[x.canal];
            const Icona = info.icon;
            return (
              <section key={`${x.canal}-${i}`} aria-label={info.label} className="rounded-card border border-border bg-surface shadow-card p-12">
                <div className="flex items-center gap-8">
                  <span className="w-[26px] h-[26px] rounded-small bg-background border border-border flex items-center justify-center" aria-hidden>
                    <Icona size={13} className="text-text-secondary" />
                  </span>
                  <h4 className="flex-1 text-[13px] font-semibold text-text-primary">{info.label}</h4>
                  <BotoCopia text={x.text} label={`Copia el text per a ${info.label}`} />
                </div>
                <p className="mt-8 text-[13px] leading-relaxed text-text-primary whitespace-pre-wrap break-words">{x.text}</p>
                <p className="mt-6">
                  <Comptador text={x.text} limit={info.limit} />
                </p>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
