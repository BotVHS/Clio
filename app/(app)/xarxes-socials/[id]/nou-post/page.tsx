"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { useCompteSocial, useCreatePostSocial } from "@/lib/hooks";
import { BackButton } from "@/components/ui/BackButton";
import { useToast } from "@/components/ui/Toast";
import { Music2, Twitter, Instagram, Plus, X, ChevronDown } from "lucide-react";
import type { PlataformaSocial } from "@/lib/types";

const PLATAFORMA_ICON: Record<PlataformaSocial, React.ElementType> = {
  TIKTOK: Music2,
  TWITTER: Twitter,
  INSTAGRAM: Instagram,
};

const PLATAFORMA_LABEL: Record<PlataformaSocial, string> = {
  TIKTOK: "TikTok",
  TWITTER: "Twitter / X",
  INSTAGRAM: "Instagram",
};

const METADADES_PLACEHOLDER: Record<PlataformaSocial, string> = {
  TIKTOK: '{"likes": 1200, "compartits": 340, "comentaris": 89}',
  TWITTER: '{"retuits": 45, "likes": 210, "vistes": 5000}',
  INSTAGRAM: '{"likes": 890, "comentaris": 33, "guardats": 12}',
};

export default function NouPostSocialPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { toast } = useToast();

  const { data: compte } = useCompteSocial(id);
  const createMutation = useCreatePostSocial();

  const [dataPublicacio, setDataPublicacio] = useState("");
  const [textPost, setTextPost] = useState("");
  const [imatgesUrl, setImatgesUrl] = useState<string[]>([]);
  const [nouaImatge, setNouaImatge] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [metadadesText, setMetadadesText] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const inputClass =
    "w-full px-12 py-10 bg-surface border border-border rounded-card text-[14px] text-text-primary placeholder:text-text-tertiary outline-none focus:border-brand transition-all shadow-card focus:shadow-card-hover";
  const labelClass =
    "block text-[12px] font-semibold text-text-secondary uppercase tracking-[0.8px] mb-6";

  function addImatge() {
    const url = nouaImatge.trim();
    if (!url) return;
    if (imatgesUrl.length >= 10) {
      showToast("Màxim 10 imatges per post", "error");
      return;
    }
    try {
      new URL(url);
    } catch {
      toast("URL d'imatge invàlida", "error");
      return;
    }
    setImatgesUrl((prev) => [...prev, url]);
    setNouaImatge("");
  }

  function removeImatge(i: number) {
    setImatgesUrl((prev) => prev.filter((_, idx) => idx !== i));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    let metadades: Record<string, unknown> | undefined;
    if (metadadesText.trim()) {
      try {
        metadades = JSON.parse(metadadesText);
      } catch {
        toast("Les metadades no són JSON vàlid", "error");
        return;
      }
    }

    try {
      await createMutation.mutateAsync({
        compteId: id,
        dataPublicacio,
        textPost: textPost.trim() || undefined,
        imatgesUrl,
        videoUrl: videoUrl.trim() || undefined,
        metadades,
      });
      toast("Post registrat. L'anàlisi IA s'executarà en segon pla.", "success");
      router.push(`/xarxes-socials/${id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error registrant el post", "error");
    }
  }

  const PlataformaIcon = compte ? PLATAFORMA_ICON[compte.plataforma] : null;

  return (
    <div className="max-w-lg space-y-24">
      {/* Capçalera */}
      <div className="flex items-center gap-12">
        <BackButton href={`/xarxes-socials/${id}`} />
        <div>
          <h1 className="text-[20px] font-bold text-text-primary">Nou post</h1>
          {compte && PlataformaIcon && (
            <div className="flex items-center gap-6 mt-2">
              <PlataformaIcon size={13} className="text-text-tertiary" strokeWidth={1.8} />
              <p className="text-[13px] text-text-secondary">
                {PLATAFORMA_LABEL[compte.plataforma]} · @{compte.handle}
              </p>
            </div>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-20">
        {/* Data de publicació */}
        <div>
          <label className={labelClass}>Data de publicació *</label>
          <input
            type="datetime-local"
            value={dataPublicacio}
            onChange={(e) => setDataPublicacio(e.target.value)}
            className={inputClass}
            required
          />
        </div>

        {/* Text del post */}
        <div>
          <label className={labelClass}>
            Text del post{" "}
            <span className="text-text-tertiary font-normal normal-case tracking-normal">
              ({textPost.length}/5000)
            </span>
          </label>
          <textarea
            value={textPost}
            onChange={(e) => setTextPost(e.target.value)}
            placeholder="Contingut del post, peu de foto, descripció..."
            rows={5}
            maxLength={5000}
            className={`${inputClass} resize-none`}
          />
        </div>

        {/* URLs d'imatge */}
        <div>
          <label className={labelClass}>
            Imatges{" "}
            <span className="text-text-tertiary font-normal normal-case tracking-normal">
              ({imatgesUrl.length}/10)
            </span>
          </label>
          <div className="space-y-8">
            {imatgesUrl.map((url, i) => (
              <div key={i} className="flex items-center gap-8">
                <p className="flex-1 text-[12px] text-text-secondary truncate bg-background border border-border rounded-small px-10 py-6">
                  {url}
                </p>
                <button
                  type="button"
                  onClick={() => removeImatge(i)}
                  className="w-[28px] h-[28px] flex items-center justify-center rounded-small text-text-tertiary hover:text-red-500 hover:bg-red-50 transition-colors flex-shrink-0"
                >
                  <X size={13} />
                </button>
              </div>
            ))}
            {imatgesUrl.length < 10 && (
              <div className="flex gap-8">
                <input
                  type="url"
                  value={nouaImatge}
                  onChange={(e) => setNouaImatge(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addImatge(); } }}
                  placeholder="https://exemple.com/imatge.jpg"
                  className={`${inputClass} flex-1`}
                />
                <button
                  type="button"
                  onClick={addImatge}
                  disabled={!nouaImatge.trim()}
                  className="px-14 py-10 bg-surface border border-border text-[13px] text-text-secondary rounded-card hover:bg-background hover:border-text-tertiary disabled:opacity-40 transition-colors flex-shrink-0"
                >
                  <Plus size={15} />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* URL de vídeo */}
        <div>
          <label className={labelClass}>
            URL de vídeo{" "}
            <span className="text-text-tertiary font-normal normal-case tracking-normal">(opcional)</span>
          </label>
          <input
            type="url"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            placeholder="https://www.tiktok.com/@compte/video/..."
            className={inputClass}
          />
        </div>

        {/* Camps avançats (metadades) */}
        <div>
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-primary transition-colors"
          >
            <ChevronDown
              size={13}
              className={`transition-transform ${showAdvanced ? "rotate-180" : ""}`}
            />
            {showAdvanced ? "Amagar" : "Mostrar"} camps avançats
          </button>

          {showAdvanced && (
            <div className="mt-12">
              <label className={labelClass}>
                Metadades{" "}
                <span className="text-text-tertiary font-normal normal-case tracking-normal">(JSON, opcional)</span>
              </label>
              <textarea
                value={metadadesText}
                onChange={(e) => setMetadadesText(e.target.value)}
                placeholder={compte ? METADADES_PLACEHOLDER[compte.plataforma] : "{}"}
                rows={3}
                className={`${inputClass} font-mono text-[12px] resize-none`}
              />
              <p className="text-[11px] text-text-tertiary mt-4">
                Opcional. Desa estadístiques com likes, comentaris, comparticions.
              </p>
            </div>
          )}
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={createMutation.isPending || !dataPublicacio}
          className="flex items-center gap-8 px-20 py-10 bg-brand text-white text-[14px] font-medium rounded-card hover:bg-brand-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-card"
        >
          <Plus size={16} />
          {createMutation.isPending ? "Registrant..." : "Registrar post"}
        </button>
      </form>
    </div>
  );
}
