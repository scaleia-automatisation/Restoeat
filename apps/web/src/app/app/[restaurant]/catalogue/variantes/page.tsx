import type { Metadata } from "next";
import Link from "next/link";
import { DEVISES, formaterMontant } from "@restoeat/shared";
import { Alerte, Carte, DescriptionCarte } from "@/components/ui";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import {
  ajouterVariante,
  ajouterVarianteAuProduit,
  modifierVariante,
  supprimerVariante,
} from "@/modules/catalogue/compositions";
import { EnTeteCatalogue } from "@/modules/catalogue/composants/en-tete-catalogue";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import { LigneVariante } from "@/modules/catalogue/composants/ligne-variante";
import { TitreBloc } from "@/modules/catalogue/composants/titre-bloc";
import { produitsAvecVariantes } from "@/modules/catalogue/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Variantes" };

/** Variantes (petit, grand, double…) de tous les produits, réunies sur une page. */
export default async function PageVariantes({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "catalogue.modifier");
  if (!contexte) return null;
  const { id: restaurantId, devise } = contexte.restaurant;
  const [produits, fonctionnalites] = await Promise.all([
    produitsAvecVariantes(restaurantId),
    fonctionnalitesRestaurant(restaurantId),
  ]);
  const active = fonctionnalites.some(
    (fonctionnalite) => fonctionnalite.code === "variantes_ingredients" && fonctionnalite.active,
  );
  const symbole = DEVISES[devise].symbole;
  const champsVariante = [
    { type: "texte" as const, name: "nom", libelle: "Variante" },
    { type: "texte" as const, name: "prix", libelle: `Prix (${symbole})`, montant: devise },
  ];
  const avecVariantes = produits.filter((produit) => produit.variantes.length > 0);
  return (
    <>
      <EnTeteCatalogue slug={slug} actif="variantes" />
      {active ? (
        <Carte role="region" aria-label="Variantes">
          <TitreBloc>Variantes</TitreBloc>
          <DescriptionCarte>
            Petit, grand, double… Chaque variante a son propre prix, qui remplace celui du produit.
          </DescriptionCarte>
          <div className="mt-4 rounded-xl border border-bordure p-3">
            {produits.length > 0 ? (
              <FormulaireSimple
                nom="Nouvelle variante"
                action={ajouterVarianteAuProduit.bind(null, restaurantId)}
                libelleBouton="Créer la variante"
                varianteBouton="principal"
                champs={[
                  {
                    type: "liste",
                    name: "produitId",
                    libelle: "Produit",
                    options: [
                      { valeur: "", libelle: "Choisissez un produit" },
                      ...produits.map(({ id, nom }) => ({ valeur: id, libelle: nom })),
                    ],
                  },
                  ...champsVariante,
                ]}
              />
            ) : (
              <p className="text-sm text-texte-doux">
                Créez d&apos;abord un produit dans l&apos;onglet « Produits ».
              </p>
            )}
          </div>
          {avecVariantes.length === 0 ? (
            <p className="mt-4 text-sm text-texte-doux">Aucune variante pour l&apos;instant.</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-4" aria-label="Produits avec variantes">
              {avecVariantes.map((produit) => (
                <li
                  key={produit.id}
                  aria-label={produit.nom}
                  className="overflow-hidden rounded-xl border border-bordure"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-marque px-3 py-2 text-sur-marque">
                    <h3 className="font-semibold">
                      <Link
                        href={`/app/${slug}/catalogue/produits/${produit.id}`}
                        className="hover:underline"
                      >
                        {produit.nom}
                      </Link>
                    </h3>
                    <span className="text-xs">
                      Prix du produit : {formaterMontant(produit.prix, devise)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-3 p-3">
                    <ul className="flex flex-col gap-3">
                      {produit.variantes.map((variante) => (
                        <LigneVariante
                          key={variante.id}
                          variante={variante}
                          produit={produit.nom}
                          devise={devise}
                          symbole={symbole}
                          enregistrer={modifierVariante.bind(
                            null,
                            restaurantId,
                            produit.id,
                            variante.id,
                          )}
                          supprimer={supprimerVariante.bind(
                            null,
                            restaurantId,
                            produit.id,
                            variante.id,
                          )}
                        />
                      ))}
                    </ul>
                    <details>
                      <summary className="cursor-pointer text-sm font-medium text-marque">
                        Ajouter une variante à {produit.nom}
                      </summary>
                      <div className="mt-3">
                        <FormulaireSimple
                          nom={`Nouvelle variante de ${produit.nom}`}
                          action={ajouterVariante.bind(null, restaurantId, produit.id)}
                          libelleBouton="Ajouter la variante"
                          champs={champsVariante}
                        />
                      </div>
                    </details>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Carte>
      ) : (
        <Alerte ton="info">
          Les variantes (petit, grand, double…) sont disponibles avec la formule Premium.
        </Alerte>
      )}
    </>
  );
}
