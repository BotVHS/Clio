/**
 * API Documentation Service
 * FASE 3: Generate OpenAPI documentation for admin dashboard
 *
 * Provides comprehensive API documentation accessible only to administrators
 */

export interface OpenAPISpec {
  openapi: string;
  info: {
    title: string;
    description: string;
    version: string;
    contact: {
      name: string;
      url: string;
    };
  };
  servers: Array<{
    url: string;
    description: string;
  }>;
  paths: Record<string, Record<string, unknown>>;
  components: {
    schemas: Record<string, unknown>;
    securitySchemes: Record<string, unknown>;
  };
  security: Array<Record<string, string[]>>;
}

/**
 * Generate OpenAPI 3.0 specification for Clio API
 */
export function generateOpenAPISpec(): OpenAPISpec {
  return {
    openapi: "3.0.0",
    info: {
      title: "Clio Parliamentary Management API",
      description:
        "Complete REST API for managing parliamentary documents, interventions, and administrative functions. Secured with JWT authentication.",
      version: "1.0.0",
      contact: {
        name: "Aliança Catalana IT Department",
        url: "https://aliacatalana.cat",
      },
    },
    servers: [
      {
        url: "/api",
        description: "API Server",
      },
    ],
    paths: {
      // Authentication endpoints
      "/auth/callback/credentials": {
        post: {
          summary: "User login",
          description:
            "Authenticate user with email and password. Returns JWT session token.",
          tags: ["Authentication"],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    email: { type: "string", format: "email" },
                    password: { type: "string" },
                  },
                  required: ["email", "password"],
                },
              },
            },
          },
          responses: {
            200: {
              description: "Login successful. Session cookie set.",
            },
            401: {
              description: "Invalid credentials",
            },
            429: {
              description: "Too many login attempts. Rate limited.",
            },
          },
        },
      },

      // Drive endpoints
      "/drive/upload": {
        post: {
          summary: "Upload files",
          description:
            "Upload one or more files to drive. Files are encrypted at rest. Maximum 20 files per request, 3GB per file.",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  properties: {
                    files: {
                      type: "array",
                      items: { type: "string", format: "binary" },
                    },
                    parentId: { type: "string" },
                    esCompartit: { type: "boolean" },
                  },
                },
              },
            },
          },
          responses: {
            201: {
              description: "Files uploaded successfully",
            },
            400: {
              description: "Invalid request or file too large",
            },
            401: {
              description: "Not authenticated",
            },
            403: {
              description: "Insufficient permissions",
            },
            507: {
              description: "Quota exceeded",
            },
          },
        },
      },

      "/drive/nodes": {
        get: {
          summary: "List drive nodes",
          description: "List files and folders in drive with pagination",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          parameters: [
            {
              name: "parentId",
              in: "query",
              schema: { type: "string" },
            },
            {
              name: "page",
              in: "query",
              schema: { type: "integer", default: 1 },
            },
            {
              name: "limit",
              in: "query",
              schema: { type: "integer", default: 50 },
            },
          ],
          responses: {
            200: {
              description: "List of drive nodes",
            },
            401: {
              description: "Not authenticated",
            },
          },
        },
        post: {
          summary: "Create folder",
          description: "Create a new folder in drive",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    nom: { type: "string" },
                    parentId: { type: "string" },
                  },
                  required: ["nom"],
                },
              },
            },
          },
          responses: {
            201: {
              description: "Folder created",
            },
            400: {
              description: "Invalid request",
            },
            401: {
              description: "Not authenticated",
            },
          },
        },
      },

      "/share/{id}/download": {
        get: {
          summary: "Download shared file",
          description:
            "Download a file from a public share link. Automatically decrypts if file is encrypted.",
          tags: ["Share"],
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string" },
              description: "Share token",
            },
          ],
          responses: {
            200: {
              description: "File content",
            },
            404: {
              description: "Share not found or expired",
            },
            410: {
              description: "Share link has expired",
            },
            429: {
              description: "Rate limited",
            },
          },
        },
      },

      // Audit/Admin endpoints
      "/logs": {
        get: {
          summary: "Get audit logs (admin only)",
          description:
            "Retrieve audit logs. Requires ADMIN role. Logs are automatically deleted after 90 days.",
          tags: ["Admin", "Audit"],
          security: [{ BearerAuth: [] }],
          parameters: [
            {
              name: "userId",
              in: "query",
              schema: { type: "string" },
            },
            {
              name: "action",
              in: "query",
              schema: { type: "string" },
            },
            {
              name: "from",
              in: "query",
              schema: { type: "string", format: "date-time" },
            },
            {
              name: "to",
              in: "query",
              schema: { type: "string", format: "date-time" },
            },
            {
              name: "limit",
              in: "query",
              schema: { type: "integer", default: 100 },
            },
          ],
          responses: {
            200: {
              description: "Audit logs",
            },
            401: {
              description: "Not authenticated",
            },
            403: {
              description: "Requires ADMIN role",
            },
          },
        },
      },

      "/alerts": {
        get: {
          summary: "Get system alerts",
          description: "List system alerts for users",
          tags: ["Alerts"],
          parameters: [
            {
              name: "limit",
              in: "query",
              schema: { type: "integer", default: 10 },
            },
          ],
          responses: {
            200: {
              description: "List of alerts",
            },
          },
        },
        post: {
          summary: "Create alert (admin only)",
          description: "Create a new system alert. Requires ADMIN role.",
          tags: ["Admin", "Alerts"],
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    message: { type: "string" },
                    color: {
                      type: "string",
                      enum: ["YELLOW", "GREEN", "RED", "BLUE"],
                    },
                    type: {
                      type: "string",
                      enum: ["BANNER", "MODAL", "TOAST"],
                    },
                    target: {
                      type: "string",
                      enum: ["ALL", "SPECIFIC"],
                    },
                    targetUsers: {
                      type: "array",
                      items: { type: "string" },
                    },
                  },
                  required: ["title", "message"],
                },
              },
            },
          },
          responses: {
            201: {
              description: "Alert created",
            },
            401: {
              description: "Not authenticated",
            },
            403: {
              description: "Requires ADMIN role",
            },
          },
        },
      },

      // Search endpoints
      "/cerca": {
        get: {
          summary: "Search interventions",
          description:
            "Full-text search across parliamentary interventions. Supports filtering and sorting.",
          tags: ["Search"],
          parameters: [
            {
              name: "q",
              in: "query",
              required: true,
              schema: { type: "string" },
              description: "Search query",
            },
            {
              name: "comissio",
              in: "query",
              schema: { type: "string" },
            },
            {
              name: "data_desde",
              in: "query",
              schema: { type: "string", format: "date" },
            },
            {
              name: "data_hasta",
              in: "query",
              schema: { type: "string", format: "date" },
            },
            {
              name: "limit",
              in: "query",
              schema: { type: "integer", default: 50 },
            },
          ],
          responses: {
            200: {
              description: "Search results",
            },
            400: {
              description: "Invalid search query",
            },
          },
        },
      },

      "/cerca-ia": {
        post: {
          summary: "AI-powered semantic search",
          description:
            "Search using AI embeddings for semantic understanding. Powered by LLM.",
          tags: ["Search", "AI"],
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    query: { type: "string" },
                  },
                  required: ["query"],
                },
              },
            },
          },
          responses: {
            200: {
              description: "AI search results",
            },
            401: {
              description: "Not authenticated",
            },
          },
        },
      },
    },
    components: {
      schemas: {
        User: {
          type: "object",
          properties: {
            id: { type: "string" },
            email: { type: "string", format: "email" },
            name: { type: "string" },
            role: { type: "string", enum: ["ADMIN", "ASSESSOR"] },
            active: { type: "boolean" },
          },
        },
        DriveNode: {
          type: "object",
          properties: {
            id: { type: "string" },
            nom: { type: "string" },
            tipus: { type: "string", enum: ["FITXER", "CARPETA"] },
            mida: { type: "integer" },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
        },
        AuditLog: {
          type: "object",
          properties: {
            id: { type: "string" },
            timestamp: { type: "string", format: "date-time" },
            userId: { type: "string" },
            action: { type: "string" },
            resource: { type: "string" },
            outcome: { type: "string", enum: ["SUCCESS", "FAILURE", "ERROR"] },
            severity: { type: "string", enum: ["DEBUG", "INFO", "WARN", "ERROR", "CRITICAL"] },
            ipAddress: { type: "string" },
          },
        },
      },
      securitySchemes: {
        BearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description:
            "JWT token obtained from login. Include in Authorization header: Bearer {token}",
        },
      },
    },
    security: [{ BearerAuth: [] }],
  };
}

/**
 * Generate HTML for Swagger UI
 */
export function generateSwaggerUI(spec: OpenAPISpec): string {
  const specJson = JSON.stringify(spec);
  const escapedSpec = specJson.replace(/</g, "\\u003c").replace(/>/g, "\\u003e");

  return `<!DOCTYPE html>
<html lang="ca">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Clio API Documentation</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@3/swagger-ui.css">
  <style>
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    }
    .swagger-ui .topbar {
      background-color: #1f2937;
    }
    .swagger-ui .info .title {
      color: #1f2937;
    }
    .swagger-ui .btn.execute {
      background-color: #059669;
    }
    .swagger-ui .btn.execute:hover {
      background-color: #047857;
    }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>

  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@3/swagger-ui-bundle.js" charset="UTF-8"></script>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@3/swagger-ui-standalone-preset.js" charset="UTF-8"></script>

  <script>
    window.onload = function() {
      const spec = JSON.parse('${escapedSpec}');

      window.ui = SwaggerUIBundle({
        spec: spec,
        dom_id: '#swagger-ui',
        presets: [
          SwaggerUIBundle.presets.apis,
          SwaggerUIStandalonePreset
        ],
        layout: "BaseLayout",
        deepLinking: true,
        plugins: [
          SwaggerUIBundle.plugins.DownloadUrl
        ],
        requestInterceptor: (request) => {
          const token = localStorage.getItem('auth_token');
          if (token) {
            request.headers.Authorization = 'Bearer ' + token;
          }
          return request;
        },
      });
    };
  </script>
</body>
</html>`;
}
