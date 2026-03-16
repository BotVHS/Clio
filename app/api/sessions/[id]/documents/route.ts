import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { writeFile, mkdir, unlink } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";

const MAX_SIZE = 20 * 1024 * 1024; // 20 MB
const ALLOWED_TYPES = ["application/pdf"];

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) return errorResponse("Cap fitxer rebut", "BAD_REQUEST", 400);
    if (!ALLOWED_TYPES.includes(file.type)) return errorResponse("Només s'accepten PDFs", "BAD_REQUEST", 400);
    if (file.size > MAX_SIZE) return errorResponse("El fitxer supera els 20 MB", "BAD_REQUEST", 400);

    // Ensure the session exists
    const sessio = await prisma.sessio.findUnique({ where: { id: params.id }, select: { id: true, documents: true } });
    if (!sessio) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);

    // Sanitize filename
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const fileName = `${Date.now()}_${safeName}`;
    const uploadDir = join(process.cwd(), "public", "uploads", "sessions", params.id);

    if (!existsSync(uploadDir)) await mkdir(uploadDir, { recursive: true });

    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(join(uploadDir, fileName), buffer);

    const fileUrl = `/uploads/sessions/${params.id}/${fileName}`;

    const updated = await prisma.sessio.update({
      where: { id: params.id },
      data: { documents: { push: fileUrl } },
      select: { documents: true },
    });

    return NextResponse.json({ url: fileUrl, documents: updated.documents }, { status: 201 });
  } catch (error) {
    logger.error({ error }, "Error uploading document");
    return errorResponse("Error pujant el document", "UPLOAD_ERROR", 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const { url } = await req.json() as { url: string };
    if (!url) return errorResponse("URL obligatòria", "BAD_REQUEST", 400);

    const sessio = await prisma.sessio.findUnique({ where: { id: params.id }, select: { documents: true } });
    if (!sessio) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);

    if (!sessio.documents.includes(url)) return errorResponse("Document no trobat", "NOT_FOUND", 404);

    // Delete file from disk
    try {
      const filePath = join(process.cwd(), "public", url);
      await unlink(filePath);
    } catch {
      // File may not exist on disk — continue anyway
    }

    const updated = await prisma.sessio.update({
      where: { id: params.id },
      data: { documents: { set: sessio.documents.filter((d) => d !== url) } },
      select: { documents: true },
    });

    return NextResponse.json({ documents: updated.documents });
  } catch (error) {
    logger.error({ error }, "Error deleting document");
    return errorResponse("Error eliminant el document", "DELETE_ERROR", 500);
  }
}
