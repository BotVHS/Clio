"use client";

/**
 * Pestanya "Drive orfe" de /admin: Drive d'usuaris desactivats, comparticions
 * a usuaris desactivats i enllaços públics sobre els seus nodes, amb traspàs.
 */

import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Loader2, UserX, Share2, Link2, FolderInput, RefreshCw } from "lucide-react";
import { DriveTraspasForm, formatBytes } from "./DriveTraspasForm";

interface Report {
  propietaris: Array<{
    user: { id: string; name: string; email: string };
    nodes: number; fitxers: number; paperera: number; bytes: string;
    arrels: Array<{ id: string; nom: string; tipus: string }>;
  }>;
  comparticions: Array<{
    id: string; permis: string; expiresAt: string | null;
    node: { id: string; nom: string; tipus: string };
    destinatari: { id: string; name: string; email: string };
    propietari: { id: string; name: string } | null;
  }>;
  enllacosPublics: Array<{
    id: string; permis: string; expiresAt: string | null; caducat: boolean; usos: number;
    node: { id: string; nom: string; tipus: string };
    propietari: { id: string; name: string };
  }>;
}

export function DriveOrfesPanel() {
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [obert, setObert] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/admin/drive/orfes");
    if (!res.ok) { setError("No s'ha pogut carregar l'informe"); setData(null); return; }
    setData(await res.json());
  }, []);

  useEffect(() => { load(); }, [load]);

  if (error) return <p className="text-[13px] text-red-500">{error}</p>;
  if (!data) return <div className="flex justify-center py-24"><Loader2 size={20} className="animate-spin text-text-tertiary" /></div>;

  const buit = !data.propietaris.length && !data.comparticions.length && !data.enllacosPublics.length;

  return (
    <div className="space-y-24">
      <div className="flex items-start justify-between gap-12">
        <div>
          <p className="text-section-label uppercase text-text-tertiary">DRIVE ORFE</p>
          <p className="text-[12px] text-text-tertiary mt-2">
            Fitxers d&apos;usuaris desactivats, comparticions que apunten a comptes desactivats i enllaços públics que continuen oberts.
          </p>
        </div>
        <button type="button" onClick={load} className="p-6 text-text-tertiary hover:text-text-primary" title="Actualitzar">
          <RefreshCw size={14} />
        </button>
      </div>

      {buit && <p className="text-[13px] text-text-tertiary italic">No hi ha res orfe.</p>}

      {data.propietaris.length > 0 && (
        <section className="space-y-8">
          <p className="flex items-center gap-6 text-[12px] font-semibold text-text-secondary"><UserX size={13} /> Propietaris desactivats</p>
          {data.propietaris.map((p) => (
            <Card key={p.user.id} className="space-y-8">
              <div className="flex items-center gap-12">
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-medium text-text-primary truncate">{p.user.name}</p>
                  <p className="text-[11px] text-text-tertiary truncate">
                    {p.user.email} · {p.nodes} elements · {p.fitxers} fitxers · {formatBytes(p.bytes)}
                    {p.paperera ? ` · ${p.paperera} a la paperera` : ""}
                  </p>
                </div>
                <button type="button" onClick={() => setObert(obert === p.user.id ? null : p.user.id)}
                  className="flex items-center gap-6 text-[12px] px-10 py-6 rounded-small border border-border text-text-secondary hover:text-text-primary">
                  <FolderInput size={13} /> Traspassar
                </button>
              </div>
              {p.arrels.length > 0 && (
                <p className="text-[11px] text-text-tertiary truncate">
                  Arrels: {p.arrels.map((a) => a.nom).join(", ")}
                </p>
              )}
              {obert === p.user.id && (
                <DriveTraspasForm fromUserId={p.user.id} fromName={p.user.name} onCancel={() => setObert(null)} onDone={() => setTimeout(load, 1500)} />
              )}
            </Card>
          ))}
        </section>
      )}

      {data.comparticions.length > 0 && (
        <section className="space-y-8">
          <p className="flex items-center gap-6 text-[12px] font-semibold text-text-secondary"><Share2 size={13} /> Comparticions a usuaris desactivats ({data.comparticions.length})</p>
          <Card className="divide-y divide-border">
            {data.comparticions.map((s) => (
              <div key={s.id} className="py-6 text-[12px] flex gap-8">
                <span className="flex-1 truncate text-text-primary">{s.node.nom}</span>
                <span className="text-text-tertiary truncate">→ {s.destinatari.name} · {s.permis === "ESCRIPTURA" ? "edició" : "lectura"}</span>
                {s.propietari && <span className="text-text-tertiary truncate">de {s.propietari.name}</span>}
              </div>
            ))}
          </Card>
          <p className="text-[11px] text-text-tertiary">Es resolen traspassant el Drive de l&apos;usuari desactivat (reassignar o eliminar comparticions).</p>
        </section>
      )}

      {data.enllacosPublics.length > 0 && (
        <section className="space-y-8">
          <p className="flex items-center gap-6 text-[12px] font-semibold text-text-secondary"><Link2 size={13} /> Enllaços públics d&apos;usuaris desactivats ({data.enllacosPublics.length})</p>
          <Card className="divide-y divide-border">
            {data.enllacosPublics.map((l) => (
              <div key={l.id} className="py-6 text-[12px] flex gap-8">
                <span className="flex-1 truncate text-text-primary">{l.node.nom}</span>
                <span className="text-text-tertiary">{l.permis === "NOMES_PUJADA" ? "sol·licitud" : l.permis === "ESCRIPTURA" ? "edició" : "lectura"}</span>
                <span className={l.caducat ? "text-text-tertiary" : "text-amber-600"}>{l.caducat ? "caducat" : "actiu"}</span>
                <span className="text-text-tertiary truncate">de {l.propietari.name}</span>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}
