"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import {
  useCompteSocial,
  usePostsSocials,
  useDeletePostSocial,
  useRetriggertAnalisi,
  useImportarPostsTwitter,
  useUpdatePostFlags,
} from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { BackButton } from "@/components/ui/BackButton";
import { useToast } from "@/components/ui/Toast";
import {
  Music2,
  Twitter,
  Instagram,
  Plus,
  ExternalLink,
  AlertTriangle,
  Loader2,
  Clock,
  RefreshCw,
  Image as ImageIcon,
  Play,
  ChevronDown,
  Trash2,
  CheckCircle2,
  XCircle,
  Download,
  BookmarkPlus,
  Bookmark,
} from "lucide-react";
import type {
  PlataformaSocial,
  PostSocialWithCompte,
  SentimentPost,
  FlagEditorial,
} from "@/lib/types";

// ─── Configuració ─────────────────────────────────────────────────────────────

const PLATAFORMA_ICON: Record<PlataformaSocial, React.ElementType> = {
  TIKTOK: Music2,
  TWITTER: Twitter,
  INSTAGRAM: Instagram,
};

const PLATAFORMA_COLOR: Record<PlataformaSocial, string> = {
  TIKTOK: "#010101",
  TWITTER: "#1DA1F2",
  INSTAGRAM: "#E1306C",
};

const PLATAFORMA_LABEL: Record<PlataformaSocial, string> = {
  TIKTOK: "TikTok",
  TWITTER: "Twitter / X",
  INSTAGRAM: "Instagram",
};

const SENTIMENT_CONFIG: Record<SentimentPost, { label: string; color: string }> = {
  POSITIU: { label: "Positiu", color: "#22c55e" },
  NEGATIU: { label: "Negatiu", color: "#ef4444" },
  NEUTRE: { label: "Neutre", color: "#6b7a8d" },
  MIXT: { label: "Mixt", color: "#f59e0b" },
};

const FLAG_EDITORIAL_CONFIG: Record<FlagEditorial, { label: string; color: string }> = {
  BO: { label: "Bon post", color: "#22c55e" },
  CONTROVERSIAL: { label: "Post controversial", color: "#f59e0b" },
  CRITIC: { label: "Post crític", color: "#ef4444" },
};

function formatDate(date: string | Date) {
  return new Date(date).toLocaleDateString("ca-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ─── PostCard ─────────────────────────────────────────────────────────────────

function PostCard({
  post,
  isAdmin,
  onDelete,
  onRetrigger,
  onUpdateFlags,
}: {
  post: PostSocialWithCompte;
  isAdmin: boolean;
  onDelete: (id: string) => void;
  onRetrigger: (id: string) => void;
  onUpdateFlags: (id: string, data: { enBaseConeixement?: boolean; flagEditorial?: FlagEditorial | null }) => void;
}) {
  const [showAnalisi, setShowAnalisi] = useState(false);

  const analisiCompletada = post.analisiEstat === "COMPLETAT";
  const analisiPendent =
    post.analisiEstat === "PENDENT" || post.analisiEstat === "PROCESSANT";
  const analisiError = post.analisiEstat === "ERROR";

  return (
    <Card className="space-y-12">
      {/* Capçalera */}
      <div className="flex items-start justify-between gap-12">
        <div className="flex items-center gap-8">
          <span className="text-[12px] text-text-tertiary">
            {formatDate(post.dataPublicacio)}
          </span>
          {post.esCritic && (
            <span className="flex items-center gap-4 px-8 py-2 bg-red-50 text-red-600 text-[11px] font-semibold rounded-pill border border-red-200">
              <AlertTriangle size={11} />
              Crític
            </span>
          )}
        </div>
        <div className="flex items-center gap-4">
          {/* Semàfor editorial */}
          <div className="flex items-center gap-2 mr-6">
            {(Object.keys(FLAG_EDITORIAL_CONFIG) as FlagEditorial[]).map((flag) => {
              const config = FLAG_EDITORIAL_CONFIG[flag];
              const actiu = post.flagEditorial === flag;
              return (
                <button
                  key={flag}
                  onClick={() =>
                    onUpdateFlags(post.id, { flagEditorial: actiu ? null : flag })
                  }
                  title={config.label}
                  className="w-[16px] h-[16px] rounded-full transition-transform hover:scale-110"
                  style={{
                    backgroundColor: actiu ? config.color : `${config.color}30`,
                    boxShadow: actiu ? `0 0 0 2px ${config.color}40` : "none",
                  }}
                />
              );
            })}
          </div>
          {/* Base de Coneixement */}
          <button
            onClick={() => onUpdateFlags(post.id, { enBaseConeixement: !post.enBaseConeixement })}
            title={
              post.enBaseConeixement
                ? "Treure de la Base de Coneixement"
                : "Marcar per a la Base de Coneixement"
            }
            className={`w-[28px] h-[28px] flex items-center justify-center rounded-small transition-colors ${
              post.enBaseConeixement
                ? "text-brand bg-brand/10"
                : "text-text-tertiary hover:text-brand hover:bg-brand/10"
            }`}
          >
            {post.enBaseConeixement ? <Bookmark size={13} fill="currentColor" /> : <BookmarkPlus size={13} />}
          </button>
          {isAdmin && (
            <button
              onClick={() => onDelete(post.id)}
              className="w-[28px] h-[28px] flex items-center justify-center rounded-small text-text-tertiary hover:text-red-500 hover:bg-red-50 transition-colors"
              title="Eliminar post"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Text del post */}
      {post.textPost && (
        <p className="text-[14px] text-text-primary leading-relaxed whitespace-pre-wrap line-clamp-6">
          {post.textPost}
        </p>
      )}

      {/* Imatges */}
      {post.imatgesUrl.length > 0 && (
        <div className="flex flex-wrap gap-6">
          {post.imatgesUrl.slice(0, 4).map((url, i) => (
            <a
              key={i}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-4 px-8 py-4 bg-background border border-border rounded-small text-[12px] text-text-secondary hover:border-brand hover:text-brand transition-colors"
            >
              <ImageIcon size={12} />
              Imatge {i + 1}
              <ExternalLink size={10} />
            </a>
          ))}
          {post.imatgesUrl.length > 4 && (
            <span className="text-[12px] text-text-tertiary self-center">
              +{post.imatgesUrl.length - 4} més
            </span>
          )}
        </div>
      )}

      {/* Vídeo */}
      {post.videoUrl && (
        <a
          href={post.videoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-6 px-10 py-5 bg-background border border-border rounded-small text-[12px] text-text-secondary hover:border-brand hover:text-brand transition-colors"
        >
          <Play size={12} />
          Veure vídeo
          <ExternalLink size={10} />
        </a>
      )}

      {/* Metadades */}
      {post.metadades && Object.keys(post.metadades as object).length > 0 && (
        <div className="flex flex-wrap gap-8">
          {Object.entries(post.metadades as Record<string, unknown>).map(([k, v]) => (
            <span key={k} className="text-[11px] text-text-tertiary">
              {k}: <span className="font-medium text-text-secondary">{String(v)}</span>
            </span>
          ))}
        </div>
      )}

      {/* Anàlisi IA */}
      <div className="border-t border-border pt-10">
        {analisiPendent && (
          <div className="flex items-center gap-8 text-[12px] text-text-tertiary">
            <Loader2 size={13} className="animate-spin" />
            {post.analisiEstat === "PROCESSANT" ? "Analitzant amb IA..." : "Anàlisi pendent..."}
          </div>
        )}

        {analisiError && (
          <div className="flex items-center justify-between gap-8">
            <div className="flex items-center gap-8 text-[12px] text-red-500">
              <XCircle size={13} />
              Error en l&apos;anàlisi
              {post.analisiError && (
                <span className="text-text-tertiary">· {post.analisiError}</span>
              )}
            </div>
            <button
              onClick={() => onRetrigger(post.id)}
              className="flex items-center gap-4 text-[12px] text-brand hover:underline"
            >
              <RefreshCw size={11} />
              Reintentar
            </button>
          </div>
        )}

        {analisiCompletada && (
          <div className="space-y-8">
            {/* Toggle i resum ràpid */}
            <button
              onClick={() => setShowAnalisi(!showAnalisi)}
              className="w-full flex items-center justify-between gap-8"
            >
              <div className="flex items-center gap-8">
                <CheckCircle2 size={13} className="text-green-500" />
                <span className="text-[12px] font-medium text-text-secondary">
                  Anàlisi IA
                </span>
                {post.sentiment && (
                  <span
                    className="text-[11px] font-semibold px-6 py-1 rounded-pill"
                    style={{
                      color: SENTIMENT_CONFIG[post.sentiment].color,
                      backgroundColor: `${SENTIMENT_CONFIG[post.sentiment].color}18`,
                    }}
                  >
                    {SENTIMENT_CONFIG[post.sentiment].label}
                  </span>
                )}
              </div>
              <ChevronDown
                size={14}
                className={`text-text-tertiary transition-transform ${showAnalisi ? "rotate-180" : ""}`}
              />
            </button>

            {showAnalisi && (
              <div className="space-y-10 pl-20 border-l-2 border-border">
                {/* Resum */}
                {post.resumIA && (
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.8px] text-text-tertiary mb-4">
                      Resum
                    </p>
                    <p className="text-[13px] text-text-primary leading-relaxed">
                      {post.resumIA}
                    </p>
                  </div>
                )}

                {/* Crític */}
                {post.esCritic && post.justificacioCritic && (
                  <div className="p-10 bg-red-50 rounded-small border border-red-100">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.8px] text-red-600 mb-4">
                      Contingut crític
                    </p>
                    <p className="text-[13px] text-red-700">{post.justificacioCritic}</p>
                  </div>
                )}

                {/* Descripció imatges */}
                {post.descripcioImatgesIA && (
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.8px] text-text-tertiary mb-4">
                      Descripció imatges
                    </p>
                    <p className="text-[13px] text-text-secondary leading-relaxed whitespace-pre-line">
                      {post.descripcioImatgesIA}
                    </p>
                  </div>
                )}

                {/* Temes */}
                {post.temesIA.length > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.8px] text-text-tertiary mb-6">
                      Temes
                    </p>
                    <div className="flex flex-wrap gap-4">
                      {post.temesIA.map((t) => (
                        <Badge key={t} label={t} size="sm" />
                      ))}
                    </div>
                  </div>
                )}

                {/* Meta */}
                <p className="text-[11px] text-text-tertiary">
                  {post.modelIA && `Model: ${post.modelIA}`}
                  {post.analisiAt &&
                    ` · ${new Date(post.analisiAt).toLocaleDateString("ca-ES")}`}
                </p>

                <button
                  onClick={() => onRetrigger(post.id)}
                  className="flex items-center gap-4 text-[12px] text-text-tertiary hover:text-brand transition-colors"
                >
                  <RefreshCw size={11} />
                  Reprocessar
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

// ─── Pàgina principal ─────────────────────────────────────────────────────────

export default function CompteSocialPage({
  params,
}: {
  params: { id: string };
}) {
  const { id } = params;
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === "ADMIN";
  const { toast } = useToast();

  const [filterCritic, setFilterCritic] = useState<boolean | undefined>(undefined);
  const [filterSentiment, setFilterSentiment] = useState("");

  const { data: compte, isLoading: loadingCompte } = useCompteSocial(id);
  const {
    data: postsData,
    isLoading: loadingPosts,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = usePostsSocials(id, {
    esCritic: filterCritic,
    sentiment: filterSentiment || undefined,
  });

  const deleteMutation = useDeletePostSocial();
  const retriggerMutation = useRetriggertAnalisi();
  const importMutation = useImportarPostsTwitter();
  const flagsMutation = useUpdatePostFlags();

  async function handleDeletePost(postId: string) {
    if (!confirm("Segur que vols eliminar aquest post?")) return;
    try {
      await deleteMutation.mutateAsync(postId);
      toast("Post eliminat", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error eliminant el post", "error");
    }
  }

  async function handleRetrigger(postId: string) {
    try {
      await retriggerMutation.mutateAsync(postId);
      toast("Anàlisi reiniciada", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error reiniciant anàlisi", "error");
    }
  }

  async function handleImportar() {
    try {
      await importMutation.mutateAsync(id);
      toast("Importació de posts iniciada en segon pla", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error iniciant la importació", "error");
    }
  }

  function handleUpdateFlags(
    postId: string,
    data: { enBaseConeixement?: boolean; flagEditorial?: FlagEditorial | null }
  ) {
    flagsMutation.mutate(
      { postId, data },
      {
        onError: (err) =>
          toast(err instanceof Error ? err.message : "Error actualitzant el post", "error"),
      }
    );
  }

  const allPosts = postsData?.pages.flatMap((p) => p.items) ?? [];
  const total = postsData?.pages[0]?.total ?? 0;

  if (loadingCompte) {
    return (
      <div className="space-y-12">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  if (!compte) {
    return (
      <div className="text-center py-40">
        <p className="text-text-secondary">Compte no trobat</p>
      </div>
    );
  }

  const PlataformaIcon = PLATAFORMA_ICON[compte.plataforma];
  const plataformaColor = PLATAFORMA_COLOR[compte.plataforma];

  return (
    <div className="space-y-20">
      {/* Capçalera compte */}
      <div className="flex items-start gap-12">
        <BackButton href="/xarxes-socials" />
        <div
          className="w-[48px] h-[48px] rounded-card flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: `${plataformaColor}18` }}
        >
          <PlataformaIcon size={24} style={{ color: plataformaColor }} strokeWidth={1.8} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-8 mb-2">
            <h1 className="text-[20px] font-bold text-text-primary">{compte.nom}</h1>
            <Badge label={PLATAFORMA_LABEL[compte.plataforma]} size="sm" />
          </div>
          <div className="flex items-center gap-12">
            <p className="text-[13px] text-text-tertiary">@{compte.handle}</p>
            {compte.urlPerfil && (
              <a
                href={compte.urlPerfil}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-4 text-[12px] text-brand hover:underline"
              >
                Veure perfil <ExternalLink size={10} />
              </a>
            )}
          </div>
          <p className="text-[12px] text-text-tertiary mt-4">
            {total} post{total !== 1 ? "s" : ""} registrats
          </p>
        </div>
        <div className="flex flex-col items-end gap-4 flex-shrink-0">
          <div className="flex items-center gap-8">
            {compte.plataforma === "TWITTER" && (
              <button
                onClick={handleImportar}
                disabled={compte.syncEstat === "PROCESSANT" || importMutation.isPending}
                title="Recupera l'històric de posts del compte via scraping (no API oficial)"
                className="flex items-center gap-6 px-14 py-8 bg-surface border border-border text-[13px] font-medium text-text-secondary rounded-card hover:bg-background hover:border-text-tertiary disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-card"
              >
                {compte.syncEstat === "PROCESSANT" ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Download size={15} />
                )}
                {compte.syncEstat === "PROCESSANT" ? "Important..." : "Recuperar posts"}
              </button>
            )}
            <Link
              href={`/xarxes-socials/${id}/nou-post`}
              className="flex items-center gap-6 px-14 py-8 bg-brand text-white text-[13px] font-medium rounded-card hover:bg-brand-hover transition-colors shadow-card"
            >
              <Plus size={15} />
              Nou post
            </Link>
          </div>
          {compte.plataforma === "TWITTER" && compte.syncEstat === "ERROR" && compte.syncError && (
            <p className="text-[11px] text-red-500 max-w-[280px] text-right">
              Error important: {compte.syncError}
            </p>
          )}
          {compte.plataforma === "TWITTER" && compte.syncEstat === "COMPLETAT" && compte.sincronitzatAt && (
            <p className="text-[11px] text-text-tertiary">
              Última importació: {formatDate(compte.sincronitzatAt)}
            </p>
          )}
        </div>
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-8">
        <button
          onClick={() => setFilterCritic(filterCritic === true ? undefined : true)}
          className={`flex items-center gap-6 px-12 py-6 text-[12px] font-medium rounded-pill border transition-colors ${
            filterCritic === true
              ? "bg-red-50 border-red-300 text-red-600"
              : "bg-surface border-border text-text-secondary hover:border-text-tertiary"
          }`}
        >
          <AlertTriangle size={12} />
          Crítics
        </button>

        <select
          value={filterSentiment}
          onChange={(e) => setFilterSentiment(e.target.value)}
          className="px-10 py-6 bg-surface border border-border rounded-pill text-[12px] text-text-secondary outline-none focus:border-brand transition-colors"
        >
          <option value="">Tot els sentiments</option>
          <option value="POSITIU">Positiu</option>
          <option value="NEGATIU">Negatiu</option>
          <option value="NEUTRE">Neutre</option>
          <option value="MIXT">Mixt</option>
        </select>

        {(filterCritic !== undefined || filterSentiment) && (
          <button
            onClick={() => { setFilterCritic(undefined); setFilterSentiment(""); }}
            className="text-[12px] text-text-tertiary hover:text-text-primary underline"
          >
            Esborrar filtres
          </button>
        )}
      </div>

      {/* Llista posts */}
      {loadingPosts ? (
        <div className="space-y-8">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : allPosts.length === 0 ? (
        <div className="text-center py-48 space-y-12">
          <Clock size={36} className="mx-auto text-text-tertiary opacity-25" />
          <div>
            <p className="text-[15px] font-medium text-text-secondary">Cap post registrat</p>
            <p className="text-[13px] text-text-tertiary mt-4">
              Afegeix el primer post amb el botó &quot;Nou post&quot;
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-12">
          {allPosts.map((post: PostSocialWithCompte) => (
            <PostCard
              key={post.id}
              post={post}
              isAdmin={isAdmin}
              onDelete={handleDeletePost}
              onRetrigger={handleRetrigger}
              onUpdateFlags={handleUpdateFlags}
            />
          ))}

          {hasNextPage && (
            <button
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              className="w-full py-10 text-[13px] text-text-secondary border border-border rounded-card hover:bg-surface hover:border-text-tertiary transition-colors disabled:opacity-50"
            >
              {isFetchingNextPage ? "Carregant..." : "Carregar més"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
