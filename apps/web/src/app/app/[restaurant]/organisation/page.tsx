import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant, montantPourSaisie } from "@restoeat/shared";
import {
  Badge,
  BadgePremium,
  Carte,
  Cellule,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import {
  definirPrixRestaurant,
  deployerProduitCommun,
  enregistrerProduitCommun,
  rattacherRestaurant,
  reglerOrganisation,
} from "@/modules/organisations/actions";
import { BoutonRattacher } from "@/modules/organisations/composants/bouton-rattacher";
import { comparaisonOrganisation, monOrganisation } from "@/modules/organisations/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";
import { ChoixPeriode } from "@/modules/statistiques/composants/choix-periode";
import { bornesPeriode } from "@/modules/statistiques/periodes";
import { journeeEnCours } from "@/modules/statistiques/requetes";

export const metadata: Metadata = { title: "Organisation" };

/** Organisation multi-établissements (R18, Premium). */
export default async function PageOrganisation({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ periode?: string; du?: string; au?: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "abonnement.gerer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const organisation = await monOrganisation(restaurant.id);
  const devise = restaurant.devise;
  const montant = (valeur: number) => formaterMontant(valeur, devise);

  if (!organisation) {
    return (
      <>
        <h1 className="text-2xl font-bold">Organisation</h1>
        <Carte>
          <DescriptionCarte>
            Seuls les responsables de l&apos;organisation gèrent le groupe de restaurants.
          </DescriptionCarte>
        </Carte>
      </>
    );
  }

  if (!organisation.premium) {
    return (
      <>
        <h1 className="text-2xl font-bold">Organisation</h1>
        <Carte>
          <TitreCarte className="flex items-center gap-2">
            Plusieurs établissements <BadgePremium />
          </TitreCarte>
          <DescriptionCarte>
            Regroupez vos restaurants, gérez une carte commune avec des prix communs ou propres à
            chaque restaurant, et comparez leurs résultats.
          </DescriptionCarte>
          <Link
            href={`/app/${slug}/abonnement`}
            className="mt-3 inline-block text-sm font-medium text-marque hover:underline"
          >
            Voir les formules →
          </Link>
        </Carte>
      </>
    );
  }

  const { periode: demandee, du, au } = await searchParams;
  const { periode, debut, fin } = bornesPeriode(
    demandee ?? "mois",
    await journeeEnCours(restaurant.id),
    du,
    au,
  );
  const comparaison = await comparaisonOrganisation(organisation.id, debut, fin);
  const idsRestaurants = organisation.restaurants.map((r) => r.id);

  return (
    <>
      <h1 className="text-2xl font-bold">Organisation {organisation.nom}</h1>

      <Carte>
        <TitreCarte>Le groupe</TitreCarte>
        <DescriptionCarte>
          Chaque restaurant garde ses commandes, encaissements, clients, employés, horaires,
          ruptures, matériel et statistiques.
        </DescriptionCarte>
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Restaurants du groupe">
          {organisation.restaurants.map((r) => (
            <li key={r.id}>
              <Badge ton={r.id === restaurant.id ? "info" : "neutre"}>{r.nom}</Badge>
            </li>
          ))}
        </ul>
        <div className="mt-4">
          <FormulaireSimple
            action={reglerOrganisation.bind(null, slug, organisation.id)}
            nom="Réglages de l'organisation"
            libelleBouton="Enregistrer"
            champs={[
              { type: "texte", name: "nom", libelle: "Nom du groupe", defaut: organisation.nom },
              {
                type: "case",
                name: "surcharges",
                libelle: "Les restaurants peuvent modifier les produits communs sur place",
                defaut: organisation.surcharges_locales_autorisees,
              },
            ]}
          />
        </div>
        {organisation.rattachables.length > 0 ? (
          <div className="mt-4 flex flex-col gap-2">
            <p className="text-sm font-medium">Vos autres restaurants (même monnaie) :</p>
            <div className="flex flex-wrap gap-3">
              {organisation.rattachables.map((r) => (
                <BoutonRattacher
                  key={r.id}
                  nom={r.nom}
                  action={rattacherRestaurant.bind(null, slug, organisation.id, r.id)}
                />
              ))}
            </div>
          </div>
        ) : null}
      </Carte>

      <Carte>
        <TitreCarte>Carte commune</TitreCarte>
        <DescriptionCarte>
          Un produit commun se crée une fois et se propose dans les restaurants choisis. Changer son
          nom ou son prix commun le met à jour partout, sauf là où un prix spécifique est défini.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireSimple
            action={enregistrerProduitCommun.bind(null, slug, organisation.id, devise, null)}
            nom="Nouveau produit commun"
            libelleBouton="Ajouter"
            champs={[
              { type: "texte", name: "nom", libelle: "Nom" },
              { type: "texte", name: "prix", libelle: "Prix commun", inputMode: "decimal" },
              { type: "texte", name: "categorie", libelle: "Catégorie (facultatif)" },
              { type: "texte", name: "description", libelle: "Description (facultatif)" },
            ]}
          />
        </div>
      </Carte>

      {organisation.produits.length > 0 ? (
        <ul className="flex flex-col gap-4" aria-label="Produits communs">
          {organisation.produits.map((produit) => (
            <li key={produit.id}>
              <Carte>
                <TitreCarte className="flex flex-wrap items-center gap-2">
                  {produit.nom} · {montant(produit.prix)}
                  {produit.actif ? null : <Badge>Inactif</Badge>}
                </TitreCarte>
                {produit.categorie ? (
                  <DescriptionCarte>{produit.categorie}</DescriptionCarte>
                ) : null}
                <div className="mt-3 grid gap-4 lg:grid-cols-2">
                  <FormulaireSimple
                    action={enregistrerProduitCommun.bind(
                      null,
                      slug,
                      organisation.id,
                      devise,
                      produit.id,
                    )}
                    nom={`Modifier ${produit.nom}`}
                    libelleBouton="Mettre à jour"
                    champs={[
                      { type: "texte", name: "nom", libelle: "Nom", defaut: produit.nom },
                      {
                        type: "texte",
                        name: "prix",
                        libelle: "Prix commun",
                        inputMode: "decimal",
                        defaut: montantPourSaisie(produit.prix, devise),
                      },
                      {
                        type: "texte",
                        name: "categorie",
                        libelle: "Catégorie",
                        defaut: produit.categorie ?? "",
                      },
                      {
                        type: "texte",
                        name: "description",
                        libelle: "Description",
                        defaut: produit.description ?? "",
                      },
                      { type: "case", name: "actif", libelle: "Actif", defaut: produit.actif },
                    ]}
                  />
                  <FormulaireSimple
                    action={deployerProduitCommun.bind(null, slug, produit.id, idsRestaurants)}
                    nom={`Restaurants pour ${produit.nom}`}
                    libelleBouton="Enregistrer les restaurants"
                    champs={organisation.restaurants.map((r) => ({
                      type: "case" as const,
                      name: `r_${r.id}`,
                      libelle: r.nom,
                      defaut: produit.deploiements.some((d) => d.restaurant_id === r.id && d.actif),
                    }))}
                  />
                </div>
                {produit.deploiements.some((d) => d.actif) ? (
                  <div className="mt-4 flex flex-col gap-3">
                    <p className="text-sm font-medium">Prix par restaurant</p>
                    {produit.deploiements
                      .filter((d) => d.actif)
                      .map((d) => {
                        const nom =
                          organisation.restaurants.find((r) => r.id === d.restaurant_id)?.nom ??
                          "Restaurant";
                        return (
                          <FormulaireSimple
                            key={d.restaurant_id}
                            action={definirPrixRestaurant.bind(
                              null,
                              slug,
                              produit.id,
                              d.restaurant_id,
                              devise,
                            )}
                            nom={`Prix ${produit.nom} à ${nom}`}
                            libelleBouton="Appliquer"
                            champs={[
                              {
                                type: "texte",
                                name: "prix",
                                libelle: `${nom} (vide : prix commun)`,
                                inputMode: "decimal",
                                defaut: d.prix_specifique ? montantPourSaisie(d.prix, devise) : "",
                                aide: d.prix_specifique
                                  ? `Prix spécifique : ${montant(d.prix)}`
                                  : `Prix commun : ${montant(d.prix)}`,
                              },
                            ]}
                          />
                        );
                      })}
                  </div>
                ) : null}
              </Carte>
            </li>
          ))}
        </ul>
      ) : null}

      <Carte>
        <TitreCarte>Comparaison des restaurants</TitreCarte>
        <div className="mt-3">
          <ChoixPeriode
            base={`/app/${slug}/organisation`}
            periode={periode}
            debut={debut}
            fin={fin}
          />
        </div>
        <div className="mt-4">
          <Tableau aria-label="Comparaison des restaurants">
            <thead>
              <tr>
                <EnTete>Restaurant</EnTete>
                <EnTete className="text-right">Commandes</EnTete>
                <EnTete className="text-right">Chiffre d&apos;affaires</EnTete>
                <EnTete className="text-right">Panier moyen</EnTete>
                <EnTete className="text-right">Annulées</EnTete>
              </tr>
            </thead>
            <tbody>
              {comparaison.map((ligne) => (
                <tr key={ligne.slug}>
                  <Cellule>{ligne.restaurant}</Cellule>
                  <Cellule className="text-right">{ligne.commandes}</Cellule>
                  <Cellule className="text-right">{montant(ligne.chiffre_affaires)}</Cellule>
                  <Cellule className="text-right">{montant(ligne.panier_moyen)}</Cellule>
                  <Cellule className="text-right">{ligne.annulees}</Cellule>
                </tr>
              ))}
            </tbody>
          </Tableau>
        </div>
      </Carte>
    </>
  );
}
