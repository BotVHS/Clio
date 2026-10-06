import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DiputacioTabs } from "@/components/institucions/DiputacioTabs";

export default async function DiputacioLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const diputacio = await prisma.diputacio.findUnique({ where: { slug } });
  if (!diputacio) notFound();

  return (
    <div className="pt-[52px]">
      <DiputacioTabs slug={diputacio.slug} nom={diputacio.nom} colorPrimari={diputacio.colorPrimari} />
      <div className="px-16 sm:px-28 py-20 sm:py-24">{children}</div>
    </div>
  );
}
