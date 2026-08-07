/**
 * Passkeys (WebAuthn) com a segon factor — ISO/IEC 27001:2022 A.8.5.
 *
 * El rpID/origin es deriven de cada petició (Host/Origin) en lloc d'un valor
 * fix a l'entorn, perquè funcioni tant en producció (domini real) com darrere
 * del reverse proxy del NAS — mateix patró que `publicUrl()` a middleware.ts.
 *
 * Nota: WebAuthn només funciona en "secure context" (HTTPS, o localhost). Un
 * desplegament servit per IP local sense TLS no podrà fer servir passkeys —
 * el TOTP no té aquesta limitació.
 */

import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type VerifiedRegistrationResponse,
  type VerifiedAuthenticationResponse,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import type {
  RegistrationResponseJSON,
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  AuthenticatorTransportFuture,
} from "@simplewebauthn/types";

const RP_NAME = "Clio";
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

export function getRpConfig(request: Request): { rpID: string; origin: string } {
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const host = forwardedHost ?? request.headers.get("host") ?? url.host;
  const proto = forwardedProto ?? url.protocol.replace(":", "");
  const rpID = host.split(":")[0];
  return { rpID, origin: `${proto}://${host}` };
}

// Repte pendent per usuari — un sol flux de registre/autenticació obert alhora.
const pendingChallenges = new Map<string, { challenge: string; expiresAt: number }>();

let cleanupTimer: NodeJS.Timeout | null = null;
function ensureCleanup(): void {
  if (cleanupTimer) return;
  cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of Array.from(pendingChallenges.entries())) {
      if (v.expiresAt < now) pendingChallenges.delete(k);
    }
  }, 60_000);
  cleanupTimer.unref?.();
}

function storeChallenge(userId: string, challenge: string): void {
  ensureCleanup();
  pendingChallenges.set(userId, { challenge, expiresAt: Date.now() + CHALLENGE_TTL_MS });
}

function takeChallenge(userId: string): string | null {
  const entry = pendingChallenges.get(userId);
  pendingChallenges.delete(userId);
  if (!entry || entry.expiresAt < Date.now()) return null;
  return entry.challenge;
}

export interface ExistingCredentialRef {
  credentialId: string; // base64url
  transports: string[];
}

export async function buildRegistrationOptions(
  request: Request,
  user: { id: string; email: string; name: string },
  existingCredentials: ExistingCredentialRef[]
): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const { rpID } = getRpConfig(request);
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userID: user.id,
    userName: user.email,
    userDisplayName: user.name,
    attestationType: "none",
    excludeCredentials: existingCredentials.map((c) => ({
      id: isoBase64URL.toBuffer(c.credentialId),
      type: "public-key" as const,
      transports: c.transports as AuthenticatorTransportFuture[],
    })),
    authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
  });
  storeChallenge(user.id, options.challenge);
  return options;
}

export interface VerifiedRegistration {
  credentialId: string; // base64url
  publicKey: string; // base64url
  counter: number;
  transports: string[];
}

export async function verifyRegistration(
  request: Request,
  userId: string,
  response: RegistrationResponseJSON
): Promise<VerifiedRegistration | null> {
  const expectedChallenge = takeChallenge(userId);
  if (!expectedChallenge) return null;

  const { rpID, origin } = getRpConfig(request);
  let result: VerifiedRegistrationResponse;
  try {
    result = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
    });
  } catch {
    return null;
  }
  if (!result.verified || !result.registrationInfo) return null;

  const { credentialID, credentialPublicKey, counter } = result.registrationInfo;
  return {
    credentialId: isoBase64URL.fromBuffer(credentialID),
    publicKey: isoBase64URL.fromBuffer(credentialPublicKey),
    counter,
    transports: (response.response.transports as string[]) ?? [],
  };
}

export async function buildAuthenticationOptions(
  request: Request,
  userId: string,
  allowCredentials: ExistingCredentialRef[]
): Promise<PublicKeyCredentialRequestOptionsJSON> {
  const { rpID } = getRpConfig(request);
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "preferred",
    allowCredentials: allowCredentials.map((c) => ({
      id: isoBase64URL.toBuffer(c.credentialId),
      type: "public-key" as const,
      transports: c.transports as AuthenticatorTransportFuture[],
    })),
  });
  storeChallenge(userId, options.challenge);
  return options;
}

export async function verifyAuthentication(
  request: Request,
  userId: string,
  response: AuthenticationResponseJSON,
  credential: { credentialId: string; publicKey: string; counter: number; transports: string[] }
): Promise<{ verified: boolean; newCounter: number }> {
  const expectedChallenge = takeChallenge(userId);
  if (!expectedChallenge) return { verified: false, newCounter: credential.counter };

  const { rpID, origin } = getRpConfig(request);
  let result: VerifiedAuthenticationResponse;
  try {
    result = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      authenticator: {
        credentialID: isoBase64URL.toBuffer(credential.credentialId),
        credentialPublicKey: isoBase64URL.toBuffer(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports as AuthenticatorTransportFuture[],
      },
    });
  } catch {
    return { verified: false, newCounter: credential.counter };
  }
  return { verified: result.verified, newCounter: result.authenticationInfo.newCounter };
}
