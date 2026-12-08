import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import { cloturerCommandeImpayee } from "@/modules/caisses/actions";

/** Fiche commande : le client est parti sans payer. Annulée, commentaire, signée par le code. */
export function SectionCommandeImpayee({
  restaurantId,
  commandeId,
}: {
  restaurantId: string;
  commandeId: string;
}) {
  return (
    <Carte>
      <TitreCarte>Commande non payée</TitreCarte>
      <DescriptionCarte>
        Le client est parti sans payer ? Terminez la commande : elle passe en « annulée » avec votre
        commentaire, et votre code employé indique qui l&apos;a fait.
      </DescriptionCarte>
      <div className="mt-4">
        <FormulaireSimple
          action={cloturerCommandeImpayee.bind(null, restaurantId, commandeId)}
          nom="Terminer la commande non payée"
          libelleBouton="Terminer la commande"
          champs={[
            { type: "texte", name: "commentaire", libelle: "Commentaire (facultatif)" },
            {
              type: "texte",
              name: "code",
              libelle: "Code employé",
              inputMode: "numeric",
              secret: true,
            },
          ]}
        />
      </div>
    </Carte>
  );
}
