"use client";

/**
 * Diàleg «Nova moció»: títol, idea/objectiu, tipus, ple vinculat (opcional),
 * data del ple i tema; opcionalment, partir d'una moció de l'arxiu.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Gavel, X } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, Field, IconButton, Modal, SearchInput, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { dataCurta } from "@/components/municipi/preparacio/ui";
import { errorText, usePreparacions } from "@/components/municipi/preparacio/usePreparacio";
import { TIPUS_MOCIO, TIPUS_MOCIO_LABEL, type MocioArxiu, type TipusMocio } from "@/lib/municipi-coneixement-api";
import { useMocionsArxiu } from "@/components/municipi/coneixement/useConeixement";
import { ResultatXip } from "@/components/municipi/coneixement/ui";
import { useCreaMocio } from "./useMocions";

export function NovaMocioModal({ open, onClose, preparacioId: prepInicial }: { open: boolean; onClose: () => void; preparacioId?: string | null }) {
  const { basePath, can } = useMunicipi();
  const router = useRouter();
  const toast = useToast();
  const crea = useCreaMocio();
  const preps = usePreparacions();
  const [titol, setTitol] = useState("");
  const [objectiu, setObjectiu] = useState("");
  const [tipus, setTipus] = useState<TipusMocio>("ORDINARIA");
  const [preparacioId, setPreparacioId] = useState(prepInicial ?? "");
  const [dataPle, setDataPle] = useState("");
  const [tema, setTema] = useState("");
  const [base, setBase] = useState<MocioArxiu | null>(null);
  const [cercaArxiu, setCercaArxiu] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const oberts = (preps.data ?? []).filter((p) => p.estat !== "TANCAT");

  useEffect(() => {
    if (!open) return;
    setPreparacioId(prepInicial ?? "");
    const p = prepInicial ? preps.data?.find((x) => x.id === prepInicial) : undefined;
    if (p?.dataPle) setDataPle(p.dataPle.slice(0, 10));
    // Només en obrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prepInicial]);

  const triaPrep = (id: string) => {
    setPreparacioId(id);
    const p = preps.data?.find((x) => x.id === id);
    if (p?.dataPle) setDataPle(p.dataPle.slice(0, 10));
  };

  const tanca = () => {
    if (crea.isPending) return;
    setError(null);
    onClose();
  };

  const envia = (e: React.FormEvent) => {
    e.preventDefault();
    const t = titol.trim() || base?.titol || "";
    if (!t) return setError("Escriu un títol provisional (el podràs canviar).");
    setError(null);
    crea.mutate(
      {
        titol: t,
        objectiu: objectiu.trim() || null,
        tipus,
        preparacioId: preparacioId || null,
        dataPle: dataPle || null,
        tema: tema.trim() || base?.tema || null,
        desDeMocioArxiuId: base?.id ?? null,
        contextMocioIds: base ? [base.id] : undefined,
      },
      {
        onSuccess: (m) => {
          toast.success("Moció creada");
          setTitol("");
          setObjectiu("");
          setTema("");
          setBase(null);
          onClose();
          router.push(`${basePath}/preparacio/mocions/${encodeURIComponent(m.id)}`);
        },
        onError: (err) => setError(errorText(err)),
      }
    );
  };

  return (
    <Modal open={open} onClose={tanca} title="Nova moció" subtitle="Comença per la idea: després hi afegiràs context i la IA t'ajudarà a redactar-la i analitzar-la." width={620}>
      <form onSubmit={envia} className="space-y-12" noValidate>
        <Field label="Títol provisional">
          <input value={titol} onChange={(e) => setTitol(e.target.value)} maxLength={300} autoFocus className={controlCls} placeholder={base?.titol ?? "P. ex. Per un pla de xoc contra l'ocupació il·legal"} />
        </Field>
        <Field label="Idea i objectiu polític" hint="Què vols aconseguir i per què ara. Com més concret, millor redactarà la IA.">
          <textarea value={objectiu} onChange={(e) => setObjectiu(e.target.value)} rows={4} maxLength={5000} className={`${textareaCls} resize-y`} />
        </Field>
        <div className="grid gap-10 sm:grid-cols-2">
          <Field label="Tipus">
            <select value={tipus} onChange={(e) => setTipus(e.target.value as TipusMocio)} className={controlCls}>
              {TIPUS_MOCIO.map((t) => (
                <option key={t} value={t}>
                  {TIPUS_MOCIO_LABEL[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tema">
            <input value={tema} onChange={(e) => setTema(e.target.value)} maxLength={80} className={controlCls} placeholder="P. ex. Seguretat" />
          </Field>
          <Field label="Ple en preparació" hint="Opcional: la vincula al dossier del ple">
            <select value={preparacioId} onChange={(e) => triaPrep(e.target.value)} className={controlCls} disabled={preps.isLoading}>
              <option value="">Cap</option>
              {oberts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.titol}
                  {p.dataPle ? ` (${dataCurta(p.dataPle)})` : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Data del ple" hint="Serveix per calcular la data límit de registre">
            <input type="date" value={dataPle} onChange={(e) => setDataPle(e.target.value)} className={controlCls} />
          </Field>
        </div>

        {can("coneixement") && (
          <div className="rounded-small border border-border bg-background/60 p-10">
            {base ? (
              <div className="flex items-start gap-8">
                <Gavel size={14} className="text-brand mt-2 shrink-0" aria-hidden />
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] text-text-secondary">Partirà del text de:</p>
                  <p className="text-[13px] font-semibold text-text-primary break-words">{base.titol}</p>
                  <p className="text-[11px] text-text-tertiary">{base.presentant}</p>
                </div>
                <IconButton label="No partir de cap moció" size={32} onClick={() => setBase(null)}>
                  <X size={14} />
                </IconButton>
              </div>
            ) : cercaArxiu ? (
              <CercaArxiu onTria={(m) => {
                setBase(m);
                setCercaArxiu(false);
              }} onTanca={() => setCercaArxiu(false)} />
            ) : (
              <button
                type="button"
                onClick={() => setCercaArxiu(true)}
                className="w-full flex items-center gap-8 min-h-[36px] text-left text-[12px] font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-small"
              >
                <Gavel size={13} aria-hidden /> Partir d&apos;una moció de l&apos;arxiu (plantilla del partit, d&apos;un altre municipi…)
              </button>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="text-[12px] text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 pt-4">
          <ActionButton variant="secondary" onClick={tanca}>
            Cancel·la
          </ActionButton>
          <ActionButton type="submit" loading={crea.isPending}>
            Crea la moció
          </ActionButton>
        </div>
      </form>
    </Modal>
  );
}

function CercaArxiu({ onTria, onTanca }: { onTria: (m: MocioArxiu) => void; onTanca: () => void }) {
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setQd(q), 300);
    return () => window.clearTimeout(t);
  }, [q]);
  const r = useMocionsArxiu({ q: qd || undefined });
  const items = r.data?.items.slice(0, 8) ?? [];
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-6">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca a l'arxiu de mocions" aria-label="Cerca a l'arxiu de mocions" wrapperClassName="flex-1" autoFocus />
        <IconButton label="Tanca la cerca" size={32} onClick={onTanca}>
          <X size={14} />
        </IconButton>
      </div>
      {r.isLoading ? (
        <p className="text-[12px] text-text-tertiary px-4 py-6">Cercant…</p>
      ) : items.length === 0 ? (
        <p className="text-[12px] text-text-tertiary px-4 py-6">{qd ? "Cap moció coincideix." : "L'arxiu és buit."}</p>
      ) : (
        <ul className="max-h-[240px] overflow-y-auto divide-y divide-border rounded-small border border-border bg-surface">
          {items.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => onTria(m)} className="w-full flex items-start gap-8 px-10 py-8 text-left hover:bg-brand-light/50 focus-visible:outline-none focus-visible:bg-brand-light">
                <span className="flex-1 min-w-0">
                  <span className="block text-[12px] font-semibold text-text-primary">{m.titol}</span>
                  <span className="block text-[11px] text-text-tertiary">
                    {m.presentant}
                    {m.municipiOrigen ? ` · ${m.municipiOrigen}` : ""}
                    {m.dataPle ? ` · ${dataCurta(m.dataPle)}` : ""}
                  </span>
                </span>
                <ResultatXip resultat={m.resultat} size="xs" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
