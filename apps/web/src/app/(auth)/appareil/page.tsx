import type { Metadata } from "next";
import { FormulaireAppairage } from "@/modules/preparation/composants/formulaire-appairage";

export const metadata: Metadata = { title: "Appairer un écran" };

export default async function PageAppareil({
  searchParams,
}: {
  searchParams: Promise<{ revoque?: string }>;
}) {
  const { revoque } = await searchParams;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Appairer un écran</h1>
        <p className="mt-1 text-texte-doux">
          {revoque
            ? "Cet appareil n'est plus relié à un écran. Saisissez un nouveau code."
            : "Dans l'espace restaurant, ouvrez Réglages des écrans, choisissez l'écran puis créez un code."}
        </p>
      </div>
      <FormulaireAppairage />
    </div>
  );
}
