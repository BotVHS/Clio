"use client";

/**
 * Entrada a l'app de camp amb l'enllaç personal (token a l'URL) + PIN de 6 xifres.
 * El primer accés demana el consentiment explícit del tractament (art. 9.2 RGPD).
 * En entrar, es substitueix l'URL (el token no queda a l'historial).
 */

import { useEffect, useRef, useState } from "react";
import { KeyRound, Lock, ShieldCheck } from "lucide-react";
import { DIAD_ETIQUETES, DIAD_RUTES, type JoResposta, type SessioResposta } from "@/lib/diad-contracte";
import { api, ErrorApi } from "./api";
import { esborraTotesLesDades, llegeixDada } from "./magatzem";
import { BotoCamp, EstatBuit } from "./ui";

type Pas = "PIN" | "CONSENTIMENT";

export function AccesPin({ token }: { token: string }) {
  const [pin, setPin] = useState("");
  const [pas, setPas] = useState<Pas>("PIN");
  const [accepta, setAccepta] = useState(false);
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState<{ titol: string; text: string } | null>(null);
  const [jaDins, setJaDins] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const tokenValid = /^[A-Za-z0-9_-]{30,64}$/.test(token);

  // Si ja hi ha una sessió oberta en aquest mòbil, s'ofereix entrar-hi directament
  useEffect(() => {
    let viu = true;
    api<JoResposta>(DIAD_RUTES.public.jo, { timeout: 8000 })
      .then((r) => viu && r.persona && setJaDins(r.persona.nom))
      .catch(() => undefined);
    return () => {
      viu = false;
    };
  }, []);

  const entra = async (consentiment?: boolean) => {
    if (!/^\d{6}$/.test(pin)) {
      setError("El PIN té 6 xifres.");
      input.current?.focus();
      return;
    }
    setEnviant(true);
    setError(null);
    try {
      const r = await api<SessioResposta>(DIAD_RUTES.public.sessio, { metode: "POST", cos: { token, pin, ...(consentiment ? { consentiment: true } : {}) } });
      // Mòbil compartit: si les dades desades són d'una altra persona, s'esborren
      const copia = await llegeixDada<{ jo: JoResposta }>("jo");
      if (copia?.jo?.persona && copia.jo.persona.nom !== r.persona.nom) await esborraTotesLesDades();
      window.location.replace("/interventor");
    } catch (e) {
      setEnviant(false);
      if (!(e instanceof ErrorApi)) return setError("No s'ha pogut entrar. Torna-ho a provar.");
      switch (e.code) {
        case "CONSENTIMENT_REQUERIT":
          setPas("CONSENTIMENT");
          return;
        case "PIN_INCORRECTE":
          setPin("");
          setError("PIN incorrecte. Comprova'l i torna-ho a provar. Després de 5 errors l'accés es bloqueja 15 minuts.");
          input.current?.focus();
          return;
        case "BLOQUEJAT":
          return setFatal({ titol: "Accés bloquejat 15 minuts", text: "S'ha escrit el PIN malament massa vegades. Espera 15 minuts o demana ajuda al teu coordinador." });
        case "ENLLAC_INVALID":
        case "NOT_FOUND":
          return setFatal({ titol: "Aquest enllaç ja no és vàlid", text: "Ha caducat o s'ha revocat. Demana'n un de nou al teu coordinador." });
        case "RATE_LIMITED":
          return setError("Massa intents des d'aquesta xarxa. Espera uns minuts i torna-ho a provar.");
        case "VALIDATION_ERROR":
          return setError("L'enllaç o el PIN no tenen el format correcte.");
        default:
          return setError(e.status === 0 ? "Sense connexió. Per entrar el primer cop cal cobertura; després podràs treballar sense." : "No s'ha pogut entrar. Torna-ho a provar d'aquí a una estona.");
      }
    }
  };

  return (
    <div className="min-h-dvh bg-background px-16 py-24">
      <main className="mx-auto flex w-full max-w-[440px] flex-col gap-20">
        <div className="flex items-center gap-10">
          <span className="rounded-small bg-brand px-8 py-4 text-[12px] font-bold uppercase tracking-[1px] text-white">Dia D</span>
          <span className="text-[15px] font-semibold text-text-primary">App d&apos;interventors i apoderats</span>
        </div>

        {!tokenValid || fatal ? (
          <EstatBuit icona={Lock} titol={fatal?.titol ?? "Enllaç incomplet"} text={fatal?.text ?? "L'enllaç no és complet. Obre'l directament des del missatge que t'han enviat, sense retallar-lo."} />
        ) : pas === "PIN" ? (
          <form method="post"
            className="flex flex-col gap-16 rounded-card border border-border bg-surface p-20 shadow-card"
            onSubmit={(e) => {
              e.preventDefault();
              void entra();
            }}
          >
            <div className="flex items-center gap-10">
              <KeyRound size={24} className="text-brand" aria-hidden="true" />
              <h1 className="text-[22px] font-bold text-text-primary">Escriu el teu PIN</h1>
            </div>
            <p className="text-[15px] text-text-secondary">És el codi de 6 xifres que t&apos;ha donat la coordinació per un altre canal (no és al mateix missatge que l&apos;enllaç).</p>
            <label htmlFor="pin" className="text-[14px] font-semibold text-text-primary">
              PIN
            </label>
            <input
              ref={input}
              id="pin"
              name="pin"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              aria-invalid={!!error}
              aria-describedby={error ? "pin-error" : undefined}
              className="h-[64px] w-full rounded-small border-2 border-text-secondary/50 bg-surface text-center font-mono text-[30px] font-bold tracking-[12px] text-text-primary focus:border-brand focus:outline-none"
            />
            {error && (
              <p id="pin-error" role="alert" className="text-[14px] font-medium text-red-700">
                {error}
              </p>
            )}
            <BotoCamp type="submit" ample carregant={enviant} disabled={pin.length !== 6}>
              Entra
            </BotoCamp>
            {jaDins && (
              <a href="/interventor" className="text-center text-[14px] font-semibold text-brand underline underline-offset-2">
                Ja tens la sessió oberta com a {jaDins}: continua
              </a>
            )}
          </form>
        ) : (
          <form method="post"
            className="flex flex-col gap-14 rounded-card border border-border bg-surface p-20 shadow-card"
            onSubmit={(e) => {
              e.preventDefault();
              if (accepta) void entra(true);
            }}
          >
            <div className="flex items-center gap-10">
              <ShieldCheck size={24} className="text-brand" aria-hidden="true" />
              <h1 className="text-[22px] font-bold text-text-primary">Les teves dades</h1>
            </div>
            <TextConsentiment />
            <label className="flex min-h-[56px] cursor-pointer items-start gap-12 rounded-small border-2 border-text-secondary/40 p-12">
              <input type="checkbox" checked={accepta} onChange={(e) => setAccepta(e.target.checked)} className="mt-2 h-[24px] w-[24px] shrink-0 accent-[#0f4c81]" />
              <span className="text-[15px] font-medium text-text-primary">Hi estic d&apos;acord i consento expressament aquest tractament de les meves dades.</span>
            </label>
            {error && (
              <p role="alert" className="text-[14px] font-medium text-red-700">
                {error}
              </p>
            )}
            <BotoCamp type="submit" ample carregant={enviant} disabled={!accepta}>
              Accepto i entro
            </BotoCamp>
            <BotoCamp variant="fantasma" mida="lg" onClick={() => setPas("PIN")}>
              Torna
            </BotoCamp>
          </form>
        )}

        {pas === "PIN" && tokenValid && !fatal && (
          <details className="rounded-card border border-border bg-surface p-16 text-[14px] text-text-secondary">
            <summary className="min-h-[32px] cursor-pointer font-semibold text-text-primary">Com tractem les teves dades</summary>
            <div className="mt-8">
              <TextConsentiment />
            </div>
          </details>
        )}
        <p className="text-center text-[12px] text-text-secondary">No comparteixis aquest enllaç ni el PIN: són personals.</p>
      </main>
    </div>
  );
}

function TextConsentiment() {
  return (
    <div className="flex flex-col gap-8 text-[14px] leading-relaxed text-text-primary">
      <p>
        Fer d&apos;{DIAD_ETIQUETES.rol.INTERVENTOR.toLowerCase()} o d&apos;{DIAD_ETIQUETES.rol.APODERAT.toLowerCase()} d&apos;una candidatura revela una opinió política: és una categoria especial de dades (art. 9 del RGPD). Per això et demanem el
        consentiment explícit.
      </p>
      <ul className="list-disc pl-18">
        <li>Només fem servir el teu nom, el DNI i el telèfon per acreditar-te davant la Junta Electoral i per coordinar la jornada electoral.</li>
        <li>L&apos;app no registra mai dades de votants: ni noms, ni números del cens, ni fotos de persones votant.</li>
        <li>No et geolocalitzem: el check-in només comprova, si ho permets, si ets a prop del col·legi, i no en desa la ubicació.</li>
        <li>Les dades es conserven fins que acabin els terminis de reclamació de les eleccions i després s&apos;esborren.</li>
        <li>Pots exercir els drets d&apos;accés, rectificació, supressió i oposició adreçant-te a la coordinació, i retirar el consentiment quan vulguis.</li>
      </ul>
    </div>
  );
}
