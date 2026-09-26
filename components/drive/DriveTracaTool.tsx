"use client";

/**
 * Eina d'administració per identificar l'origen d'una filtració: es deixa anar
 * el PDF o la imatge filtrada (o s'escriu l'identificador "#XXXXXXXXXX" que es
 * llegeix a la marca d'aigua) i es mostra a qui, quan i per on es va lliurar.
 * API: POST /api/admin/drive/traca
 */

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, FileSearch, Loader2, Upload, UserRound, Link2, ShieldAlert } from "lucide-react";
import { btn, inputClass, formatFullDate } from "@/components/drive/preview/ui";

interface Resultat {
  traceId: string;
  origen: string;
  entrega: null | {
    id: string;
    createdAt: string;
    via: "DOWNLOAD" | "PREVIEW" | "ZIP" | "SHARE";
    destinatari: string | null;
    usuari: { id: string; name: string | null; email: string | null } | null;
    node: { id: string; nom: string | null; existeix: boolean };
    versionId: string | null;
    share: { id: string; tipus: string | null; createdAt: string | null; expiresAt: string | null } | null;
    userAgent: string | null;
    ipHash: string | null;
    ipCoincideix: boolean | null;
  };
}

const VIA: Record<string, string> = {
  DOWNLOAD: "Descàrrega",
  PREVIEW: "Previsualització",
  ZIP: "Descàrrega ZIP",
  SHARE: "Enllaç públic",
};

const ORIGEN: Record<string, string> = {
  metadata: "metadades",
  "hidden-text": "text ocult",
  "visible-text": "text visible",
  raw: "bytes del fitxer",
  manual: "entrada manual",
};

export function DriveTracaTool() {
  const [file, setFile] = useState<File | null>(null);
  const [traceId, setTraceId] = useState("");
  const [ip, setIp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultats, setResultats] = useState<Resultat[] | null>(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = useCallback(async () => {
    if (!file && !traceId.trim()) {
      setError("Afegeix un fitxer o escriu l'identificador de traça");
      return;
    }
    setLoading(true);
    setError(null);
    setResultats(null);
    try {
      const fd = new FormData();
      if (file) fd.append("fitxer", file);
      if (traceId.trim()) fd.append("traceId", traceId.trim());
      if (ip.trim()) fd.append("ip", ip.trim());
      const res = await fetch("/api/admin/drive/traca", { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "No s'ha pogut analitzar el fitxer");
      setResultats(data.resultats ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error inesperat");
    } finally {
      setLoading(false);
    }
  }, [file, traceId, ip]);

  return (
    <div className="max-w-[760px] mx-auto px-16 py-24">
      <Link href="/arxius" className="inline-flex items-center gap-6 text-[13px] text-text-secondary hover:text-text-primary mb-16">
        <ArrowLeft size={14} /> Arxius
      </Link>
      <h1 className="text-[22px] font-semibold text-text-primary flex items-center gap-8">
        <FileSearch size={22} className="text-brand" /> Traça de filtracions
      </h1>
      <p className="text-[13px] text-text-secondary mt-6 mb-20">
        Les còpies amb marca d&apos;aigua porten un identificador únic per destinatari. Deixa anar aquí el PDF o la
        imatge filtrada, o escriu l&apos;identificador que es llegeix a la marca (p. ex. <code>#K3J7Q2MZ4A</code>).
      </p>

      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") inputRef.current?.click(); }}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files?.[0];
          if (f) setFile(f);
        }}
        className={`border-2 border-dashed rounded-card p-24 text-center cursor-pointer transition-colors ${
          drag ? "border-brand bg-brand/5" : "border-border bg-surface hover:border-text-tertiary"
        }`}
      >
        <Upload size={24} className="mx-auto text-text-tertiary mb-8" />
        <p className="text-[13px] text-text-primary font-medium">
          {file ? file.name : "Arrossega un PDF o una imatge (PNG, JPEG, WebP)"}
        </p>
        <p className="text-[12px] text-text-tertiary mt-4">{file ? `${(file.size / 1024).toFixed(0)} KB` : "o fes clic per triar-lo"}</p>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-12 mt-16">
        <label className="text-[12px] text-text-secondary">
          Identificador (opcional)
          <input className={`${inputClass} mt-4 font-mono uppercase`} value={traceId} onChange={(e) => setTraceId(e.target.value)} placeholder="#XXXXXXXXXX" />
        </label>
        <label className="text-[12px] text-text-secondary">
          IP a verificar (opcional)
          <input className={`${inputClass} mt-4`} value={ip} onChange={(e) => setIp(e.target.value)} placeholder="83.45.12.9" />
        </label>
      </div>

      <div className="flex gap-8 mt-16">
        <button type="button" className={btn.primary} onClick={submit} disabled={loading}>
          {loading ? <Loader2 size={14} className="animate-spin" /> : <FileSearch size={14} />} Analitzar
        </button>
        {(file || traceId || resultats) && (
          <button type="button" className={btn.ghost} onClick={() => { setFile(null); setTraceId(""); setIp(""); setResultats(null); setError(null); }}>
            Netejar
          </button>
        )}
      </div>

      {error && <p className="mt-16 text-[13px] text-red-600" role="alert">{error}</p>}

      {resultats && (
        <div className="mt-24 space-y-12">
          {resultats.length === 0 && (
            <div className="bg-surface border border-border rounded-card p-16 text-[13px] text-text-secondary flex items-center gap-8">
              <ShieldAlert size={16} className="text-amber-600" />
              No s&apos;hi ha trobat cap identificador de traça (potser no és una còpia amb marca d&apos;aigua o se n&apos;han esborrat les marques).
            </div>
          )}
          {resultats.map((r) => (
            <div key={r.traceId} className="bg-surface border border-border rounded-card p-16 shadow-card">
              <div className="flex items-center justify-between gap-8 mb-8">
                <span className="font-mono text-[14px] font-semibold text-text-primary">#{r.traceId}</span>
                <span className="text-[11px] text-text-tertiary">trobat a: {ORIGEN[r.origen] ?? r.origen}</span>
              </div>
              {!r.entrega ? (
                <p className="text-[13px] text-text-secondary">Cap lliurament registrat amb aquest identificador.</p>
              ) : (
                <dl className="grid grid-cols-[120px_1fr] gap-y-6 text-[13px]">
                  <dt className="text-text-tertiary">Destinatari</dt>
                  <dd className="text-text-primary flex items-center gap-6">
                    {r.entrega.usuari ? <UserRound size={14} /> : <Link2 size={14} />}
                    {r.entrega.usuari
                      ? `${r.entrega.usuari.name ?? ""} ${r.entrega.usuari.email ? `<${r.entrega.usuari.email}>` : ""}`.trim()
                      : r.entrega.destinatari ?? "—"}
                  </dd>
                  <dt className="text-text-tertiary">Quan</dt>
                  <dd className="text-text-primary">{formatFullDate(r.entrega.createdAt)}</dd>
                  <dt className="text-text-tertiary">Per on</dt>
                  <dd className="text-text-primary">
                    {VIA[r.entrega.via] ?? r.entrega.via}
                    {r.entrega.share && ` (enllaç ${r.entrega.share.tipus ?? "esborrat"})`}
                  </dd>
                  <dt className="text-text-tertiary">Fitxer</dt>
                  <dd className="text-text-primary">
                    {r.entrega.node.existeix ? (
                      <Link className="text-brand hover:underline" href={`/arxius?obrir=${encodeURIComponent(r.entrega.node.id)}`}>
                        {r.entrega.node.nom}
                      </Link>
                    ) : (
                      <span>{r.entrega.node.nom ?? "—"} <span className="text-text-tertiary">(ja no existeix)</span></span>
                    )}
                    {r.entrega.versionId && <span className="text-text-tertiary"> · versió anterior</span>}
                  </dd>
                  <dt className="text-text-tertiary">IP</dt>
                  <dd className="text-text-primary">
                    {r.entrega.ipCoincideix === null
                      ? "Desada com a hash (escriu una IP per verificar-la)"
                      : r.entrega.ipCoincideix ? "✓ Coincideix amb la IP indicada" : "✗ No coincideix amb la IP indicada"}
                  </dd>
                  {r.entrega.userAgent && (
                    <>
                      <dt className="text-text-tertiary">Navegador</dt>
                      <dd className="text-text-secondary text-[12px] break-all">{r.entrega.userAgent}</dd>
                    </>
                  )}
                </dl>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
