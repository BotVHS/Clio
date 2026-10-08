"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { ArrowUpRight, Info, KeyRound, ShieldCheck, Users } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import type { MembreDTO } from "@/lib/programa/types";
import { Avatar, CHIP, CardLabel, EmptyState, SectionHeader, formatData } from "../ui";
import type { ProgramaCtx } from "./ProgramaWorkspace";

/** Permisos de l'espai que governen el programa (Configuració → rols i permisos). */
const PERMISOS_PROGRAMA: { nom: string; desc: string }[] = [
  { nom: "Programa electoral", desc: "Veure el programa (Veure) o crear i desenvolupar punts, idees, mesures i material (Editar)." },
  { nom: "Aprovar (cap de llista)", desc: "Aprovar punts com a definitius, retornar-los, reobrir-los i aprovar el programa." },
  { nom: "Coordinar el programa", desc: "Crear programes, gestionar eixos, configuració i estat del programa." },
  { nom: "Assistent IA del programa", desc: "Fer servir l'assistent IA als punts i al programa." },
  { nom: "Eliminar", desc: "Esborrar punts i programes arxivats." },
];

/** Pes per ordenar: cap de llista, coordinació, edició, lectura. */
const pes = (m: MembreDTO) => (m.potAprovar ? 0 : m.potCoordinar ? 1 : m.potEditar ? 2 : 3);

function Insignies({ m }: { m: MembreDTO }) {
  return (
    <span className="inline-flex flex-wrap gap-4">
      {m.potAprovar && <span className={`${CHIP} text-red-700 bg-red-50 border-red-200`}>Aprova (cap de llista)</span>}
      {m.potCoordinar && <span className={`${CHIP} text-slate-700 bg-slate-50 border-slate-200`}>Coordina</span>}
      {m.potEditar ? (
        <span className={`${CHIP} text-emerald-700 bg-emerald-50 border-emerald-200`}>Edita</span>
      ) : (
        <span className={`${CHIP} text-text-secondary bg-background border-border`}>Només lectura</span>
      )}
    </span>
  );
}

/**
 * Equip del programa (només lectura): els membres de l'espai municipal amb accés
 * al programa. L'accés i els rols es gestionen a Usuaris i a Configuració de l'espai.
 */
export function EquipTab({ ctx }: { ctx: ProgramaCtx }) {
  const { programa } = ctx;
  const { basePath, can, rolNom, nom } = useMunicipi();
  const { data: session } = useSession();
  const jo = session?.user?.id;
  const membres = programa.membres.slice().sort((a, b) => pes(a) - pes(b) || a.name.localeCompare(b.name, "ca"));
  const potUsuaris = can("membres");
  const potPermisos = can("permisos", "EDIT");

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-16">
      <div className="xl:col-span-2 space-y-12">
        <SectionHeader icon={Users} title="Equip del programa" count={membres.length} />
        {membres.length === 0 ? (
          <EmptyState icon={Users} title="Encara no hi ha ningú a l'equip">
            Els membres de l&apos;espai amb el permís «Programa electoral» hi apareixeran automàticament.
          </EmptyState>
        ) : (
          <div className="bg-surface border border-border rounded-card shadow-card overflow-x-auto">
            <table className="w-full text-[12px] min-w-[560px]">
              <thead>
                <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-text-tertiary border-b border-border bg-background/60">
                  <th scope="col" className="px-14 py-9">Membre</th>
                  <th scope="col" className="px-14 py-9">Rol a l&apos;espai</th>
                  <th scope="col" className="px-14 py-9">Al programa</th>
                  <th scope="col" className="px-14 py-9">Des de</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {membres.map((m) => (
                  <tr key={m.id} className="hover:bg-background/60">
                    <td className="px-14 py-10">
                      <div className="flex items-center gap-10">
                        <Avatar nom={m.name} size={28} />
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-text-primary truncate">
                            {m.name}
                            {m.userId === jo && <span className="text-[11px] text-text-tertiary font-normal"> (tu)</span>}
                          </p>
                          <p className="text-[11px] text-text-tertiary truncate">{m.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-14 py-10 text-text-secondary">{m.rolNom}</td>
                    <td className="px-14 py-10"><Insignies m={m} /></td>
                    <td className="px-14 py-10 text-text-tertiary whitespace-nowrap">{formatData(m.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rolNom && (
          <p className="text-[11px] text-text-tertiary flex items-center gap-5">
            <ShieldCheck size={11} aria-hidden /> El teu rol a {nom}: <span className="font-medium text-text-secondary">{rolNom}</span>
          </p>
        )}
      </div>

      <div className="space-y-16">
        <Card>
          <CardLabel icon={KeyRound}>Accés i rols</CardLabel>
          <p className="text-[12px] text-text-secondary leading-relaxed">
            L&apos;equip del programa són els membres de l&apos;espai municipal amb accés al programa. Qui hi entra i què hi pot fer
            depèn del rol de cadascú a l&apos;espai: es gestiona a{" "}
            {potUsuaris ? (
              <Link href={`${basePath}/usuaris`} className="text-brand font-medium hover:underline">Usuaris</Link>
            ) : (
              <span className="font-medium text-text-primary">Usuaris</span>
            )}{" "}
            i a{" "}
            {potPermisos ? (
              <Link href={`${basePath}/configuracio`} className="text-brand font-medium hover:underline">Configuració → rols i permisos</Link>
            ) : (
              <span className="font-medium text-text-primary">Configuració → rols i permisos</span>
            )}
            .
          </p>
          <ul className="mt-12 space-y-10">
            {PERMISOS_PROGRAMA.map((p) => (
              <li key={p.nom}>
                <p className="text-[12px] font-semibold text-text-primary">«{p.nom}»</p>
                <p className="text-[11px] text-text-tertiary mt-2">{p.desc}</p>
              </li>
            ))}
          </ul>
          {(potUsuaris || potPermisos) ? (
            <div className="flex flex-wrap gap-8 mt-14 pt-10 border-t border-border">
              {potUsuaris && (
                <Link href={`${basePath}/usuaris`} className="inline-flex items-center gap-4 text-[12px] font-medium text-brand hover:underline">
                  Gestionar usuaris <ArrowUpRight size={12} aria-hidden />
                </Link>
              )}
              {potPermisos && (
                <Link href={`${basePath}/configuracio`} className="inline-flex items-center gap-4 text-[12px] font-medium text-brand hover:underline">
                  Rols i permisos <ArrowUpRight size={12} aria-hidden />
                </Link>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-text-tertiary mt-14 pt-10 border-t border-border flex items-start gap-5">
              <Info size={11} className="mt-[1px] flex-shrink-0" aria-hidden />
              Per canviar l&apos;accés d&apos;algú, adreça&apos;t a un administrador del municipi.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
