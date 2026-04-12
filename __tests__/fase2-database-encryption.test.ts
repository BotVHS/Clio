/**
 * FASE 2: Database Field Encryption Security Fix
 *
 * Tests para validar:
 * 1. SEC-003: Database field encryption (PII protection)
 * 2. Batch field encryption/decryption
 * 3. Sensitive field handling
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  encryptField,
  decryptField,
  encryptFields,
  decryptFields,
  validateEncryptionSetup,
  isEncrypted,
} from "../lib/database-encryption";

describe("FASE 2: SEC-003 Database Field Encryption", () => {
  beforeEach(() => {
    // Set master key for tests
    process.env.ENCRYPTION_KEY =
      "0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20".substring(0, 64);
  });

  describe("Individual Field Encryption", () => {
    it("Should encrypt an email field", () => {
      const email = "user@example.com";
      const encrypted = encryptField(email, "email");

      // Should be in format: iv:authTag:encryptedData
      const parts = encrypted.split(":");
      expect(parts).toHaveLength(3);

      // IV should be 24 hex chars (12 bytes)
      expect(parts[0].length).toBe(24);

      // Auth tag should be 32 hex chars (16 bytes)
      expect(parts[1].length).toBe(32);

      // Encrypted data should be present
      expect(parts[2].length).toBeGreaterThan(0);

      console.log("✓ SEC-003: Email field encrypted successfully");
    });

    it("Should encrypt and decrypt email field correctly", () => {
      const email = "john.doe@parliament.cat";
      const encrypted = encryptField(email, "email");
      const decrypted = decryptField(encrypted, "email");

      expect(decrypted).toBe(email);
      console.log("✓ SEC-003: Email field encrypted and decrypted");
    });

    it("Should encrypt a name field", () => {
      const name = "Joan Garcia i López";
      const encrypted = encryptField(name, "name");

      // Encrypted value should be different
      expect(encrypted).not.toBe(name);

      // Should decrypt correctly
      const decrypted = decryptField(encrypted, "name");
      expect(decrypted).toBe(name);

      console.log("✓ SEC-003: Name field encrypted and decrypted");
    });

    it("Should encrypt numeric strings correctly", () => {
      const phone = "+34612345678";
      const encrypted = encryptField(phone, "phone");
      const decrypted = decryptField(encrypted, "phone");

      expect(decrypted).toBe(phone);
      console.log("✓ SEC-003: Phone number encrypted and decrypted");
    });

    it("Should encrypt special characters in fields", () => {
      const text =
        "Motió 2026-001: Reforma de l'article 45 (urgència!) - €500K";
      const encrypted = encryptField(text, "text");
      const decrypted = decryptField(encrypted, "text");

      expect(decrypted).toBe(text);
      console.log("✓ SEC-003: Special characters preserved in encryption");
    });

    it("Should reject tampering with encrypted field", () => {
      const email = "tamper@test.com";
      const encrypted = encryptField(email, "email");

      // Tamper with encrypted data
      const parts = encrypted.split(":");
      parts[2] = (parseInt(parts[2].substring(0, 2), 16) + 1)
        .toString(16)
        .padStart(2, "0") + parts[2].substring(2);
      const tampered = parts.join(":");

      // Decryption should fail
      expect(() => {
        decryptField(tampered, "email");
      }).toThrow();

      console.log("✓ SEC-003: Tampered field detected and rejected");
    });
  });

  describe("Batch Field Encryption", () => {
    it("Should encrypt multiple user fields", () => {
      const user = {
        email: "alice@parliament.cat",
        name: "Alice Martí",
        phone: "+34698765432",
      };

      const encrypted = encryptFields(user);

      // All fields should be encrypted
      expect(isEncrypted(encrypted.email)).toBe(true);
      expect(isEncrypted(encrypted.name)).toBe(true);
      expect(isEncrypted(encrypted.phone)).toBe(true);

      // Original values should not match
      expect(encrypted.email).not.toBe(user.email);
      expect(encrypted.name).not.toBe(user.name);
      expect(encrypted.phone).not.toBe(user.phone);

      console.log("✓ SEC-003: Multiple user fields encrypted");
    });

    it("Should decrypt multiple user fields correctly", () => {
      const user = {
        email: "bob@parliament.cat",
        name: "Bob Sanchez",
        phone: "+34687654321",
      };

      // Encrypt
      const encrypted = encryptFields(user);

      // Decrypt
      const decrypted = decryptFields(encrypted);

      // Should match original
      expect(decrypted.email).toBe(user.email);
      expect(decrypted.name).toBe(user.name);
      expect(decrypted.phone).toBe(user.phone);

      console.log("✓ SEC-003: Multiple fields encrypted and decrypted");
    });

    it("Should handle null/empty fields in batch", () => {
      const user = {
        email: "carol@parliament.cat",
        name: "",
        phone: null as any,
      };

      const encrypted = encryptFields(user);

      // Null/empty should be preserved
      expect(encrypted.name).toBe("");
      expect(encrypted.phone).toBeNull();

      // Email should be encrypted
      expect(isEncrypted(encrypted.email)).toBe(true);

      console.log("✓ SEC-003: Null/empty fields handled correctly");
    });

    it("Should handle partial decryption of mixed fields", () => {
      const data = {
        encrypted_email: encryptField("user@test.com", "email"),
        plain_username: "john_doe",
        encrypted_phone: encryptField("+34600000000", "phone"),
      };

      const decrypted = decryptFields(data);

      // Encrypted fields should be decrypted
      expect(decrypted.encrypted_email).toBe("user@test.com");
      expect(decrypted.encrypted_phone).toBe("+34600000000");

      // Plain text field passed through
      expect(decrypted.plain_username).toBe("john_doe");

      console.log("✓ SEC-003: Mixed encrypted/plain fields handled");
    });
  });

  describe("Field Detection", () => {
    it("Should detect encrypted field format", () => {
      const email = "detect@test.com";
      const encrypted = encryptField(email, "email");

      expect(isEncrypted(encrypted)).toBe(true);
      console.log("✓ SEC-003: Encrypted format detected");
    });

    it("Should reject non-encrypted formats", () => {
      expect(isEncrypted("plain-text@example.com")).toBe(false);
      expect(isEncrypted("a:b:c")).toBe(false); // Not hex
      expect(isEncrypted(null)).toBe(false);
      expect(isEncrypted(undefined)).toBe(false);
      expect(isEncrypted("")).toBe(false);

      console.log("✓ SEC-003: Non-encrypted formats rejected");
    });
  });

  describe("User Data Protection", () => {
    it("Should encrypt full user profile", () => {
      const userProfile = {
        email: "anna@parliament.cat",
        name: "Anna Valls i Serra",
        phone: "+34612341234",
      };

      console.log("🔄 User profile encryption:");
      console.log(`  Original email: ${userProfile.email}`);

      // Encrypt for database storage
      const encrypted = encryptFields(userProfile);

      console.log(`  Encrypted email: ${encrypted.email.substring(0, 30)}...`);
      console.log(`  Encrypted name: ${encrypted.name.substring(0, 30)}...`);
      console.log(`  Encrypted phone: ${encrypted.phone.substring(0, 30)}...`);

      // Verify all encrypted
      expect(isEncrypted(encrypted.email)).toBe(true);
      expect(isEncrypted(encrypted.name)).toBe(true);
      expect(isEncrypted(encrypted.phone)).toBe(true);

      // Decrypt for user lookup
      const decrypted = decryptFields(encrypted);

      console.log(`  Decrypted email: ${decrypted.email}`);
      expect(decrypted).toEqual(userProfile);

      console.log("✅ SEC-003: User profile encrypted and decrypted\n");
    });

    it("Should prevent plaintext disclosure in database backups", () => {
      const user = {
        email: "secret@parliament.cat",
        name: "Secret User",
        phone: "+34699999999",
      };

      // Simulate database backup (encrypted form)
      const backup = encryptFields(user);

      // Attacker with backup cannot read PII
      expect(backup.email).not.toContain("@");
      expect(backup.email).not.toContain("parliament");
      expect(backup.name).not.toContain("Secret");
      expect(backup.phone).not.toContain("+34");

      // Only master key holder can decrypt
      const decrypted = decryptFields(backup);
      expect(decrypted.email).toBe(user.email);

      console.log(
        "✓ SEC-003: Encrypted backup protects against unauthorized access"
      );
    });
  });

  describe("Configuration Validation", () => {
    it("Should validate encryption setup", () => {
      const validation = validateEncryptionSetup();

      expect(validation.configured).toBe(true);
      expect(validation.message).toContain("configured and ready");

      console.log("✓ SEC-003: Encryption setup validated");
    });

    it("Should detect missing encryption key", () => {
      delete process.env.ENCRYPTION_KEY;

      const validation = validateEncryptionSetup();

      expect(validation.configured).toBe(false);
      expect(validation.message).toContain("not configured");

      console.log("✓ SEC-003: Missing encryption key detected");
    });
  });

  describe("Performance", () => {
    it("Should encrypt/decrypt fields efficiently", () => {
      const field = "performance.test@parliament.cat";

      const startEncrypt = performance.now();
      const encrypted = encryptField(field, "email");
      const encryptTime = performance.now() - startEncrypt;

      const startDecrypt = performance.now();
      const decrypted = decryptField(encrypted, "email");
      const decryptTime = performance.now() - startDecrypt;

      expect(decrypted).toBe(field);
      expect(encryptTime).toBeLessThan(10); // <10ms
      expect(decryptTime).toBeLessThan(10); // <10ms

      console.log(`✓ SEC-003: Field encryption: ${encryptTime.toFixed(2)}ms`);
      console.log(`✓ SEC-003: Field decryption: ${decryptTime.toFixed(2)}ms`);
    });

    it("Should batch encrypt many fields efficiently", () => {
      const users = Array.from({ length: 100 }, (_, i) => ({
        email: `user${i}@parliament.cat`,
        name: `User ${i}`,
        phone: `+3460${String(i).padStart(7, "0")}`,
      }));

      const start = performance.now();
      const encrypted = users.map((u) => encryptFields(u));
      const time = performance.now() - start;

      expect(encrypted).toHaveLength(100);
      expect(time).toBeLessThan(500); // <500ms for 300 fields

      console.log(
        `✓ SEC-003: Batch encrypted 300 fields in ${time.toFixed(2)}ms`
      );
    });
  });
});
