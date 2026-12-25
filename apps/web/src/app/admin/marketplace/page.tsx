import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import {
  ajouterCategorieCuisine,
  ajouterMiseEnAvant,
  basculerCategorieCuisine,
  retirerMiseEnAvant,
} from "@/modules/marketplace/actions";
import { adminMarketplace } from "@/modules/marketplace/requetes";
import { libelleJours, optionsNombre } from "@/lib/options-nombre";

export const metadata: Metadata = { title: "Marketplace" };

const FUSEAU = "Africa/Dakar";

export default async function PageAdminMarketplace() {
  const { cuisines, misesEnAvant } = await adminMarketplace();
  return (
    <>
      <h1 className="text-2xl font-bold">Catégories et mises en avant</h1>
      <Carte>
        <TitreCarte>Catégories de cuisine</TitreCarte>
        <DescriptionCarte>
          Chaque restaurant en choisit trois au maximum. Une catégorie désactivée disparaît de la
          recherche sans être retirée des restaurants.
        </DescriptionCarte>
        <ul className="mt-4 divide-y divide-bordure" aria-label="Catégories de cuisine">
          {cuisines.map((cuisine) => (
            <li key={cuisine.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span className="flex items-center gap-2">
                <span className="font-medium">{cuisine.nom}</span>
                <span className="text-sm text-texte-doux">/{cuisine.slug}</span>
                {cuisine.actif ? null : <Badge>Désactivée</Badge>}
              </span>
              <form action={basculerCategorieCuisine.bind(null, cuisine.id, !cuisine.actif)}>
                <Bouton
                  type="submit"
                  variante="secondaire"
                  taille="petite"
                  aria-label={`${cuisine.actif ? "Désactiver" : "Activer"} ${cuisine.nom}`}
                >
                  {cuisine.actif ? "Désactiver" : "Activer"}
                </Bouton>
              </form>
            </li>
          ))}
        </ul>
        <div className="mt-4">
          <FormulaireSimple
            action={ajouterCategorieCuisine}
            nom="Nouvelle catégorie de cuisine"
            libelleBouton="Ajouter la catégorie"
            champs={[
              { type: "texte", name: "nom", libelle: "Nom" },
              {
                type: "texte",
                name: "position",
                libelle: "Ordre d'affichage",
                inputMode: "numeric",
                defaut: String(cuisines.length + 1),
              },
            ]}
          />
        </div>
      </Carte>
      <Carte>
        <TitreCarte>Restaurants à la une</TitreCarte>
        <DescriptionCarte>
          Affichés en tête de l&apos;accueil et des résultats de recherche pendant la durée choisie.
          La bannière « Les plats à la une » montre le produit vedette choisi par le restaurant ;
          sinon celui indiqué ici ; sinon son premier produit en ligne avec photo.
        </DescriptionCarte>
        {misesEnAvant.length > 0 ? (
          <ul className="mt-4 divide-y divide-bordure" aria-label="Mises en avant">
            {misesEnAvant.map((m) => {
              return (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span className="flex flex-col">
                    <span className="flex items-center gap-2 font-medium">
                      {m.restaurant ? (
                        <Link
                          href={`/restaurants/${m.restaurant.slug}`}
                          className="hover:underline"
                        >
                          {m.restaurant.nom}
                        </Link>
                      ) : (
                        "Restaurant supprimé"
                      )}
                      {m.active ? <Badge ton="succes">En cours</Badge> : <Badge>Terminée</Badge>}
                    </span>
                    <span className="text-sm text-texte-doux">
                      {m.titre ? `${m.titre} · ` : ""}
                      {m.produit ? `${m.produit} · ` : ""}
                      jusqu&apos;au {m.fin ? formaterDateHeure(m.fin, FUSEAU) : "retrait"}
                    </span>
                  </span>
                  <form action={retirerMiseEnAvant.bind(null, m.id)}>
                    <Bouton type="submit" variante="secondaire" taille="petite">
                      Retirer
                    </Bouton>
                  </form>
                </li>
              );
            })}
          </ul>
        ) : null}
        <div className="mt-4">
          <FormulaireSimple
            action={ajouterMiseEnAvant}
            nom="Mettre un restaurant à la une"
            libelleBouton="Mettre à la une"
            champs={[
              {
                type: "texte",
                name: "slug",
                libelle: "Adresse du restaurant",
                aide: "La fin de son lien, par exemple chez-awa.",
              },
              { type: "texte", name: "titre", libelle: "Accroche (facultatif)" },
              {
                type: "texte",
                name: "produit",
                libelle: "Produit vedette (facultatif)",
                aide: "Nom d'un produit de sa carte en ligne, par exemple Thiéboudienne. Utilisé seulement si le restaurant n'a pas choisi son produit vedette.",
              },
              {
                type: "liste",
                name: "jours",
                libelle: "Durée",
                options: optionsNombre([1, 3, 7, 14, 21, 30, 60, 90], libelleJours),
                defaut: "7",
              },
            ]}
          />
        </div>
      </Carte>
    </>
  );
}
