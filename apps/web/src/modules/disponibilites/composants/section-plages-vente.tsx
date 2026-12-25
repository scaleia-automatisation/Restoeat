import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import {
  ajouterPlageVente,
  modifierPlageVente,
  supprimerPlageVente,
} from "@/modules/disponibilites/actions";
import { FormulairePlage } from "@/modules/disponibilites/composants/formulaire-plage";
import { LignePlageVente } from "@/modules/disponibilites/composants/ligne-plage-vente";

/** Heures pendant lesquelles un produit peut être vendu (R6.7). Sans plage : toujours. */
export function SectionPlagesVente({
  restaurantId,
  produitId,
  plages,
}: {
  restaurantId: string;
  produitId: string;
  plages: { id: string; jours: number[]; debut: string; fin: string }[];
}) {
  return (
    <Carte>
      <TitreCarte>Plages de vente</TitreCarte>
      <DescriptionCarte>
        Par exemple un petit-déjeuner vendu seulement de 07:00 à 11:00. Sans plage, le produit est
        vendu pendant toutes les heures d&apos;ouverture.
      </DescriptionCarte>
      {plages.length > 0 ? (
        <ul className="mt-4 flex flex-col gap-3" aria-label="Plages de vente">
          {plages.map((plage) => (
            <LignePlageVente
              key={plage.id}
              plage={plage}
              enregistrer={modifierPlageVente.bind(null, restaurantId, produitId, plage.id)}
              supprimer={supprimerPlageVente.bind(null, restaurantId, produitId, plage.id)}
            />
          ))}
        </ul>
      ) : null}
      <div className={plages.length > 0 ? "mt-4 border-t border-bordure pt-4" : "mt-4"}>
        {plages.length > 0 ? <h3 className="mb-3 font-semibold">Ajouter une plage</h3> : null}
        <FormulairePlage
          action={ajouterPlageVente.bind(null, restaurantId, produitId)}
          avecMode={false}
          nom="Nouvelle plage de vente"
          libelleBouton="Ajouter la plage de vente"
          champs={["debut", "fin"]}
        />
      </div>
    </Carte>
  );
}
