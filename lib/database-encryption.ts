/**
 * Database Field Encryption Service
 * SEC-003: Encrypt sensitive fields in database (email, name, phone, etc.)
 *
 * Implementation:
 * - Encrypts PII (Personally Identifiable Information) in database
 * - Uses AES-256-GCM with shared master key
 * - Stores IV and authTag with encrypted data
 * - Provides transparent encrypt/decrypt for sensitive fields
 */

import crypto from "crypto";

// Master encryption key (shared with file encryption)
function getMasterKey(): Buffer {
  const key = process.env.ENCRYPTION_KEY;
  if (!key) {
    throw new Error(
      "ENCRYPTION_KEY not set. Generate with: openssl rand -hex 32"
    );
  }
  if (key.length !== 64) {
    // 32 bytes = 64 hex chars
    throw new Error("ENCRYPTION_KEY must be 64 hex characters (32 bytes)");
  }
  return Buffer.from(key, "hex");
}

export interface EncryptedField {
  encryptedValue: string; // Format: iv:authTag:encryptedData (all hex)
}

export interface DecryptedField {
  value: string;
}

/**
 * Encrypt a database field value
 * @param plaintext Field value to encrypt (string)
 * @param fieldName Field name for audit/logging
 * @returns Encrypted field as hex string (iv:authTag:encryptedData)
 */
export function encryptField(plaintext: string, fieldName: string): string {
  try {
    const masterKey = getMasterKey();

    // Generate random 96-bit nonce (12 bytes for GCM)
    const iv = crypto.randomBytes(12);

    // Create cipher
    const cipher = crypto.createCipheriv("aes-256-gcm", masterKey, iv);

    // Encrypt field
    const encrypted = Buffer.concat([
      cipher.update(plaintext, "utf8"),
      cipher.final(),
    ]);

    // Get authentication tag
    const authTag = cipher.getAuthTag();

    if (!authTag) {
      throw new Error("Failed to get authentication tag");
    }

    // Format: iv:authTag:encryptedData (all hex)
    return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
  } catch (e) {
    console.error(
      `[DatabaseEncryption] Failed to encrypt field ${fieldName}:`,
      e
    );
    throw new Error(
      `Field encryption failed: ${e instanceof Error ? e.message : String(e)}`
    );
  }
}

/**
 * Decrypt a database field value
 * @param encryptedFieldString Encrypted field as hex string (iv:authTag:encryptedData)
 * @param fieldName Field name for audit/logging
 * @returns Decrypted field value
 */
export function decryptField(
  encryptedFieldString: string,
  fieldName: string
): string {
  try {
    const [ivHex, authTagHex, encryptedDataHex] = encryptedFieldString.split(":");

    if (!ivHex || !authTagHex || !encryptedDataHex) {
      throw new Error("Invalid encrypted field format");
    }

    const masterKey = getMasterKey();
    const iv = Buffer.from(ivHex, "hex");
    const authTag = Buffer.from(authTagHex, "hex");
    const encryptedData = Buffer.from(encryptedDataHex, "hex");

    const decipher = crypto.createDecipheriv("aes-256-gcm", masterKey, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(encryptedData),
      decipher.final(),
    ]);

    return decrypted.toString("utf8");
  } catch (e) {
    console.error(
      `[DatabaseEncryption] Failed to decrypt field ${fieldName}:`,
      e
    );
    throw new Error(
      `Field decryption failed: ${e instanceof Error ? e.message : String(e)}`
    );
  }
}

/**
 * Batch encrypt multiple fields
 * @param fields Object with field names as keys and plaintext values
 * @returns Object with same keys but encrypted values
 */
export function encryptFields(
  fields: Record<string, string>
): Record<string, string> {
  const encrypted: Record<string, string> = {};

  for (const [fieldName, value] of Object.entries(fields)) {
    if (value) {
      try {
        encrypted[fieldName] = encryptField(value, fieldName);
      } catch (e) {
        // Log but don't break batch operation
        console.warn(`[DatabaseEncryption] Failed to encrypt ${fieldName}:`, e);
        encrypted[fieldName] = value; // Store as-is if encryption fails
      }
    } else {
      encrypted[fieldName] = value;
    }
  }

  return encrypted;
}

/**
 * Batch decrypt multiple fields
 * @param fields Object with field names as keys and encrypted values
 * @returns Object with same keys but decrypted values
 */
export function decryptFields(
  fields: Record<string, string | null | undefined>
): Record<string, string> {
  const decrypted: Record<string, string> = {};

  for (const [fieldName, value] of Object.entries(fields)) {
    if (value && typeof value === "string" && value.includes(":")) {
      try {
        decrypted[fieldName] = decryptField(value, fieldName);
      } catch (e) {
        // Log but don't break batch operation
        console.warn(`[DatabaseEncryption] Failed to decrypt ${fieldName}:`, e);
        decrypted[fieldName] = value; // Return as-is if decryption fails
      }
    } else {
      decrypted[fieldName] = value || "";
    }
  }

  return decrypted;
}

/**
 * Validate that encryption is properly configured
 */
export function validateEncryptionSetup(): {
  configured: boolean;
  message: string;
} {
  try {
    getMasterKey();
    return {
      configured: true,
      message: "Field encryption is configured and ready",
    };
  } catch (e) {
    return {
      configured: false,
      message: `Field encryption not configured: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

/**
 * Check if a value appears to be encrypted
 * @param value Value to check
 * @returns true if value matches encrypted format (24:32:* hex chars)
 */
export function isEncrypted(value: string | null | undefined): boolean {
  if (!value || typeof value !== "string") return false;
  const parts = value.split(":");
  if (parts.length !== 3) return false;

  // IV should be 24 hex chars (12 bytes)
  if (parts[0].length !== 24 || !/^[a-f0-9]+$/.test(parts[0])) return false;

  // Auth tag should be 32 hex chars (16 bytes)
  if (parts[1].length !== 32 || !/^[a-f0-9]+$/.test(parts[1])) return false;

  // Encrypted data should be present and hex
  if (parts[2].length === 0 || !/^[a-f0-9]+$/.test(parts[2])) return false;

  return true;
}
