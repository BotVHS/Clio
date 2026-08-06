/**
 * Política de contrasenyes — ISO/IEC 27001:2022 A.5.17 (informació d'autenticació)
 * i A.8.5 (autenticació segura).
 *
 * Requisits aplicats:
 *  - Longitud mínima de 12 caràcters (NIST SP 800-63B recomana ≥8; aquí som més estrictes)
 *  - Barreja de majúscules, minúscules, dígits i símbols
 *  - Rebuig de contrasenyes comunes i de patrons trivials (seqüències, repeticions)
 *  - Rebuig de contrasenyes que continguin el nom o l'email de l'usuari
 *
 * Configurable via PASSWORD_MIN_LENGTH (per defecte 12).
 */

export const PASSWORD_MIN_LENGTH = Math.max(
  8,
  parseInt(process.env.PASSWORD_MIN_LENGTH || "12", 10) || 12
);

/** Contrasenyes i bases més habituals en atacs de diccionari. */
const COMMON_PASSWORDS = new Set([
  "password", "passwort", "contrasenya", "contrasena", "123456", "12345678",
  "123456789", "1234567890", "qwerty", "qwertyuiop", "abc123", "password1",
  "password123", "admin", "administrador", "benvingut", "bienvenido", "welcome",
  "letmein", "iloveyou", "monkey", "dragon", "master", "sunshine", "princess",
  "football", "baseball", "superman", "trustno1", "changeme", "secret",
  "catalunya", "barcelona", "espanya", "espana", "clio", "aliancacatalana",
]);

export interface PasswordValidationResult {
  valid: boolean;
  /** Motius de rebuig, en català, aptes per mostrar a l'usuari. */
  errors: string[];
  /** Puntuació orientativa 0-4 (0 = molt feble, 4 = forta). */
  score: number;
}

/** Detecta seqüències trivials del tipus "abcdef" o "123456". */
function hasSequentialRun(value: string, minRun = 4): boolean {
  const s = value.toLowerCase();
  let asc = 1;
  let desc = 1;
  for (let i = 1; i < s.length; i++) {
    const delta = s.charCodeAt(i) - s.charCodeAt(i - 1);
    asc = delta === 1 ? asc + 1 : 1;
    desc = delta === -1 ? desc + 1 : 1;
    if (asc >= minRun || desc >= minRun) return true;
  }
  return false;
}

/** Detecta repeticions del tipus "aaaa" o "111111". */
function hasRepeatedRun(value: string, minRun = 4): boolean {
  let run = 1;
  for (let i = 1; i < value.length; i++) {
    run = value[i] === value[i - 1] ? run + 1 : 1;
    if (run >= minRun) return true;
  }
  return false;
}

/**
 * Valida una contrasenya contra la política.
 * `identity` són valors (nom, email) que la contrasenya no pot contenir.
 */
export function validatePassword(
  password: string,
  identity: { name?: string | null; email?: string | null } = {}
): PasswordValidationResult {
  const errors: string[] = [];

  if (!password || password.length < PASSWORD_MIN_LENGTH) {
    errors.push(`Ha de tenir com a mínim ${PASSWORD_MIN_LENGTH} caràcters`);
  }
  if (password.length > 128) {
    errors.push("No pot superar els 128 caràcters");
  }

  const hasLower = /[a-zà-öø-ÿ]/.test(password);
  const hasUpper = /[A-ZÀ-ÖØ-Þ]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-zÀ-ÿ0-9]/.test(password);

  if (!hasLower) errors.push("Ha de contenir alguna lletra minúscula");
  if (!hasUpper) errors.push("Ha de contenir alguna lletra majúscula");
  if (!hasDigit) errors.push("Ha de contenir algun dígit");
  if (!hasSymbol) errors.push("Ha de contenir algun símbol (p. ex. ! @ # $ %)");

  const normalized = password.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (COMMON_PASSWORDS.has(normalized)) {
    errors.push("És una contrasenya massa comuna");
  }
  if (Array.from(COMMON_PASSWORDS).some((c) => c.length >= 6 && normalized.includes(c))) {
    errors.push("Conté una paraula massa comuna i fàcil d'endevinar");
  }

  if (hasSequentialRun(password)) {
    errors.push("No pot contenir seqüències com «abcd» o «1234»");
  }
  if (hasRepeatedRun(password)) {
    errors.push("No pot contenir caràcters repetits com «aaaa»");
  }

  // No pot contenir el nom ni la part local de l'email
  const identityParts: string[] = [];
  if (identity.name) identityParts.push(...identity.name.toLowerCase().split(/\s+/));
  if (identity.email) identityParts.push(identity.email.toLowerCase().split("@")[0]);
  for (const part of identityParts) {
    if (part.length >= 4 && password.toLowerCase().includes(part)) {
      errors.push("No pot contenir el teu nom ni el teu correu");
      break;
    }
  }

  // Puntuació orientativa
  let score = 0;
  if (password.length >= PASSWORD_MIN_LENGTH) score++;
  if (password.length >= 16) score++;
  if ([hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length >= 3) score++;
  if ([hasLower, hasUpper, hasDigit, hasSymbol].every(Boolean)) score++;
  if (errors.length > 0) score = Math.min(score, 1);

  return { valid: errors.length === 0, errors, score: Math.min(score, 4) };
}

/** Descripció curta de la política, per mostrar als formularis. */
export const PASSWORD_POLICY_HINT =
  `Mínim ${PASSWORD_MIN_LENGTH} caràcters, amb majúscules, minúscules, dígits i símbols. ` +
  `No pot ser una contrasenya comuna ni contenir el teu nom.`;
