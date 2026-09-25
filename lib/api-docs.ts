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

      // Drive: chunked (resumable) upload for large files
      "/drive/upload/init": {
        post: {
          summary: "Start chunked upload",
          description:
            "Start a resumable chunked upload (for files above the simple multipart limit). The parent folder requires edit access; quota is reserved up front.",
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
                    mida: { type: "integer", description: "Total size in bytes" },
                    mimetype: { type: "string" },
                    chunkSize: { type: "integer" },
                    parentId: { type: "string" },
                    esCompartit: { type: "boolean" },
                    relativePath: { type: "string", description: "Relative path for folder uploads (missing folders are created)" },
                  },
                  required: ["nom", "mida"],
                },
              },
            },
          },
          responses: {
            201: { description: "Upload session created: { uploadId, chunkSize, totalChunks, received: [] }" },
            400: { description: "Invalid request" },
            401: { description: "Not authenticated" },
            403: { description: "Insufficient permissions on the parent folder" },
            404: { description: "Parent folder not found" },
            507: { description: "Quota or disk space exceeded" },
          },
        },
      },

      "/drive/upload/{uploadId}/chunk": {
        put: {
          summary: "Upload chunk",
          description: "Upload one chunk as a raw binary body (streamed to disk). Its size must match the expected chunk size.",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: "uploadId", in: "path", required: true, schema: { type: "string" } },
            { name: "index", in: "query", required: true, schema: { type: "integer", minimum: 0 }, description: "Zero-based chunk index" },
          ],
          requestBody: {
            required: true,
            content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } },
          },
          responses: {
            200: { description: "Chunk stored: { index, bytes }" },
            400: { description: "Invalid index or chunk size mismatch" },
            401: { description: "Not authenticated" },
            404: { description: "Upload session not found or expired" },
            409: { description: "Upload already completed, completing or aborting" },
            413: { description: "Chunk too large" },
          },
        },
      },

      "/drive/upload/{uploadId}/complete": {
        post: {
          summary: "Complete chunked upload",
          description: "Assemble the received chunks and create the DriveNode. Idempotent once completed.",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          parameters: [{ name: "uploadId", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            201: { description: "File created: { uploaded: [{ id, nom, mida }], errors: [] }" },
            401: { description: "Not authenticated" },
            404: { description: "Upload session not found or expired" },
            409: { description: "Missing chunks (response includes `missing`) or upload being completed" },
          },
        },
      },

      "/drive/upload/{uploadId}": {
        get: {
          summary: "Chunked upload status",
          description: "Session status (received chunks) to resume an interrupted upload.",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          parameters: [{ name: "uploadId", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            200: { description: "{ uploadId, nom, mida, chunkSize, totalChunks, received, completing, completed }" },
            401: { description: "Not authenticated" },
            404: { description: "Upload session not found" },
          },
        },
        delete: {
          summary: "Abort chunked upload",
          description: "Abort the upload, delete received chunks and release the reserved quota.",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          parameters: [{ name: "uploadId", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            204: { description: "Aborted (or session already gone)" },
            401: { description: "Not authenticated" },
            409: { description: "Upload already completed or being completed" },
          },
        },
      },

      "/drive/thumb/{id}": {
        get: {
          summary: "File thumbnail",
          description:
            "JPEG thumbnail of a file (images and PDFs rendered on the fly and cached). Same access checks as preview. Supports ETag / If-None-Match.",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "w", in: "query", schema: { type: "integer", enum: [160, 320, 640], default: 320 }, description: "Width bucket" },
          ],
          responses: {
            200: { description: "image/jpeg" },
            304: { description: "Not modified" },
            401: { description: "Not authenticated" },
            403: { description: "Insufficient permissions" },
            404: { description: "No thumbnail available (client should fall back to an icon or preview)" },
          },
        },
      },

      "/drive/recent": {
        get: {
          summary: "Recent files",
          description: "Most recently modified files (own files and Espai Comú), newest first.",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
            { name: "before", in: "query", schema: { type: "string", format: "date-time" }, description: "Only files with updatedAt < before (pagination cursor)" },
          ],
          responses: {
            200: { description: "List of drive nodes" },
            400: { description: "Invalid limit or before" },
            401: { description: "Not authenticated" },
          },
        },
      },

      "/drive/shared-with-me": {
        get: {
          summary: "Shared with me",
          description:
            "Nodes shared with the current user (USER shares, or GRUP shares of groups the user belongs to). Excludes trashed nodes, expired shares and own nodes; returns the highest permission per node.",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          responses: {
            200: { description: "List of drive nodes with the effective permission" },
            401: { description: "Not authenticated" },
          },
        },
      },

      "/drive/shares": {
        get: {
          summary: "List my shares",
          description: "Shares (public links, users and groups) of the current user's nodes. Admins can pass all=1 to list everyone's.",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: "tipus", in: "query", schema: { type: "string", enum: ["PUBLIC", "USER", "GRUP"] } },
            { name: "expired", in: "query", schema: { type: "string", enum: ["1", "0"] }, description: "1 = only expired, 0 = only active" },
            { name: "all", in: "query", schema: { type: "string", enum: ["1"] }, description: "Admins only" },
          ],
          responses: {
            200: { description: "List of shares" },
            400: { description: "Invalid tipus" },
            401: { description: "Not authenticated" },
          },
        },
      },

      "/drive/shares/{id}": {
        patch: {
          summary: "Update share expiry",
          description: "Change a share's expiry. Only the node owner or an admin.",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { expiresAt: { type: "string", format: "date-time", nullable: true } },
                  required: ["expiresAt"],
                },
              },
            },
          },
          responses: {
            200: { description: "{ success, id, expiresAt }" },
            400: { description: "Invalid expiresAt" },
            401: { description: "Not authenticated" },
            404: { description: "Share not found" },
          },
        },
        delete: {
          summary: "Revoke share",
          description: "Revoke a share. Only the node owner or an admin.",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            200: { description: "Share revoked" },
            401: { description: "Not authenticated" },
            404: { description: "Share not found" },
          },
        },
      },

      "/drive/versions/purge": {
        post: {
          summary: "Purge old versions",
          description:
            "Permanently delete file versions older than N days (own files; admins can pass all=true). Versions do not count towards quota.",
          tags: ["Drive"],
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    olderThanDays: { type: "integer", minimum: 1 },
                    all: { type: "boolean", description: "Admins only" },
                  },
                  required: ["olderThanDays"],
                },
              },
            },
          },
          responses: {
            200: { description: "{ deleted, freedBytes }" },
            400: { description: "Invalid request" },
            401: { description: "Not authenticated" },
            403: { description: "all=true requires admin" },
            429: { description: "Rate limited" },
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
