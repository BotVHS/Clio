"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useComissions, useCreateIntervencio, useIntervencio, useUpdateIntervencio } from "@/lib/hooks";
import { Input } from "@/components/ui/Input";
import { TextArea } from "@/components/ui/TextArea";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { AutocompleteInput } from "@/components/ui/AutocompleteInput";
import { useToast } from "@/components/ui/Toast";
import { Star, X, ArrowLeft, ArrowRight, Check } from "lucide-react";

const STORAGE_KEY = "clio-draft-v3";

const tipusOptions = [
  { value: "PREGUNTA_GOVERN", label: "Pregunta al Govern" },
  { value: "RESPOSTA_GOVERN", label: "Resposta del Govern" },
  { value: "DEFENSA_PROPOSICIO", label: "Defensa de proposició" },
  { value: "POSICIONAMENT", label: "Posicionament" },
  { value: "COMPAREIXENCA_EXPOSICIO", label: "Compareixença" },
  { value: "SESSIO_INFORMATIVA", label: "Sessió informativa" },
  { value: "PROPOSTA_RESOLUCIO", label: "Proposta de resolució" },
  { value: "DEBAT_GENERAL", label: "Debat general" },
];

interface FormData {
  comissioId: string;
  data: string;
  tipusSessio: string;
  tipusIntervencio: string;
  politic: string;
  paginesPDF: string;
  textComplet: string;
  resum: string;
  temesPrincipals: string[];
  tags: string[];
  linkVideo: string;
  valoracio: number | null;
  notesPrivades: string;
}

const emptyForm: FormData = {
  comissioId: "",
  data: new Date().toISOString().split("T")[0],
  tipusSessio: "",
  tipusIntervencio: "PREGUNTA_GOVERN",
  politic: "",
  paginesPDF: "",
  textComplet: "",
  resum: "",
  temesPrincipals: [],
  tags: [],
  linkVideo: "",
  valoracio: null,
  notesPrivades: "",
};

function RequiredMark() {
  return <span className="text-red-400 ml-[2px]">*</span>;
}

export default function NovaIntervencioPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  const isEditing = !!editId;
  const { success: toastSuccess, error: toastError } = useToast();

  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormData>(emptyForm);
  const [tagInput, setTagInput] = useState("");
  const [temaInput, setTemaInput] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const { data: comissions } = useComissions();
  const createIntervencio = useCreateIntervencio();
  const updateIntervencio = useUpdateIntervencio(editId || "");
  const { data: existing } = useIntervencio(editId || "");

  useEffect(() => {
    if (isEditing) return;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setForm(JSON.parse(saved));
    } catch {}
  }, [isEditing]);

  useEffect(() => {
    if (existing && isEditing) {
      setForm({
        comissioId: existing.comissioId || "",
        data: new Date(existing.data).toISOString().split("T")[0],
        tipusSessio: existing.tipusSessio || "",
        tipusIntervencio: existing.tipusIntervencio,
        politic: existing.politic,
        paginesPDF: existing.paginesPDF || "",
        textComplet: existing.textComplet || "",
        resum: existing.resum || "",
        temesPrincipals: existing.temesPrincipals || [],
        tags: existing.tags || [],
        linkVideo: existing.linkVideo || "",
        valoracio: existing.valoracio || null,
        notesPrivades: existing.notesPrivades || "",
      });
    }
  }, [existing, isEditing]);

  const saveDraft = useCallback(() => {
    if (isEditing) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(form)); } catch {}
  }, [form, isEditing]);

  useEffect(() => { saveDraft(); }, [saveDraft]);

  const updateField = <K extends keyof FormData>(key: K, value: FormData[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => { const n = { ...prev }; delete n[key]; return n; });
  };

  const addTag = (tag: string) => {
    const t = tag.trim().toLowerCase();
    if (t && !form.tags.includes(t)) updateField("tags", [...form.tags, t]);
    setTagInput("");
  };

  const addTema = (tema: string) => {
    const t = tema.trim();
    if (t && !form.temesPrincipals.includes(t)) updateField("temesPrincipals", [...form.temesPrincipals, t]);
    setTemaInput("");
  };

  const validateStep1 = () => {
    const errs: Record<string, string> = {};
    if (!form.politic) errs.politic = "Obligatori";
    if (!form.data) errs.data = "Obligatori";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const goNext = () => { if (step === 1 && !validateStep1()) return; setStep(step + 1); };
  const goBack = () => setStep(step - 1);

  async function handleSubmit() {
    setSubmitError(null);
    const payload = {
      ...form,
      data: new Date(form.data).toISOString(),
      tipusSessio: form.tipusSessio || null,
      comissioId: form.comissioId || null,
      valoracio: form.valoracio,
      linkVideo: form.linkVideo || null,
      notesPrivades: form.notesPrivades || null,
      paginesPDF: form.paginesPDF || null,
      textComplet: form.textComplet || null,
      resum: form.resum || null,
    };
    try {
      if (isEditing) {
        await updateIntervencio.mutateAsync(payload);
        toastSuccess("Intervenció actualitzada correctament");
      } else {
        await createIntervencio.mutateAsync(payload);
        toastSuccess("Intervenció creada correctament");
      }
      localStorage.removeItem(STORAGE_KEY);
      router.push("/");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error desant la intervenció. Torna-ho a provar.";
      setSubmitError(msg);
      toastError(msg);
    }
  }

  const selectedComissio = comissions?.find((c) => c.id === form.comissioId);
  const isPending = createIntervencio.isPending || updateIntervencio.isPending;

  return (
    <div className="space-y-24">
      <h1 className="text-page-title">{isEditing ? "Editar" : "Nova"} intervenció</h1>

      {/* Progress */}
      <div className="flex gap-4">
        {[1, 2, 3].map((s) => (
          <div key={s} className={`h-[3px] flex-1 rounded-full transition-colors ${s <= step ? "bg-text-primary" : "bg-border"}`} />
        ))}
      </div>
      <div className="flex justify-between">
        {["Qui i quan", "Contingut", "Valoració"].map((label, i) => (
          <span key={label} className={`text-[11px] font-medium ${i + 1 === step ? "text-text-primary" : "text-text-tertiary"}`}>{label}</span>
        ))}
      </div>

      {/* Step 1 */}
      {step === 1 && (
        <div className="space-y-16">
          {/* Comissió */}
          <div className="flex flex-col gap-4">
            <label className="text-section-label uppercase text-text-tertiary">Comissió</label>
            <div className="flex flex-wrap gap-8">
              <button type="button" onClick={() => updateField("comissioId", "")}
                className={`px-12 py-4 rounded-pill text-[13px] border transition-colors ${!form.comissioId ? "bg-text-primary text-white border-text-primary" : "border-border text-text-secondary"}`}>
                Ple
              </button>
              {comissions?.map((c) => (
                <button key={c.id} type="button" onClick={() => updateField("comissioId", c.id)}
                  className={`px-12 py-4 rounded-pill text-[13px] font-medium border transition-colors ${form.comissioId === c.id ? "border-current" : "border-border text-text-secondary"}`}
                  style={form.comissioId === c.id ? { color: c.color, borderColor: c.color, backgroundColor: `${c.color}10` } : undefined}>
                  {c.nom}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <label className="text-section-label uppercase text-text-tertiary">
              Data<RequiredMark />
            </label>
            <Input type="date" value={form.data} onChange={(e) => updateField("data", e.target.value)} error={errors.data} />
          </div>

          {/* Tipus */}
          <div className="flex flex-col gap-4">
            <label className="text-section-label uppercase text-text-tertiary">Tipus d&apos;intervenció</label>
            <select value={form.tipusIntervencio} onChange={(e) => updateField("tipusIntervencio", e.target.value)}
              className="w-full px-12 py-8 bg-surface border border-border rounded-small text-[14px] outline-none focus:border-text-primary">
              {tipusOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-4">
            <label className="text-section-label uppercase text-text-tertiary">
              Polític/a<RequiredMark />
            </label>
            <AutocompleteInput value={form.politic} onChange={(v) => updateField("politic", v)}
              placeholder="Nom complet..." field="politic" error={errors.politic} />
          </div>

          <Input label="Pàgines PDF" value={form.paginesPDF}
            onChange={(e) => updateField("paginesPDF", e.target.value)} placeholder="ex. 6-8" />
        </div>
      )}

      {/* Step 2 */}
      {step === 2 && (
        <div className="space-y-16">
          <TextArea label="Text complet" value={form.textComplet}
            onChange={(e) => updateField("textComplet", e.target.value)}
            placeholder="Text íntegre de la intervenció..." rows={8} className="min-h-[200px]" />

          <TextArea label="Resum" value={form.resum}
            onChange={(e) => updateField("resum", e.target.value)} placeholder="Resum breu del contingut..." rows={3} />

          {/* Temes principals */}
          <div className="flex flex-col gap-4">
            <label className="text-section-label uppercase text-text-tertiary">Temes principals</label>
            <div className="flex flex-wrap gap-4 mb-4">
              {form.temesPrincipals.map((tema) => (
                <span key={tema} className="inline-flex items-center gap-4 px-8 py-4 bg-background border border-border rounded-pill text-[12px]">
                  {tema}
                  <button type="button" onClick={() => updateField("temesPrincipals", form.temesPrincipals.filter((t) => t !== tema))}
                    className="text-text-tertiary hover:text-text-primary">
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
            <input value={temaInput} onChange={(e) => setTemaInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTema(temaInput); } }}
              placeholder="Afegir tema i prémer Enter..."
              className="w-full px-12 py-8 bg-surface border border-border rounded-small text-[14px] outline-none focus:border-text-primary" />
          </div>

          {/* Tags */}
          <div className="flex flex-col gap-4">
            <label className="text-section-label uppercase text-text-tertiary">Tags</label>
            <div className="flex flex-wrap gap-4 mb-4">
              {form.tags.map((tag) => (
                <span key={tag} className="inline-flex items-center gap-4 px-8 py-4 bg-background border border-border rounded-pill text-[12px]">
                  {tag}
                  <button type="button" onClick={() => updateField("tags", form.tags.filter((t) => t !== tag))}
                    className="text-text-tertiary hover:text-text-primary">
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
            <input value={tagInput} onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(tagInput); } }}
              placeholder="Afegir tag i prémer Enter..."
              className="w-full px-12 py-8 bg-surface border border-border rounded-small text-[14px] outline-none focus:border-text-primary" />
          </div>

          <Input label="Link vídeo" type="url" value={form.linkVideo}
            onChange={(e) => updateField("linkVideo", e.target.value)} placeholder="https://..." />
        </div>
      )}

      {/* Step 3 */}
      {step === 3 && (
        <div className="space-y-16">
          <div className="flex flex-col gap-4">
            <label className="text-section-label uppercase text-text-tertiary">Valoració</label>
            <div className="flex gap-8">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" onClick={() => updateField("valoracio", form.valoracio === n ? null : n)} className="p-4">
                  <Star size={24} className={form.valoracio !== null && n <= form.valoracio ? "text-text-primary fill-text-primary" : "text-border"} />
                </button>
              ))}
            </div>
          </div>

          <TextArea label="Notes privades" value={form.notesPrivades}
            onChange={(e) => updateField("notesPrivades", e.target.value)}
            placeholder="Notes internes, no visibles públicament..." rows={3} />

          {selectedComissio && (
            <div className="p-16 bg-background rounded-card space-y-8">
              <p className="text-section-label uppercase text-text-tertiary">RESUM</p>
              <div className="flex items-center gap-8">
                <Badge label={selectedComissio.nom} color={selectedComissio.color} size="sm" />
                <span className="text-[12px] text-text-tertiary">{form.data}</span>
              </div>
              <p className="text-[14px] font-medium">{form.politic}</p>
              {form.temesPrincipals.length > 0 && (
                <div className="flex flex-wrap gap-4">
                  {form.temesPrincipals.map((t) => (
                    <Badge key={t} label={t} size="sm" />
                  ))}
                </div>
              )}
            </div>
          )}

          {submitError && (
            <p className="text-[13px] text-red-500 text-center p-12 bg-red-50 rounded-card border border-red-100">
              {submitError}
            </p>
          )}
        </div>
      )}

      {/* Nav */}
      <div className="flex justify-between pt-8">
        {step > 1 ? (
          <Button variant="ghost" onClick={goBack} size="sm"><ArrowLeft size={14} /> Anterior</Button>
        ) : <div />}
        {step < 3 ? (
          <Button onClick={goNext} size="sm">Següent <ArrowRight size={14} /></Button>
        ) : (
          <Button onClick={handleSubmit} loading={isPending} size="lg">
            <Check size={16} /> {isEditing ? "Actualitzar" : "Desar"}
          </Button>
        )}
      </div>
    </div>
  );
}
