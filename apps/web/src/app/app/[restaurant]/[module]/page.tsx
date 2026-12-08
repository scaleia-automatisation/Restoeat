import { notFound } from "next/navigation";
import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { entreeParSegment } from "@/modules/restaurants/navigation";
import { exigerContexte } from "@/modules/restaurants/requetes";

/**
 * Modules pas encore construits : page clairement marquée « à venir », sans fausses données.
 * Chaque module remplace cette page par la sienne au bloc indiqué.
 */
export default async function PageModuleAVenir({
  params,
}: {
  params: Promise<{ restaurant: string; module: string }>;
}) {
  const { restaurant, module } = await params;
  const entree = entreeParSegment(module);
  if (!entree || !entree.blocAVenir) notFound();
  if (!(await exigerContexte(restaurant, entree.permission))) return null;
  return (
    <>
      <h1 className="text-2xl font-bold">{entree.libelle}</h1>
      <Carte>
        <TitreCarte>Bientôt disponible</TitreCarte>
        <DescriptionCarte>
          Ce module arrive à l&apos;étape {entree.blocAVenir} de la construction de Restoeat.
        </DescriptionCarte>
      </Carte>
    </>
  );
}
