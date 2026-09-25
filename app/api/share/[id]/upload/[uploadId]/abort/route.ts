// POST /api/share/[id]/upload/<uploadId>/abort — avorta la pujada (equivalent a DELETE
// /api/share/[id]/upload/<uploadId>, per a clients que no poden enviar DELETE).
import { NextRequest } from "next/server";
import { abortFileRequestUpload } from "@/lib/drive-file-request-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; uploadId: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const { id, uploadId } = await params;
  return abortFileRequestUpload(req, id, uploadId);
}
