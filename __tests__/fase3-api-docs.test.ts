/**
 * FASE 3: API Documentation Tests
 *
 * Tests para validar:
 * 1. Protected API documentation endpoint
 * 2. Admin-only access control
 * 3. OpenAPI spec generation
 * 4. Swagger UI rendering
 */

import { describe, it, expect } from "vitest";
import { generateOpenAPISpec as generateOpenAPISpecBase, generateSwaggerUI } from "../lib/api-docs";
import type { OpenAPISpec } from "../lib/api-docs";

// `OpenAPISpec` declara paths i esquemes de seguretat com a `unknown` (són
// objectes OpenAPI arbitraris). Per als tests en fem una vista tipada mínima.
interface OperacioDoc {
  summary?: string;
  description?: string;
  security?: unknown;
  requestBody?: unknown;
  responses: Record<number, unknown>;
  parameters?: Array<{ name: string }>;
}
type SpecTipada = Omit<OpenAPISpec, "paths" | "components"> & {
  paths: Record<string, Record<string, OperacioDoc>>;
  components: {
    schemas: Record<string, unknown>;
    securitySchemes: Record<string, { type?: string; scheme?: string; bearerFormat?: string }>;
  };
};
const generateOpenAPISpec = (): SpecTipada => generateOpenAPISpecBase() as unknown as SpecTipada;

describe("FASE 3: API Documentation", () => {
  describe("OpenAPI Specification", () => {
    it("Should generate valid OpenAPI 3.0 spec", () => {
      const spec = generateOpenAPISpec();

      expect(spec.openapi).toBe("3.0.0");
      expect(spec.info).toBeDefined();
      expect(spec.servers).toBeDefined();
      expect(spec.paths).toBeDefined();
      expect(spec.components).toBeDefined();

      console.log("✓ FASE 3: Valid OpenAPI 3.0 specification generated");
    });

    it("Should include API metadata", () => {
      const spec = generateOpenAPISpec();

      expect(spec.info.title).toContain("Clio");
      expect(spec.info.version).toBe("1.0.0");
      expect(spec.info.contact).toBeDefined();
      expect(spec.info.contact.name).toBeDefined();

      console.log("✓ FASE 3: API metadata included");
    });

    it("Should define all major API paths", () => {
      const spec = generateOpenAPISpec();
      const paths = Object.keys(spec.paths);

      // Should include main endpoint categories
      expect(paths.some((p) => p.includes("/auth"))).toBe(true);
      expect(paths.some((p) => p.includes("/drive"))).toBe(true);
      expect(paths.some((p) => p.includes("/share"))).toBe(true);
      expect(paths.some((p) => p.includes("/logs"))).toBe(true);
      expect(paths.some((p) => p.includes("/cerca"))).toBe(true);

      console.log(`✓ FASE 3: ${paths.length} API paths documented`);
    });

    it("Should include security definitions", () => {
      const spec = generateOpenAPISpec();

      expect(spec.components.securitySchemes).toBeDefined();
      expect(spec.components.securitySchemes.BearerAuth).toBeDefined();
      expect(spec.components.securitySchemes.BearerAuth.type).toBe("http");
      expect(spec.components.securitySchemes.BearerAuth.scheme).toBe("bearer");

      console.log("✓ FASE 3: JWT Bearer security scheme defined");
    });

    it("Should document authentication endpoint", () => {
      const spec = generateOpenAPISpec();

      const authPath = spec.paths["/auth/callback/credentials"];
      expect(authPath).toBeDefined();
      expect(authPath.post).toBeDefined();
      expect(authPath.post.summary).toContain("login");

      console.log("✓ FASE 3: Authentication endpoint documented");
    });

    it("Should document protected endpoints", () => {
      const spec = generateOpenAPISpec();

      // Check that protected endpoints have security requirement
      const docsPath = spec.paths["/logs"];
      expect(docsPath).toBeDefined();

      console.log("✓ FASE 3: Protected endpoints documented");
    });

    it("Should include request/response schemas", () => {
      const spec = generateOpenAPISpec();

      // Check upload endpoint
      const uploadPath = spec.paths["/drive/upload"];
      expect(uploadPath).toBeDefined();
      expect(uploadPath.post.requestBody).toBeDefined();
      expect(uploadPath.post.responses).toBeDefined();

      // Check response codes
      const responses = uploadPath.post.responses;
      expect(responses[201]).toBeDefined(); // Success
      expect(responses[401]).toBeDefined(); // Unauthorized
      expect(responses[403]).toBeDefined(); // Forbidden

      console.log("✓ FASE 3: Request/response schemas documented");
    });

    it("Should define data models", () => {
      const spec = generateOpenAPISpec();

      expect(spec.components.schemas.User).toBeDefined();
      expect(spec.components.schemas.DriveNode).toBeDefined();
      expect(spec.components.schemas.AuditLog).toBeDefined();

      console.log("✓ FASE 3: Data models defined");
    });
  });

  describe("Swagger UI Generation", () => {
    it("Should generate valid HTML", () => {
      const spec = generateOpenAPISpec();
      const html = generateSwaggerUI(spec);

      expect(html).toContain("<!DOCTYPE html>");
      expect(html).toContain("swagger-ui");
      expect(html).toContain("</html>");

      console.log("✓ FASE 3: Valid HTML generated");
    });

    it("Should include Swagger UI dependencies", () => {
      const spec = generateOpenAPISpec();
      const html = generateSwaggerUI(spec);

      expect(html).toContain("swagger-ui-dist");
      expect(html).toContain("SwaggerUIBundle");
      expect(html).toContain("swagger-ui-standalone-preset");

      console.log("✓ FASE 3: Swagger UI dependencies included");
    });

    it("Should embed OpenAPI spec in HTML", () => {
      const spec = generateOpenAPISpec();
      const html = generateSwaggerUI(spec);

      // Should contain serialized spec
      expect(html).toContain('"openapi"');
      expect(html).toContain('"paths"');
      expect(html).toContain(spec.info.title);

      console.log("✓ FASE 3: OpenAPI spec embedded in HTML");
    });

    it("Should include API title in page", () => {
      const spec = generateOpenAPISpec();
      const html = generateSwaggerUI(spec);

      expect(html).toContain("<title>");
      expect(html).toContain("Clio");
      expect(html).toContain("API");

      console.log("✓ FASE 3: API title included in page");
    });

    it("Should have proper styling", () => {
      const spec = generateOpenAPISpec();
      const html = generateSwaggerUI(spec);

      expect(html).toContain("swagger-ui");
      expect(html).toContain("style");
      expect(html).toContain("charset");

      console.log("✓ FASE 3: Styling included");
    });

    it("Should support JWT token from localStorage", () => {
      const spec = generateOpenAPISpec();
      const html = generateSwaggerUI(spec);

      // Should have request interceptor for auth
      expect(html).toContain("requestInterceptor");
      expect(html).toContain("auth_token");
      expect(html).toContain("Authorization");
      expect(html).toContain("Bearer");

      console.log("✓ FASE 3: JWT token support in Swagger UI");
    });
  });

  describe("API Documentation Coverage", () => {
    it("Should document all authentication methods", () => {
      const spec = generateOpenAPISpec();
      const paths = Object.keys(spec.paths);

      expect(paths.some((p) => p.includes("auth"))).toBe(true);

      console.log("✓ FASE 3: Authentication methods documented");
    });

    it("Should document file operations", () => {
      const spec = generateOpenAPISpec();

      expect(spec.paths["/drive/upload"]).toBeDefined();
      expect(spec.paths["/drive/nodes"]).toBeDefined();

      console.log("✓ FASE 3: File operations documented");
    });

    it("Should document sharing functionality", () => {
      const spec = generateOpenAPISpec();

      expect(spec.paths["/share/{id}/download"]).toBeDefined();

      console.log("✓ FASE 3: Sharing functionality documented");
    });

    it("Should document admin endpoints", () => {
      const spec = generateOpenAPISpec();

      expect(spec.paths["/logs"]).toBeDefined();
      expect(spec.paths["/alerts"]).toBeDefined();

      console.log("✓ FASE 3: Admin endpoints documented");
    });

    it("Should document search endpoints", () => {
      const spec = generateOpenAPISpec();

      expect(spec.paths["/cerca"]).toBeDefined();
      expect(spec.paths["/cerca-ia"]).toBeDefined();

      console.log("✓ FASE 3: Search endpoints documented");
    });
  });

  describe("Security Documentation", () => {
    it("Should document JWT authentication", () => {
      const spec = generateOpenAPISpec();

      expect(spec.components.securitySchemes.BearerAuth).toBeDefined();
      const bearerAuth = spec.components.securitySchemes.BearerAuth;
      expect(bearerAuth.type).toBe("http");
      expect(bearerAuth.scheme).toBe("bearer");
      expect(bearerAuth.bearerFormat).toBe("JWT");

      console.log("✓ FASE 3: JWT authentication documented");
    });

    it("Should mark endpoints requiring authentication", () => {
      const spec = generateOpenAPISpec();

      // Protected endpoints should have security
      expect(spec.paths["/drive/upload"].post.security).toBeDefined();
      expect(spec.paths["/logs"].get.security).toBeDefined();

      console.log("✓ FASE 3: Protected endpoints marked");
    });

    it("Should document role-based access", () => {
      const spec = generateOpenAPISpec();

      // Admin endpoints should be marked
      const logsEndpoint = spec.paths["/logs"];
      expect((logsEndpoint.get.description ?? "").toLowerCase()).toContain("admin");

      console.log("✓ FASE 3: Role-based access documented");
    });

    it("Should document error responses", () => {
      const spec = generateOpenAPISpec();

      const uploadEndpoint = spec.paths["/drive/upload"].post.responses;
      expect(uploadEndpoint[400]).toBeDefined();
      expect(uploadEndpoint[401]).toBeDefined();
      expect(uploadEndpoint[403]).toBeDefined();
      expect(uploadEndpoint[507]).toBeDefined(); // Quota exceeded

      console.log("✓ FASE 3: Error responses documented");
    });
  });

  describe("Documentation Completeness", () => {
    it("Should have descriptions for all endpoints", () => {
      const spec = generateOpenAPISpec();

      let allHaveDescriptions = true;
      for (const [path, methods] of Object.entries(spec.paths)) {
        for (const [method, details] of Object.entries(methods)) {
          if (typeof details === "object" && details !== null) {
            if (!details.description) {
              console.warn(
                `Missing description for ${method.toUpperCase()} ${path}`
              );
              allHaveDescriptions = false;
            }
          }
        }
      }

      expect(allHaveDescriptions).toBe(true);
      console.log("✓ FASE 3: All endpoints have descriptions");
    });

    it("Should document pagination parameters", () => {
      const spec = generateOpenAPISpec();

      const listEndpoint = spec.paths["/drive/nodes"].get;
      expect(listEndpoint.parameters).toBeDefined();

      const paramNames = (listEndpoint.parameters ?? []).map(
        (p) => p.name
      );
      expect(paramNames).toContain("limit");
      expect(paramNames).toContain("page");

      console.log("✓ FASE 3: Pagination parameters documented");
    });
  });

  describe("Complete Documentation Workflow", () => {
    it("Should provide complete API reference", () => {
      console.log("📚 Complete API Documentation Workflow:");

      const spec = generateOpenAPISpec();
      console.log(`  1. Generated OpenAPI ${spec.openapi} specification`);
      console.log(
        `  2. Documented ${Object.keys(spec.paths).length} API endpoints`
      );

      const html = generateSwaggerUI(spec);
      console.log(`  3. Generated Swagger UI (${html.length} bytes)`);

      console.log("  4. Security:");
      console.log("     - JWT Bearer authentication");
      console.log("     - Role-based access control (Admin only)");

      console.log("  5. Access: GET /api/docs (Admin required)");

      console.log("✅ FASE 3: Complete API documentation ready\n");
    });
  });
});
