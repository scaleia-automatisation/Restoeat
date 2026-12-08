import type { Metadata } from "next";
import { monnaieDeDevise, nomDevise, paysParCode } from "@restoeat/shared";
import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { modifierInfosRestaurant } from "@/modules/restaurants/actions";
import { FormulaireInfosRestaurant } from "@/modules/restaurants/composants/formulaire-infos-restaurant";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Paramètres" };

export default async function PageParametres({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "parametres.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const pays = paysParCode(restaurant.pays);

  return (
    <>
      <h1 className="text-2xl font-bold">Paramètres</h1>
      <Carte>
        <TitreCarte>Informations du restaurant</TitreCarte>
        <DescriptionCarte>
          Utilisées sur les tickets, les factures et la vitrine en ligne.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireInfosRestaurant
            action={modifierInfosRestaurant.bind(null, restaurant.id)}
            initial={{
              nom: restaurant.nom,
              raisonSociale: restaurant.raisonSociale ?? "",
              numeroEntreprise: restaurant.numeroEntreprise ?? "",
              numeroTva: restaurant.numeroTva ?? "",
              adresse: restaurant.adresse ?? "",
              codePostal: restaurant.codePostal ?? "",
              ville: restaurant.ville ?? "",
              telephone: restaurant.telephone ?? "",
              emailContact: restaurant.emailContact ?? "",
              monnaie: monnaieDeDevise(restaurant.devise),
              heureDebutJournee: restaurant.heureDebutJournee,
            }}
          />
        </div>
      </Carte>
      <Carte>
        <TitreCarte>Pays et fuseau horaire</TitreCarte>
        <DescriptionCarte>
          {pays?.nom ?? restaurant.pays} · {nomDevise(restaurant.devise)} · fuseau{" "}
          {restaurant.fuseauHoraire}. Pour changer de pays, contactez le support.
        </DescriptionCarte>
      </Carte>
    </>
  );
}
