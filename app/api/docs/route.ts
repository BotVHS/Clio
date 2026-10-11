/**
 * GET /api/docs — API Documentation (Admin Only)
 * FASE 3: Protected API documentation with Swagger UI
 *
 * Accessible only to authenticated administrators
 */

import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { generateOpenAPISpec, generateSwaggerUI } from "@/lib/api-docs";

export async function GET(_req: NextRequest) {
  // Check authentication
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  // Check authorization: only ADMIN role allowed
  if (session.user.role !== "ADMIN") {
    return errorResponse(
      "Sense permisos per accedir a la documentació",
      "FORBIDDEN",
      403
    );
  }

  // Generate OpenAPI specification
  const spec = generateOpenAPISpec();

  // Generate Swagger UI HTML
  const html = generateSwaggerUI(spec);

  // Return HTML response
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=3600", // Cache for 1 hour
      "X-Content-Type-Options": "nosniff",
    },
  });
}
