import {
  formaterMontant,
  MONTANTS_FIDELITE,
  POINTS_PAR_TRANCHE,
  POINTS_REDUCTION,
  type Devise,
} from "@restoeat/shared";
import { Badge, Bouton, BandeauCarte, Carte, DescriptionCarte } from "@/components/ui";
import { basculerFidelite } from "../actions";
import { fideliteActive } from "../requetes";

/** Paramètres : règle des points de fidélité, à activer ou arrêter (R16.7). */
export async function SectionFidelite({
  restaurantId,
  devise,
}: {
  restaurantId: string;
  devise: Devise;
}) {
  const active = await fideliteActive(restaurantId);
  const tranche = formaterMontant(MONTANTS_FIDELITE[devise], devise);
  return (
    <Carte id="fidelite">
      <BandeauCarte
        complement={
          <Badge ton={active ? "succes" : "neutre"}>{active ? "Activés" : "Désactivés"}</Badge>
        }
      >
        Points de fidélité
      </BandeauCarte>
      <DescriptionCarte>
        Chaque tranche de {tranche} payée donne {POINTS_PAR_TRANCHE} points au client. Avec{" "}
        {POINTS_REDUCTION} points, il a {tranche} de réduction sur une commande suivante.
      </DescriptionCarte>
      <form action={basculerFidelite.bind(null, restaurantId, !active)} className="mt-4">
        <Bouton type="submit" variante="secondaire">
          {active ? "Désactiver les points" : "Activer les points"}
        </Bouton>
      </form>
      {active ? null : (
        <p className="mt-2 text-sm text-texte-doux">
          Les points déjà gagnés sont gardés et reviennent si vous réactivez la fidélité.
        </p>
      )}
    </Carte>
  );
}
