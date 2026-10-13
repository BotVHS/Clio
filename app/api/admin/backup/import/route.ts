import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { getBackupDir, importUploadedBackup } from "@/lib/backup";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── Importació d'un fitxer de backup ──────────────────────────────────────────
// Pujada a trossos (un backup pot fer GB): PUT ?id=<hex32>&index=N amb el tros
// com a cos binari, i POST { id } per acabar. El fitxer resultant es verifica
// i queda a la llista de backups, des d'on es pot restaurar.

const CHUNK_SIZE = 8 * 1024 * 1024; // ha de coincidir amb SistemaPanel
const ID_RE = /^[a-f0-9]{32}$/;

function partPath(id: string): string {
  // Ocult i acabat en .tmp: pruneOldBackups() l'esborra si queda orfe més d'un dia
  return path.join(getBackupDir(), `.upload-${id}.tmp`);
}

async function requireAdmin() {
  const session = await auth();
  if (!session?.user) return { error: errorResponse("No autenticat", "UNAUTHORIZED", 401) };
  if (session.user.role !== "ADMIN") return { error: errorResponse("Només un administrador pot importar backups", "FORBIDDEN", 403) };
  return { session };
}

export async function PUT(req: NextRequest) {
  const { error } = await requireAdmin();
  if (error) return error;

  const id = req.nextUrl.searchParams.get("id") ?? "";
  const index = Number(req.nextUrl.searchParams.get("index"));
  if (!ID_RE.test(id) || !Number.isSafeInteger(index) || index < 0) {
    return errorResponse("Paràmetres de pujada no vàlids", "VALIDATION_ERROR", 400);
  }
  const cl = Number(req.headers.get("content-length"));
  if (cl > CHUNK_SIZE) return errorResponse("Tros massa gran", "CHUNK_TOO_LARGE", 413);

  const data = Buffer.from(await req.arrayBuffer());
  if (data.length === 0 || data.length > CHUNK_SIZE) return errorResponse("Mida de tros incorrecta", "VALIDATION_ERROR", 400);

  const file = partPath(id);
  await fs.mkdir(getBackupDir(), { recursive: true });
  const current = (await fs.stat(file).catch(() => null))?.size ?? 0;
  const offset = index * CHUNK_SIZE;
  if (offset > current) return errorResponse("Falten trossos anteriors", "CHUNK_OUT_OF_ORDER", 409);
  // Reintent d'un tros: es descarta el que hi hagués a partir d'aquí
  if (offset < current) await fs.truncate(file, offset);
  await fs.appendFile(file, data);

  return NextResponse.json({ index, bytes: data.length });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAdmin();
  if (error) return error;

  const body = await req.json().catch(() => null) as { id?: unknown; fileName?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!ID_RE.test(id)) return errorResponse("Identificador de pujada no vàlid", "VALIDATION_ERROR", 400);
  const file = partPath(id);
  const st = await fs.stat(file).catch(() => null);
  if (!st) return errorResponse("Pujada no trobada", "NOT_FOUND", 404);

  const result = await importUploadedBackup(file);
  await audit({
    userId: session.user.id, userEmail: session.user.email, action: "BACKUP_IMPORTED", resource: "Backup",
    details: {
      originalName: typeof body?.fileName === "string" ? body.fileName.slice(0, 200) : null,
      sizeBytes: st.size, name: result.name, tableCount: result.tableCount, error: result.error,
    },
    outcome: result.ok ? "SUCCESS" : "FAILURE", severity: result.ok ? "WARN" : "ERROR",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  }).catch(() => null);

  if (!result.ok) return errorResponse(result.error || "El fitxer no és un backup vàlid", "INVALID_BACKUP", 400);
  return NextResponse.json({ name: result.name, tableCount: result.tableCount });
}
