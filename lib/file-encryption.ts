/**
 * File Encryption Service
 * SEC-002: Encrypt files at rest using AES-256-GCM
 *
 * Implementation:
 * - Generates random 256-bit encryption key per file
 * - Uses AES-256-GCM with 128-bit nonce (IV)
 * - Stores encrypted key in database (encrypted with master key)
 * - Returns encrypted file buffer + nonce for storage
 */

import crypto from "crypto";

// Master encryption key (should be loaded from secure vault)
// For now: generate from ENCRYPTION_KEY env var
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

export interface EncryptedFileResult {
  encryptedBuffer: Buffer; // Encrypted file content
  iv: Buffer; // Nonce/IV for this encryption
  authTag: Buffer; // Authentication tag for GCM
  fileKey: Buffer; // File-specific key (for future use)
}

export interface DecryptedFileResult {
  buffer: Buffer;
}

/**
 * Encrypt a file buffer
 * @param fileBuffer Raw file content
 * @param fileId Unique identifier for this file (for logging)
 * @returns Encrypted file data with encryption parameters
 */
export function encryptFile(fileBuffer: Buffer, fileId: string): EncryptedFileResult {
  try {
    // Generate random 256-bit key for this file
    const fileKey = crypto.randomBytes(32);

    // Generate random 96-bit nonce (12 bytes for GCM)
    const iv = crypto.randomBytes(12);

    // Create cipher
    const cipher = crypto.createCipheriv("aes-256-gcm", fileKey, iv);

    // Encrypt file
    const encrypted = Buffer.concat([cipher.update(fileBuffer), cipher.final()]);

    // Get authentication tag
    const authTag = cipher.getAuthTag();

    if (!authTag) {
      throw new Error("Failed to get authentication tag");
    }

    return {
      encryptedBuffer: encrypted,
      iv,
      authTag,
      fileKey,
    };
  } catch (e) {
    console.error(`[FileEncryption] Failed to encrypt file ${fileId}:`, e);
    throw new Error(`File encryption failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Decrypt a file buffer
 * @param encryptedBuffer Encrypted file content
 * @param fileKey Encryption key used to encrypt this file
 * @param iv Nonce/IV used during encryption
 * @param authTag Authentication tag from encryption
 * @param fileId Unique identifier for this file (for logging)
 * @returns Decrypted file data
 */
export function decryptFile(
  encryptedBuffer: Buffer,
  fileKey: Buffer,
  iv: Buffer,
  authTag: Buffer,
  fileId: string
): DecryptedFileResult {
  try {
    // Create decipher
    const decipher = crypto.createDecipheriv("aes-256-gcm", fileKey, iv);

    // Set authentication tag
    decipher.setAuthTag(authTag);

    // Decrypt file
    const decrypted = Buffer.concat([decipher.update(encryptedBuffer), decipher.final()]);

    return {
      buffer: decrypted,
    };
  } catch (e) {
    console.error(`[FileEncryption] Failed to decrypt file ${fileId}:`, e);
    throw new Error(`File decryption failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Encrypt a file key using master key (for storage in database)
 * @param fileKey Raw file encryption key
 * @param fileId File identifier (for logging)
 * @returns Encrypted key as hex string
 */
export function encryptFileKey(fileKey: Buffer, fileId: string): string {
  try {
    const masterKey = getMasterKey();
    const iv = crypto.randomBytes(12);

    const cipher = crypto.createCipheriv("aes-256-gcm", masterKey, iv);
    const encryptedKey = Buffer.concat([cipher.update(fileKey), cipher.final()]);
    const authTag = cipher.getAuthTag();

    // Format: iv:authTag:encryptedKey (all hex)
    return `${iv.toString("hex")}:${authTag.toString("hex")}:${encryptedKey.toString("hex")}`;
  } catch (e) {
    console.error(`[FileEncryption] Failed to encrypt file key for ${fileId}:`, e);
    throw new Error(`Key encryption failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Decrypt a file key using master key (retrieve from database)
 * @param encryptedKeyString Encrypted key as hex string (format: iv:authTag:encryptedKey)
 * @param fileId File identifier (for logging)
 * @returns Decrypted file key
 */
export function decryptFileKey(encryptedKeyString: string, fileId: string): Buffer {
  try {
    const [ivHex, authTagHex, encryptedKeyHex] = encryptedKeyString.split(":");

    if (!ivHex || !authTagHex || !encryptedKeyHex) {
      throw new Error("Invalid encrypted key format");
    }

    const masterKey = getMasterKey();
    const iv = Buffer.from(ivHex, "hex");
    const authTag = Buffer.from(authTagHex, "hex");
    const encryptedKey = Buffer.from(encryptedKeyHex, "hex");

    const decipher = crypto.createDecipheriv("aes-256-gcm", masterKey, iv);
    decipher.setAuthTag(authTag);

    const fileKey = Buffer.concat([decipher.update(encryptedKey), decipher.final()]);

    return fileKey;
  } catch (e) {
    console.error(`[FileEncryption] Failed to decrypt file key for ${fileId}:`, e);
    throw new Error(`Key decryption failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Generate a master encryption key (run once, store in secure vault)
 */
export function generateMasterKey(): string {
  const key = crypto.randomBytes(32); // 256-bit key
  return key.toString("hex");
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
      message: "File encryption is configured and ready",
    };
  } catch (e) {
    return {
      configured: false,
      message: `File encryption not configured: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}
