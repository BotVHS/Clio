/**
 * App de camp del Dia D — format de dates, hores i xifres (PUR, sense React).
 * Totes les hores es mostren a l'hora oficial de Catalunya (Europe/Madrid), encara que el
 * dispositiu tingui una altra zona configurada.
 */

export const ZONA = "Europe/Madrid";

const fmtHora = new Intl.DateTimeFormat("ca-ES", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fmtData = new Intl.DateTimeFormat("ca-ES", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" });
const fmtDataLlarga = new Intl.DateTimeFormat("ca-ES", { timeZone: ZONA, weekday: "long", day: "numeric", month: "long" });
const fmtNombre = new Intl.NumberFormat("ca-ES");
const fmtPct = new Intl.NumberFormat("ca-ES", { maximumFractionDigits: 1, minimumFractionDigits: 0 });

function aDate(d: Date | string | number): Date {
  return d instanceof Date ? d : new Date(d);
}

/** "07:42" a l'hora de Catalunya. */
export function hora(d: Date | string | number): string {
  return fmtHora.format(aDate(d));
}

/** "YYYY-MM-DD" a l'hora de Catalunya. */
export function dataLocal(d: Date | string | number): string {
  const parts = fmtData.formatToParts(aDate(d));
  const v = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${v("year")}-${v("month")}-${v("day")}`;
}

/**
 * Ha arribat ja la franja «hh:mm» del dia de l'elecció? Compta la data, no només l'hora:
 * la vigília no toca cap franja i l'endemà (escrutini de matinada) ja han passat totes.
 */
export function franjaArribada(hhmm: string, dataEleccio: string, ara: number = Date.now()): boolean {
  const avui = dataLocal(ara);
  const dia = dataEleccio.slice(0, 10);
  if (avui !== dia) return avui > dia;
  return hhmm <= hora(ara);
}

/** "diumenge, 23 de maig" */
export function dataLlarga(d: Date | string | number): string {
  return fmtDataLlarga.format(aDate(d));
}

export function nombre(n: number | null | undefined): string {
  return n == null ? "—" : fmtNombre.format(n);
}

/** 0.4123 → "41,2 %" */
export function percentatge(fraccio: number | null | undefined): string {
  return fraccio == null || !Number.isFinite(fraccio) ? "—" : `${fmtPct.format(fraccio * 100)} %`;
}

/** Minuts sencers transcorreguts des d'un instant (mai negatius). */
export function minutsDes(d: Date | string | number, ara: number = Date.now()): number {
  return Math.max(0, Math.floor((ara - aDate(d).getTime()) / 60_000));
}

/** "ara mateix", "fa 4 min", "fa 2 h", "fa 3 dies". */
export function fa(d: Date | string | number, ara: number = Date.now()): string {
  const s = Math.max(0, Math.round((ara - aDate(d).getTime()) / 1000));
  if (s < 45) return "ara mateix";
  const m = Math.round(s / 60);
  if (m < 60) return `fa ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `fa ${h} h`;
  const dies = Math.floor(h / 24);
  return dies === 1 ? "fa 1 dia" : `fa ${dies} dies`;
}

/** Durada en minuts llegible: 4 → "4 min", 75 → "1 h 15 min". */
export function durada(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Mida d'un fitxer: 1536 → "1,5 kB", 3_100_000 → "3 MB". */
export function mida(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${fmtPct.format(bytes / 1024)} kB`;
  return `${fmtPct.format(bytes / (1024 * 1024))} MB`;
}

/** "HH:mm" → minuts des de mitjanit. */
export function minutsDeHora(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Identificador de client per a la idempotència (compleix /^[A-Za-z0-9_:.-]{8,80}$/). */
export function nouClientId(prefix: string): string {
  const net = prefix.replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 16) || "c";
  const rnd =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
  return `${net}-${rnd}`;
}

/** Telèfon E.164 sense "+" (com arriba del servidor) → enllaços tel:, sms: i wa.me. */
export function enllacosTelefon(tel: string | null | undefined): { tel: string; sms: (cos?: string) => string; whatsapp: (cos?: string) => string } | null {
  const net = (tel ?? "").replace(/[^\d]/g, "");
  if (net.length < 9) return null;
  const amb = `+${net}`;
  return {
    tel: `tel:${amb}`,
    sms: (cos) => `sms:${amb}${cos ? `?&body=${encodeURIComponent(cos)}` : ""}`,
    whatsapp: (cos) => `https://wa.me/${net}${cos ? `?text=${encodeURIComponent(cos)}` : ""}`,
  };
}
