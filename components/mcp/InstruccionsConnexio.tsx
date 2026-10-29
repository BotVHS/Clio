"use client";

import { useEffect, useState } from "react";

const CODI = "text-[11px] bg-background border border-border rounded-small p-12 overflow-x-auto font-mono";

/** Com connectar Claude (Code, Desktop i claude.ai) a l'MCP de Clio. */
export function InstruccionsConnexio({ clau }: { clau?: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => setUrl(`${window.location.origin}/api/mcp`), []);
  const k = clau ?? "<LA_TEVA_CLAU>";
  return (
    <div className="space-y-12">
      <div>
        <p className="text-[12px] font-semibold text-text-primary mb-4">Claude Code (recomanat)</p>
        <pre className={CODI}>{`claude mcp add --transport http clio \\
  ${url} \\
  --header "Authorization: Bearer ${k}"`}</pre>
      </div>
      <div>
        <p className="text-[12px] font-semibold text-text-primary mb-4">Claude Desktop</p>
        <p className="text-[12px] text-text-secondary mb-6">
          Afegeix-ho a la configuració amb el pont <code className="bg-background border border-border rounded-small px-4 py-1">mcp-remote</code>:
        </p>
        <pre className={CODI}>{`{
  "mcpServers": {
    "clio": {
      "command": "npx",
      "args": ["mcp-remote", "${url}", "--header", "Authorization: Bearer ${k}"]
    }
  }
}`}</pre>
      </div>
      <div>
        <p className="text-[12px] font-semibold text-text-primary mb-4">claude.ai (navegador)</p>
        <p className="text-[12px] text-text-secondary">
          A Configuració → Connectors, afegeix un connector personalitzat amb la URL{" "}
          <code className="bg-background border border-border rounded-small px-4 py-1">{url}</code>. No cal cap clau: claude.ai et portarà a Clio per
          iniciar sessió i triar-ne els permisos. L&apos;accés apareixerà a «Aplicacions autoritzades», on el pots modificar o revocar.
        </p>
      </div>
    </div>
  );
}
