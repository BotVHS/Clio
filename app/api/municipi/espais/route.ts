import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { listUserEspais } from "@/lib/municipi-access";

/** GET /api/municipi/espais — municipis dels quals l'usuari de la sessió és membre. */
export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  return NextResponse.json(await listUserEspais(session.user.id));
}
