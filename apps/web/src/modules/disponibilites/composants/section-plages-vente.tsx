import { JOURS_SEMAINE } from "@restoeat/shared";
import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { ajouterPlageVente, supprimerPlageVente } from "@/modules/disponibilites/actions";
import { FormulairePlage } from "@/modules/disponibilites/composants/formulaire-plage";

const NOM_JOUR = new Map<number, string>(JOURS_SEMAINE.map((jour) => [jour.valeur, jour.libelle]));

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
        <ul className="mt-4 flex flex-col gap-2 text-sm" aria-label="Plages de vente">
          {plages.map((plage) => (
            <li key={plage.id}>
              <form
                action={supprimerPlageVente.bind(null, restaurantId, produitId, plage.id)}
                className="flex flex-wrap items-center gap-2"
              >
                <span className="font-medium">
                  {plage.debut} – {plage.fin}
                </span>
                <span className="text-texte-doux">
                  {plage.jours.length === 7
                    ? "tous les jours"
                    : plage.jours.map((jour) => NOM_JOUR.get(jour)).join(", ")}
                </span>
                <button
                  type="submit"
                  className="text-texte-doux hover:text-danger"
                  aria-label={`Supprimer la plage ${plage.debut} – ${plage.fin}`}
                >
                  ×
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-4">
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
