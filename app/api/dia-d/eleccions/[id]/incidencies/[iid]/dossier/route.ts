/**
 * GET /api/dia-d/eleccions/[id]/incidencies/[iid]/dossier?idioma=ca|es — dossier PDF de
 * reclamació (diad.exportar VIEW i diad.incidencies VIEW). Inclou les plantilles aplicables
 * (la de la incidència i T-08) emplenades, la cronologia, les evidències amb SHA-256, els
 * recomptes de la mesa i la checklist. El DNI només hi surt amb diad.persones.dni.
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { hasPermission } from "@/lib/permissions";
import { audit } from "@/lib/audit-logger";
import { errorResponse } from "@/lib/api-utils";
import { CAPCALERES_DIAD, carregaEleccio, desxifra, metaReq, noTrobat } from "@/lib/diad";
import { codiMesa, dataIso, dataLocal, horaLocal } from "@/lib/diad-core";
import { ACCIONS, tipusIncidencia } from "@/lib/diad-incidencies";
import { emplenaPlantilla, emplenaText, variablesDeContext } from "@/lib/diad-plantilles";
import { itemChecklist } from "@/lib/diad-checklists";
import { renderDossier, type DossierDades } from "@/lib/diad-dossier";
import { resolAmbitMunicipi } from "@/lib/diad-territori";
import { DIAD_ETIQUETES } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Params = { params: { id: string; iid: string } };

// Data LOCAL (no UTC): un fet a les 00:30 del dia següent sortia amb la data del dia anterior
const fmt = (d: Date) => `${dataLocal(d)} ${horaLocal(d)}`;

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.exportar", "VIEW");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  if (!(await hasPermission(user.id, user.role, "diad.incidencies", "VIEW"))) return errorResponse("Cal permís per veure incidències", "FORBIDDEN", 403);
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const inc = await prisma.diaDIncidencia.findFirst({ where: { id: params.iid, eleccioId: e.id }, include: { mesa: { include: { colegi: true } }, fitxers: { orderBy: { createdAt: "asc" } }, missatges: { orderBy: { createdAt: "asc" } } } });
  if (!inc) return noTrobat("Incidència");
  const idioma = req.nextUrl.searchParams.get("idioma") === "es" ? "es" : "ca";
  const ambDni = await hasPermission(user.id, user.role, "diad.persones.dni", "VIEW");
  const [persona, propia, escalats, recomptes, checklist] = await Promise.all([
    inc.creadaPerPersonaId ? prisma.diaDPersona.findUnique({ where: { id: inc.creadaPerPersonaId }, select: { nom: true, dniXifrat: true, rolPrincipal: true } }) : null,
    prisma.diaDCandidatura.findFirst({ where: { eleccioId: e.id, propia: true }, select: { sigles: true, nom: true } }),
    prisma.diaDEscalat.findMany({ where: { entitat: "INCIDENCIA", entitatId: inc.id }, orderBy: { at: "asc" } }),
    inc.mesaId ? prisma.diaDRecompte.findMany({ where: { mesaId: inc.mesaId }, include: { linies: { include: { candidatura: { select: { sigles: true } } } } } }) : [],
    inc.mesaId ? prisma.diaDChecklistResposta.findMany({ where: { mesaId: inc.mesaId, valor: "NO" } }) : [],
  ]);
  const tipus = tipusIncidencia(inc.codi);
  const municipiNom = resolAmbitMunicipi(inc.municipiIne).nom ?? inc.municipiIne;
  const vars = {
    ...variablesDeContext({
      persona: persona ? { nom: persona.nom, rol: persona.rolPrincipal, dni: ambDni ? desxifra(persona.dniXifrat, "diad.dni") : null } : undefined,
      candidatura: propia ? propia.nom : null,
      mesa: inc.mesa ? { ...inc.mesa, municipiNom } : null,
      colegi: inc.mesa?.colegi ?? null,
      eleccio: { nom: e.nom, data: e.data },
      ara: inc.ocorregudaAt,
      idioma,
    }),
    descripcio: inc.descripcio,
    fets: inc.descripcio,
    article: tipus?.base,
    eleccio: e.nom,
    data: dataIso(e.data),
  };
  const ids = Array.from(new Set([...(tipus?.plantilles ?? ["T-02"]), "T-08"]));
  const plantilles = ids.map((pid) => emplenaPlantilla(pid, vars, idioma)).filter((p): p is NonNullable<typeof p> => !!p);
  if (tipus?.fragment) {
    const f = emplenaText(tipus.fragment, vars);
    plantilles.unshift({ id: "Fragment", titol: idioma === "es" ? "Descripción predefinida" : "Descripció predefinida", text: f.text, pendents: f.pendents });
  }
  const cronologia = [
    { at: fmt(inc.ocorregudaAt), text: idioma === "es" ? "Hechos" : "Fets" },
    { at: fmt(inc.createdAt), text: idioma === "es" ? "Registro en la app" : "Registre a l'app" },
    ...escalats.map((s) => ({ at: fmt(s.at), text: `${s.motiu}: ${s.deNivell} → ${s.aNivell}` })),
    // El dossier és per presentar a la Junta Electoral: mai les notes internes de coordinació
    ...inc.missatges.filter((m) => !m.intern).map((m) => ({ at: fmt(m.createdAt), text: `${m.autorNom ?? "—"}: ${m.text}` })),
    ...(inc.resoltaAt ? [{ at: fmt(inc.resoltaAt), text: `${DIAD_ETIQUETES.estatTriatge[inc.estat]}${inc.resolucio ? `: ${inc.resolucio}` : ""}` }] : []),
  ];
  const dades: DossierDades = {
    idioma,
    generatAt: fmt(new Date()),
    generatPer: user.name ?? user.email,
    eleccio: { nom: e.nom, data: dataIso(e.data) },
    mesa: inc.mesa ? { codi: codiMesa(inc.mesa), colegi: inc.mesa.colegi?.nom ?? null, adreca: inc.mesa.colegi?.adreca ?? null, municipi: municipiNom } : null,
    incidencia: {
      codi: inc.codi,
      titol: inc.titol,
      gravetat: DIAD_ETIQUETES.gravetat[inc.gravetat],
      fase: DIAD_ETIQUETES.fase[inc.fase],
      estat: DIAD_ETIQUETES.estatTriatge[inc.estat],
      ocorregudaAt: fmt(inc.ocorregudaAt),
      descripcio: inc.descripcio,
      protestaFormulada: inc.protestaFormulada,
      consignadaActa: inc.consignadaActa,
      reclamacioJE: inc.reclamacioJE,
      base: tipus?.base ?? null,
      accions: (tipus?.accions ?? []).map((a) => ACCIONS[a]),
      resolucio: inc.resolucio,
    },
    plantilles,
    cronologia,
    evidencies: inc.fitxers.map((f) => ({ id: f.id, tipus: f.tipusDocument, sha256: f.sha256, sha256Original: f.sha256Original, capturatAt: f.capturatAt ? fmt(f.capturatAt) : null, mida: f.mida })),
    recomptes: recomptes.map((r) => ({ font: DIAD_ETIQUETES.fontRecompte[r.font], votants: r.votants, nuls: r.nuls, blanc: r.blanc, linies: r.linies.map((l) => ({ sigles: l.candidatura.sigles, vots: l.vots })) })),
    checklistNo: checklist.map((c) => ({ id: c.itemId, text: itemChecklist(c.itemId)?.text ?? c.itemId, base: itemChecklist(c.itemId)?.base ?? "" })),
  };
  const pdf = await renderDossier(dades);
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_DOSSIER_PDF", resource: "DiaDIncidencia", resourceId: inc.id, details: { eleccioId: e.id, idioma, ambDni }, ...metaReq(req) });
  return new NextResponse(new Uint8Array(pdf), {
    headers: { ...CAPCALERES_DIAD, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="dossier-${inc.codi}-${inc.id.slice(-6)}.pdf"` },
  });
}
