"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Link2, Loader2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { BTN_PRIMARY, BTN_SECONDARY, Field, INPUT, Modal, Segmented, Toggle } from "./controls";

interface ShareState {
  actiu: boolean;
  token: string | null;
  caduca: string | null;
  ocultaDades: boolean;
}

/** Enllaç públic de només lectura (amb caducitat) per compartir fora de Clio. */
export function ShareDialog({ organigramaId, onClose }: { organigramaId: string; onClose: () => void }) {
  const toast = useToast();
  const [state, setState] = useState<ShareState | null>(null);
  const [dies, setDies] = useState("7");
  const [ocultaDades, setOcultaDades] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`/api/organigrama/${organigramaId}/share`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No tens permís per compartir");
        return r.json();
      })
      .then((s: ShareState) => {
        setState(s);
        setOcultaDades(s.ocultaDades);
      })
      .catch((e) => {
        toast.error(e instanceof Error ? e.message : "Error");
        onClose();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organigramaId]);

  const url = state?.token ? `${window.location.origin}/share/organigrama/${state.token}` : "";

  const create = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/organigrama/${organigramaId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dies: Number(dies), ocultaDades }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "No s'ha pogut crear l'enllaç");
      setState(body);
      toast.success(state?.actiu ? "Enllaç renovat (l'anterior ja no funciona)" : "Enllaç creat");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!window.confirm("Desactivar l'enllaç? Qui el tingui ja no podrà veure l'organigrama.")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/organigrama/${organigramaId}/share`, { method: "DELETE" });
      if (!res.ok) throw new Error("No s'ha pogut desactivar");
      setState((s) => (s ? { ...s, actiu: false, token: null, caduca: null } : s));
      toast.success("Enllaç desactivat");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("No s'ha pogut copiar");
    }
  };

  return (
    <Modal
      title="Compartir amb un enllaç"
      onClose={onClose}
      width={520}
      footer={
        <>
          {state?.actiu && (
            <button type="button" className={`${BTN_SECONDARY} text-red-600 mr-auto`} onClick={revoke} disabled={busy}>
              Desactivar l&apos;enllaç
            </button>
          )}
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            Tancar
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={create} disabled={busy || !state}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}
            {state?.actiu ? "Renovar l'enllaç" : "Crear l'enllaç"}
          </button>
        </>
      }
    >
      {!state ? (
        <div className="flex justify-center py-24 text-text-tertiary">
          <Loader2 size={18} className="animate-spin" />
        </div>
      ) : (
        <div className="space-y-14">
          <p className="text-[13px] text-text-secondary">
            Qualsevol persona amb l&apos;enllaç podrà veure l&apos;organigrama (sense editar-lo) fins que caduqui. Les visites queden registrades a l&apos;auditoria.
          </p>
          {state.actiu && (
            <div className="rounded-small border border-border bg-background p-10 space-y-6">
              <div className="flex gap-6">
                <input readOnly value={url} className={`${INPUT} font-mono text-[11px]`} onFocus={(e) => e.target.select()} aria-label="Enllaç públic" />
                <button type="button" className={BTN_SECONDARY} onClick={copy} aria-label="Copiar l'enllaç">
                  {copied ? <Check size={14} className="text-green-600" /> : <Copy size={14} />}
                </button>
              </div>
              <p className="text-[11px] text-text-tertiary">
                Caduca el {new Date(state.caduca!).toLocaleString("ca-ES", { dateStyle: "long", timeStyle: "short" })}
                {state.ocultaDades ? " · sense dades de contacte" : " · amb dades de contacte"}
              </p>
            </div>
          )}
          <Field label={state.actiu ? "Durada si el renoves" : "Durada"}>
            <Segmented
              value={dies}
              onChange={setDies}
              options={[
                { value: "1", label: "1 dia" },
                { value: "7", label: "7 dies" },
                { value: "30", label: "30 dies" },
                { value: "90", label: "90 dies" },
              ]}
            />
          </Field>
          <Toggle label="Amagar email, telèfon i notes" checked={ocultaDades} onChange={setOcultaDades} />
        </div>
      )}
    </Modal>
  );
}
