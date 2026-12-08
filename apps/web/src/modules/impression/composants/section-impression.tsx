import { DOCUMENTS_IMPRESSION, STATUTS_IMPRESSION } from "@restoeat/shared";
import { Badge, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { formaterHeure } from "@/lib/dates";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import { imprimerDocument } from "@/modules/impression/actions";
import { imprimantesRestaurant, travauxImpression } from "@/modules/impression/requetes";

/** Fiche commande : impression à la demande et suivi des bons de cette commande. */
export async function SectionImpression({
  restaurantId,
  commandeId,
  fuseau,
}: {
  restaurantId: string;
  commandeId: string;
  fuseau: string;
}) {
  const [imprimantes, travaux] = await Promise.all([
    imprimantesRestaurant(restaurantId),
    travauxImpression(restaurantId, { commandeId, limite: 20 }),
  ]);
  const disponibles = imprimantes.filter((i) => i.actif);
  const etiquettes = disponibles.some((i) => i.usage === "etiquette");
  if (disponibles.length === 0 && travaux.length === 0) return null;
  return (
    <Carte>
      <TitreCarte>Impression</TitreCarte>
      <DescriptionCarte>
        Un document déjà imprimé ressort avec la mention « DUPLICATA ».
      </DescriptionCarte>
      {travaux.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-1 text-sm" aria-label="Impressions de la commande">
          {travaux.map((travail) => (
            <li key={travail.id} className="flex flex-wrap items-center gap-2">
              <span>
                {formaterHeure(travail.cree_le, fuseau)} · {DOCUMENTS_IMPRESSION[travail.document]}
              </span>
              <Badge
                ton={
                  travail.statut === "imprime"
                    ? "succes"
                    : travail.statut === "erreur"
                      ? "danger"
                      : "neutre"
                }
              >
                {STATUTS_IMPRESSION[travail.statut]}
              </Badge>
              {travail.duplicata ? <Badge>Duplicata</Badge> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {disponibles.length > 0 ? (
        <div className="mt-4">
          <FormulaireSimple
            action={imprimerDocument.bind(null, restaurantId, commandeId)}
            nom="Imprimer un document"
            libelleBouton="Imprimer"
            champs={[
              {
                type: "liste",
                name: "document",
                libelle: "Document",
                options: [
                  { valeur: "ticket_client", libelle: DOCUMENTS_IMPRESSION.ticket_client },
                  {
                    valeur: "ticket_preparation",
                    libelle: DOCUMENTS_IMPRESSION.ticket_preparation,
                  },
                  ...(etiquettes ? [{ valeur: "etiquette", libelle: "Étiquettes" }] : []),
                ],
              },
              {
                type: "liste",
                name: "imprimanteId",
                libelle: "Imprimante",
                options: disponibles.map((i) => ({
                  valeur: i.id,
                  libelle: `${i.nom}${i.usage === "etiquette" ? " (étiquettes)" : ""}`,
                })),
              },
            ]}
          />
        </div>
      ) : null}
    </Carte>
  );
}
