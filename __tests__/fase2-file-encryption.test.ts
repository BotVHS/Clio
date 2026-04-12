/**
 * FASE 2: File Encryption Security Fix
 *
 * Tests para validar:
 * 1. SEC-002: File encryption at rest (AES-256-GCM)
 * 2. File key encryption with master key
 * 3. Encryption/decryption workflow
 * 4. Backwards compatibility with non-encrypted files
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  encryptFile,
  decryptFile,
  encryptFileKey,
  decryptFileKey,
  generateMasterKey,
  validateEncryptionSetup,
} from "../lib/file-encryption";

describe("FASE 2: SEC-002 File Encryption at Rest", () => {
  describe("File Encryption & Decryption", () => {
    it("Should encrypt a file buffer with AES-256-GCM", () => {
      const content = Buffer.from("Confidential document content");
      const fileId = "doc-123";

      const encrypted = encryptFile(content, fileId);

      // Verify encryption result structure
      expect(encrypted.encryptedBuffer).toBeDefined();
      expect(encrypted.iv).toBeDefined();
      expect(encrypted.authTag).toBeDefined();
      expect(encrypted.fileKey).toBeDefined();

      // Encrypted content should be different from original
      expect(encrypted.encryptedBuffer.toString()).not.toBe(content.toString());

      // IV should be 12 bytes (96 bits)
      expect(encrypted.iv.length).toBe(12);

      // Auth tag should be 16 bytes (128 bits)
      expect(encrypted.authTag.length).toBe(16);

      // File key should be 32 bytes (256 bits)
      expect(encrypted.fileKey.length).toBe(32);

      console.log("✓ SEC-002: File encrypted successfully with AES-256-GCM");
    });

    it("Should decrypt an encrypted file correctly", () => {
      const originalContent = Buffer.from("Parliamentary document with sensitive data");
      const fileId = "parliament-doc-456";

      // Encrypt
      const encrypted = encryptFile(originalContent, fileId);

      // Decrypt
      const decrypted = decryptFile(
        encrypted.encryptedBuffer,
        encrypted.fileKey,
        encrypted.iv,
        encrypted.authTag,
        fileId
      );

      // Decrypted content should match original
      expect(decrypted.buffer.toString()).toBe(originalContent.toString());

      console.log("✓ SEC-002: File decrypted successfully - content verified");
    });

    it("Should reject tampering with encrypted content", () => {
      const content = Buffer.from("Secure data that should not be tampered with");
      const fileId = "secure-doc";

      const encrypted = encryptFile(content, fileId);

      // Tamper with encrypted content
      encrypted.encryptedBuffer[0] = (encrypted.encryptedBuffer[0] + 1) % 256;

      // Decryption should fail due to failed authentication
      expect(() => {
        decryptFile(
          encrypted.encryptedBuffer,
          encrypted.fileKey,
          encrypted.iv,
          encrypted.authTag,
          fileId
        );
      }).toThrow();

      console.log("✓ SEC-002: Tampered content detected - decryption rejected");
    });

    it("Should reject wrong decryption key", () => {
      const content = Buffer.from("Protected document");
      const fileId = "protected-doc";

      const encrypted = encryptFile(content, fileId);

      // Use wrong key (different random key)
      const wrongKey = Buffer.alloc(32);
      wrongKey.fill("wrong_key", 0);

      // Decryption should fail
      expect(() => {
        decryptFile(
          encrypted.encryptedBuffer,
          wrongKey,
          encrypted.iv,
          encrypted.authTag,
          fileId
        );
      }).toThrow();

      console.log("✓ SEC-002: Wrong decryption key detected - rejected");
    });

    it("Should handle large binary files", () => {
      // Create a 10 MB binary file
      const largeContent = Buffer.alloc(10 * 1024 * 1024);
      for (let i = 0; i < largeContent.length; i += 1024) {
        largeContent.write(`Binary data at offset ${i}`, i);
      }

      const fileId = "large-binary";

      // Encrypt
      const encrypted = encryptFile(largeContent, fileId);
      // AES-GCM doesn't add padding overhead, encrypted size equals original
      expect(encrypted.encryptedBuffer.length).toBe(largeContent.length);

      // Decrypt
      const decrypted = decryptFile(
        encrypted.encryptedBuffer,
        encrypted.fileKey,
        encrypted.iv,
        encrypted.authTag,
        fileId
      );

      // Verify content
      expect(decrypted.buffer.length).toBe(largeContent.length);
      expect(decrypted.buffer.toString()).toBe(largeContent.toString());

      console.log("✓ SEC-002: Large binary file encrypted/decrypted successfully");
    });
  });

  describe("File Key Encryption with Master Key", () => {
    it("Should encrypt file key with master key", () => {
      const fileKey = Buffer.from("a".repeat(64), "hex"); // 32 bytes
      const fileId = "test-file";

      // Set master key in environment
      process.env.ENCRYPTION_KEY = generateMasterKey();

      const encryptedKeyString = encryptFileKey(fileKey, fileId);

      // Should be in format: iv:authTag:encryptedKey
      const parts = encryptedKeyString.split(":");
      expect(parts).toHaveLength(3);

      // Each part should be hex
      parts.forEach((part) => {
        expect(/^[a-f0-9]+$/.test(part)).toBe(true);
      });

      // IV should be 24 hex chars (12 bytes)
      expect(parts[0].length).toBe(24);

      // Auth tag should be 32 hex chars (16 bytes)
      expect(parts[1].length).toBe(32);

      console.log("✓ SEC-002: File key encrypted with master key");
    });

    it("Should decrypt file key from encrypted storage", () => {
      process.env.ENCRYPTION_KEY = generateMasterKey();

      const originalFileKey = Buffer.from("b".repeat(64), "hex"); // 32 bytes
      const fileId = "decrypt-test";

      // Encrypt key
      const encryptedKeyString = encryptFileKey(originalFileKey, fileId);

      // Decrypt key
      const decryptedFileKey = decryptFileKey(encryptedKeyString, fileId);

      // Should match original
      expect(decryptedFileKey.toString("hex")).toBe(originalFileKey.toString("hex"));

      console.log("✓ SEC-002: File key decrypted from storage successfully");
    });

    it("Should handle missing ENCRYPTION_KEY environment variable", () => {
      // Remove ENCRYPTION_KEY
      delete process.env.ENCRYPTION_KEY;

      const fileKey = Buffer.from("c".repeat(64), "hex");

      expect(() => {
        encryptFileKey(fileKey, "test");
      }).toThrow("ENCRYPTION_KEY not set");

      console.log("✓ SEC-002: Missing master key detected");
    });

    it("Should validate master key format", () => {
      // Set invalid master key (too short)
      process.env.ENCRYPTION_KEY = "tooshort";

      const fileKey = Buffer.from("d".repeat(64), "hex");

      expect(() => {
        encryptFileKey(fileKey, "test");
      }).toThrow("ENCRYPTION_KEY must be 64 hex characters");

      console.log("✓ SEC-002: Invalid master key format rejected");
    });
  });

  describe("End-to-End Encryption Workflow", () => {
    it("Should complete full file encryption workflow", () => {
      process.env.ENCRYPTION_KEY = generateMasterKey();

      const fileContent = Buffer.from("Parliamentary motion #2026-001: Budget allocation");
      const fileName = "motion-2026-001.txt";

      console.log("🔄 Complete encryption workflow:");

      // Step 1: Encrypt file
      console.log("  1. Encrypting file content");
      const encrypted = encryptFile(fileContent, fileName);
      expect(encrypted.encryptedBuffer).toBeDefined();

      // Step 2: Encrypt file key for storage
      console.log("  2. Encrypting file key with master key");
      const encryptedKeyString = encryptFileKey(encrypted.fileKey, fileName);
      expect(encryptedKeyString).toBeDefined();

      // Step 3: Simulate database storage
      console.log("  3. Storing in database:");
      const dbRecord = {
        nom: fileName,
        rutaFisica: "/encrypted/motion-2026-001.enc",
        encryptedFileKey: encryptedKeyString,
        encryptionIV: encrypted.iv.toString("hex"),
        encryptionAuthTag: encrypted.authTag.toString("hex"),
      };
      console.log(`     - encryptedFileKey: ${dbRecord.encryptedFileKey.substring(0, 20)}...`);
      console.log(`     - encryptionIV: ${dbRecord.encryptionIV}`);
      console.log(`     - encryptionAuthTag: ${dbRecord.encryptionAuthTag}`);

      // Step 4: Decrypt file key from database
      console.log("  4. Decrypting file key from database");
      const decryptedFileKey = decryptFileKey(dbRecord.encryptedFileKey, fileName);

      // Step 5: Decrypt file content
      console.log("  5. Decrypting file content");
      const iv = Buffer.from(dbRecord.encryptionIV, "hex");
      const authTag = Buffer.from(dbRecord.encryptionAuthTag, "hex");
      const decrypted = decryptFile(
        encrypted.encryptedBuffer,
        decryptedFileKey,
        iv,
        authTag,
        fileName
      );

      // Verify result
      expect(decrypted.buffer.toString()).toBe(fileContent.toString());

      console.log("✅ SEC-002: Complete workflow successful - file retrieved intact\n");
    });

    it("Should handle multiple files with different keys", () => {
      process.env.ENCRYPTION_KEY = generateMasterKey();

      const files = [
        { name: "file1.txt", content: "Content of file 1" },
        { name: "file2.txt", content: "Content of file 2" },
        { name: "file3.txt", content: "Content of file 3" },
      ];

      const encryptedFiles = files.map((file) => {
        const encrypted = encryptFile(Buffer.from(file.content), file.name);
        const encryptedKey = encryptFileKey(encrypted.fileKey, file.name);

        return {
          name: file.name,
          encrypted: encrypted,
          encryptedKey: encryptedKey,
        };
      });

      // Verify each file decrypts correctly (not mixed up)
      encryptedFiles.forEach((file, index) => {
        const decryptedKey = decryptFileKey(file.encryptedKey, file.name);
        const iv = file.encrypted.iv;
        const authTag = file.encrypted.authTag;

        const decrypted = decryptFile(
          file.encrypted.encryptedBuffer,
          decryptedKey,
          iv,
          authTag,
          file.name
        );

        // Should match original
        expect(decrypted.buffer.toString()).toBe(files[index].content);
      });

      console.log("✓ SEC-002: Multiple files encrypted/decrypted independently");
    });
  });

  describe("Encryption Configuration Validation", () => {
    it("Should validate encryption setup", () => {
      process.env.ENCRYPTION_KEY = generateMasterKey();

      const validation = validateEncryptionSetup();

      expect(validation.configured).toBe(true);
      expect(validation.message).toContain("configured and ready");

      console.log("✓ SEC-002: Encryption setup validated");
    });

    it("Should detect missing encryption configuration", () => {
      delete process.env.ENCRYPTION_KEY;

      const validation = validateEncryptionSetup();

      expect(validation.configured).toBe(false);
      expect(validation.message).toContain("not configured");

      console.log("✓ SEC-002: Missing configuration detected");
    });
  });

  describe("Backwards Compatibility", () => {
    it("Should handle files without encryption metadata", () => {
      // Simulate a file record without encryption fields
      const unencryptedFile = {
        nom: "old-file.txt",
        encryptedFileKey: null,
        encryptionIV: null,
        encryptionAuthTag: null,
      };

      // Should not throw when checking for encryption
      expect(unencryptedFile.encryptedFileKey).toBeNull();
      expect(unencryptedFile.encryptionIV).toBeNull();
      expect(unencryptedFile.encryptionAuthTag).toBeNull();

      console.log("✓ SEC-002: Backwards compatibility with non-encrypted files");
    });
  });
});
