/**
 * Validates required environment variables at application startup.
 * Call this from instrumentation-node.ts to catch misconfigurations early.
 */

export function validateEnv(): void {
  const errors: string[] = [];

  // --- Required ---
  const required: string[] = ["DATABASE_URL", "NEXTAUTH_SECRET"];
  for (const key of required) {
    if (!process.env[key]) {
      errors.push(`Missing required env var: ${key}`);
    }
  }

  // --- NEXTAUTH_SECRET: mínim 32 caràcters i no ha de ser el valor per defecte de dev ---
  const authSecret = process.env.NEXTAUTH_SECRET;
  if (authSecret && authSecret.length < 32) {
    errors.push("NEXTAUTH_SECRET must be at least 32 characters");
  }
  if (authSecret && authSecret.toLowerCase().includes("dev-secret")) {
    if (process.env.NODE_ENV === "production") {
      errors.push("NEXTAUTH_SECRET appears to be a development placeholder — set a strong random value in production");
    }
  }

  // --- Opcional amb avís: serveis externs ---
  const optionalWithWarn: string[] = ["MEILISEARCH_HOST", "MEILISEARCH_API_KEY", "ANTHROPIC_API_KEY", "RESEND_API_KEY", "REDIS_URL", "GLITCHTIP_DSN"];
  for (const key of optionalWithWarn) {
    if (!process.env[key]) {
      console.warn(`[env] Optional env var not set: ${key} — related features may be disabled`);
    }
  }

  // Anàlisi IA dels decrets (RunPod): sense endpoint, es fa servir el proveïdor
  // general (ANTHROPIC/DEEPSEEK/Ollama) amb el text retallat
  if (process.env.RUNPOD_DECRETS_ENDPOINT_ID && !process.env.RUNPOD_DECRETS_API_KEY && !process.env.RUNPOD_API_KEY) {
    console.warn("[env] RUNPOD_DECRETS_ENDPOINT_ID set but RUNPOD_DECRETS_API_KEY / RUNPOD_API_KEY are missing — decrets AI analysis will use the fallback LLM provider");
  }
  const decretsConc = process.env.DECRETS_IA_CONCURRENCIA;
  if (decretsConc !== undefined && decretsConc !== "") {
    const n = parseInt(decretsConc, 10);
    if (isNaN(n) || n < 1 || n > 32) {
      errors.push(`DECRETS_IA_CONCURRENCIA must be an integer between 1 and 32, got: "${decretsConc}"`);
    }
  }

  // ENCRYPTION_KEY: sense clau, el 2FA (secrets TOTP) i els backups xifrats fallaran
  // en el moment d'usar-se (no bloqueja l'arrencada — mateix criteri que la resta
  // de xifratge de lib/file-encryption.ts i lib/database-encryption.ts).
  if (!process.env.ENCRYPTION_KEY) {
    console.warn(
      "[env] ENCRYPTION_KEY not set — 2FA setup and automated backups will fail until it's configured (openssl rand -hex 32)"
    );
  }

  // --- DRIVE_ROOT_PATH: must be defined and absolute ---
  const driveRoot = process.env.DRIVE_ROOT_PATH;
  if (!driveRoot) {
    errors.push(
      "Missing DRIVE_ROOT_PATH — must be an absolute path to the drive storage directory"
    );
  } else {
    // isAbsolute: starts with / (Unix) or a drive letter + \ or / (Windows)
    const isAbsolute = driveRoot.startsWith("/") || /^[A-Za-z]:[/\\]/.test(driveRoot);
    if (!isAbsolute) {
      errors.push(
        `DRIVE_ROOT_PATH must be an absolute path, got: "${driveRoot}"`
      );
    }
  }

  // --- Numeric env vars ---
  const quotaGb = process.env.DRIVE_DEFAULT_QUOTA_GB;
  if (quotaGb !== undefined) {
    const parsed = parseInt(quotaGb, 10);
    if (isNaN(parsed) || parsed <= 0) {
      errors.push(
        `DRIVE_DEFAULT_QUOTA_GB must be a positive integer, got: "${quotaGb}"`
      );
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `\n\n[Clio] Environment configuration errors:\n` +
        errors.map((e) => `  ✗ ${e}`).join("\n") +
        "\n\nFix these before starting the application.\n"
    );
  }
}
