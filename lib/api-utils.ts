import { NextResponse } from "next/server";
import { auth } from "./auth";
import { logger } from "./logger";
export function errorResponse(message: string, code: string, status: number) {
  return NextResponse.json({ error: message, code }, { status });
}

export function zodErrorResponse(error: { issues: Array<{ message: string }> }) {
  const message = error.issues.map((e) => e.message).join(", ");
  return errorResponse(message, "VALIDATION_ERROR", 400);
}

export async function getAuthSession() {
  const session = await auth();
  if (!session?.user) {
    return null;
  }
  return session;
}

export function withAuth(
  handler: (
    req: Request,
    context: { params: Record<string, string> }
  ) => Promise<NextResponse>
) {
  return async (
    req: Request,
    context: { params: Record<string, string> }
  ) => {
    const session = await getAuthSession();
    if (!session) {
      return errorResponse("No autenticat", "UNAUTHORIZED", 401);
    }

    try {
      return await handler(req, context);
    } catch (error) {
      logger.error({ error, url: req.url, method: req.method }, "API error");
      return errorResponse("Error intern del servidor", "INTERNAL_ERROR", 500);
    }
  };
}
