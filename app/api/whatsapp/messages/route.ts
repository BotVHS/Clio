import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWhatsAppAdmin } from "@/lib/whatsapp-auth";
import { errorResponse } from "@/lib/api-utils";

export async function GET(req: NextRequest) {
  const guard = await requireWhatsAppAdmin();
  if (!guard.ok) return errorResponse(guard.error, "FORBIDDEN", guard.status);

  const { searchParams } = new URL(req.url);
  const cursor = searchParams.get("cursor");
  const jid = searchParams.get("jid");
  const limit = Math.min(parseInt(searchParams.get("limit") || "50"), 200);

  const where = jid ? { jid } : {};
  const items = await prisma.whatsAppMessage.findMany({
    where,
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    orderBy: { createdAt: "desc" },
  });

  const hasMore = items.length > limit;
  if (hasMore) items.pop();

  return NextResponse.json({
    items,
    nextCursor: hasMore ? items[items.length - 1].id : null,
  });
}
