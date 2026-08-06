import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getClient } from "@/lib/mcp-oauth";
import { Shield, Search, Library, Lock } from "lucide-react";

interface PageProps {
  searchParams: {
    client_id?: string;
    redirect_uri?: string;
    response_type?: string;
    code_challenge?: string;
    code_challenge_method?: string;
    state?: string;
    scope?: string;
    resource?: string;
  };
}

export default async function OAuthConsentPage({ searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user) {
    const qs = new URLSearchParams(searchParams as Record<string, string>).toString();
    redirect(`/login?callbackUrl=${encodeURIComponent(`/oauth/consent?${qs}`)}`);
  }

  const { client_id, redirect_uri, code_challenge } = searchParams;

  if (!client_id || !redirect_uri || !code_challenge) {
    return (
      <ConsentShell>
        <p className="text-[14px] text-red-600">Sol·licitud d&apos;autorització incompleta o invàlida.</p>
      </ConsentShell>
    );
  }

  const client = await getClient(client_id);
  if (!client || !client.redirectUris.includes(redirect_uri)) {
    return (
      <ConsentShell>
        <p className="text-[14px] text-red-600">Client OAuth desconegut o redirect_uri no registrat.</p>
      </ConsentShell>
    );
  }

  return (
    <ConsentShell>
      <div className="w-[48px] h-[48px] rounded-full bg-brand-light flex items-center justify-center mb-16">
        <Shield size={22} className="text-brand" />
      </div>
      <h1 className="text-[19px] font-bold text-text-primary leading-tight mb-6">
        {client.clientName || "Una aplicació externa"} vol accedir al teu compte de Clio
      </h1>
      <p className="text-[13px] text-text-secondary mb-20">
        Sessió: <strong>{session.user.email}</strong>
      </p>

      <div className="space-y-10 mb-24">
        <div className="flex items-start gap-10">
          <Search size={15} className="text-text-tertiary mt-2 shrink-0" />
          <p className="text-[13px] text-text-secondary">Cercar i llegir intervencions i propostes de resolució</p>
        </div>
        <div className="flex items-start gap-10">
          <Library size={15} className="text-text-tertiary mt-2 shrink-0" />
          <p className="text-[13px] text-text-secondary">Cercar i llegir documents de la Base de Coneixement</p>
        </div>
        <div className="flex items-start gap-10">
          <Lock size={15} className="text-text-tertiary mt-2 shrink-0" />
          <p className="text-[13px] text-text-secondary">
            <strong>Només lectura</strong> — mai podrà crear, modificar ni eliminar res
          </p>
        </div>
      </div>

      <form method="POST" action="/api/mcp/oauth/consent" className="space-y-10">
        <input type="hidden" name="client_id" value={searchParams.client_id ?? ""} />
        <input type="hidden" name="redirect_uri" value={searchParams.redirect_uri ?? ""} />
        <input type="hidden" name="code_challenge" value={searchParams.code_challenge ?? ""} />
        <input type="hidden" name="state" value={searchParams.state ?? ""} />
        <input type="hidden" name="scope" value={searchParams.scope ?? ""} />
        <input type="hidden" name="resource" value={searchParams.resource ?? ""} />

        <div className="flex gap-10">
          <button
            type="submit"
            name="decision"
            value="allow"
            className="flex-1 bg-brand text-white font-medium text-[14px] rounded-small px-16 py-11 hover:bg-brand-hover transition-colors"
          >
            Autoritzar
          </button>
          <button
            type="submit"
            name="decision"
            value="deny"
            className="flex-1 bg-surface border border-border text-text-primary font-medium text-[14px] rounded-small px-16 py-11 hover:bg-background transition-colors"
          >
            Cancel·lar
          </button>
        </div>
      </form>

      <p className="text-[11px] text-text-tertiary mt-16">
        Podràs revocar aquest accés en qualsevol moment des de El meu compte → MCP.
      </p>
    </ConsentShell>
  );
}

function ConsentShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-16">
      <div className="w-full max-w-[420px] bg-surface border border-border rounded-card shadow-card p-32">
        {children}
      </div>
    </div>
  );
}
