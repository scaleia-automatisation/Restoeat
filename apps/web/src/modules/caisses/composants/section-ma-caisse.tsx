import Link from "next/link";
import { formaterMontant, montantPourSaisie, type Devise } from "@restoeat/shared";
import { Badge, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { formaterHeure } from "@/lib/dates";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import { ouvrirSession } from "@/modules/caisses/actions";
import { caissesRestaurant, maSessionOuverte } from "@/modules/caisses/requetes";

/** En tête de la page Caisse : la caisse de l'employé connecté (ouverture, état, clôture). */
export async function SectionMaCaisse({
  restaurantId,
  slug,
  devise,
  fuseau,
}: {
  restaurantId: string;
  slug: string;
  devise: Devise;
  fuseau: string;
}) {
  const [caisses, session] = await Promise.all([
    caissesRestaurant(restaurantId),
    maSessionOuverte(restaurantId),
  ]);
  const actives = caisses.filter((caisse) => caisse.actif);
  if (actives.length === 0) return null;
  if (session) {
    const caisse = caisses.find((c) => c.id === session.caisse_id);
    return (
      <Carte>
        <TitreCarte className="flex items-center gap-2">
          Ma caisse : {caisse?.nom ?? ""} <Badge ton="succes">Ouverte</Badge>
        </TitreCarte>
        <DescriptionCarte>
          Ouverte à {formaterHeure(session.ouverte_le, fuseau)} avec un fond de{" "}
          {formaterMontant(session.fond_initial, devise)}. Vos encaissements y sont rattachés.
        </DescriptionCarte>
        <Link
          href={`/app/${slug}/caisse/sessions/${session.id}`}
          className="mt-3 inline-flex h-10 items-center rounded-xl border border-bordure px-4 text-sm font-medium hover:bg-surface-relief"
        >
          Voir et clôturer ma caisse
        </Link>
      </Carte>
    );
  }
  return (
    <Carte>
      <TitreCarte className="flex items-center gap-2">
        Ma caisse <Badge ton="alerte">Fermée</Badge>
      </TitreCarte>
      <DescriptionCarte>
        Ouvrez votre caisse avec votre code employé avant d&apos;encaisser. Chacun encaisse sur sa
        propre caisse : on sait toujours qui a fait quoi.
      </DescriptionCarte>
      <div className="mt-4">
        <FormulaireSimple
          action={ouvrirSession.bind(null, restaurantId)}
          nom="Ouvrir ma caisse"
          libelleBouton="Ouvrir ma caisse"
          champs={[
            {
              type: "liste",
              name: "caisseId",
              libelle: "Caisse",
              options: actives.map((c) => ({ valeur: c.id, libelle: c.nom })),
            },
            {
              type: "texte",
              name: "fond",
              libelle: "Fond de caisse",
              inputMode: "decimal",
              defaut: montantPourSaisie(actives[0]?.fond_defaut ?? 0, devise),
            },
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
