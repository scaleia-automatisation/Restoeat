import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formaterTaux, montantPourSaisie } from "@restoeat/shared";
import { Alerte, Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import {
  archiverProduit,
  dupliquerProduit,
  enregistrerProduit,
  supprimerProduit,
} from "@/modules/catalogue/actions";
import { BoutonSupprimer } from "@/modules/catalogue/composants/bouton-supprimer";
import { BoutonsModele } from "@/modules/catalogue/composants/boutons-modele";
import { ListeArchives } from "@/modules/catalogue/composants/liste-archives";
import { FormulaireProduit } from "@/modules/catalogue/composants/formulaire-produit";
import { SectionComposition } from "@/modules/catalogue/composants/section-composition";
import {
  bibliothequeArticles,
  categoriesRestaurant,
  compositionProduit,
  modelesProduit,
  produitParId,
  produitsArchives,
  produitsAvecEtapes,
  produitsRestaurant,
  urlImage,
} from "@/modules/catalogue/requetes";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { SectionPlagesVente } from "@/modules/disponibilites/composants/section-plages-vente";
import { plagesVenteProduit } from "@/modules/disponibilites/requetes";
import { enregistrerPostesProduit } from "@/modules/preparation/actions";
import { FormulaireCases } from "@/modules/preparation/composants/formulaire-cases";
import { postesDuProduit, postesRestaurant } from "@/modules/preparation/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Produit" };

export default async function PageProduit({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string; produit: string }>;
  searchParams: Promise<{ copie?: string; importe?: string; ignores?: string }>;
}) {
  const { restaurant: slug, produit: produitId } = await params;
  const contexte = await exigerContexte(slug, "catalogue.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [produit, categories, { copie, importe, ignores }] = await Promise.all([
    produitParId(restaurant.id, produitId),
    categoriesRestaurant(restaurant.id),
    searchParams,
  ]);
  if (!produit) {
    // Un produit archivé ne se modifie pas : sa fiche propose de le restaurer.
    const archive = (await produitsArchives(restaurant.id)).find(({ id }) => id === produitId);
    if (!archive) notFound();
    return (
      <>
        <Link
          href={`/app/${slug}/catalogue/archives`}
          className="text-sm font-medium text-marque hover:underline"
        >
          ← Produits archivés
        </Link>
        <Carte>
          <TitreCarte>Produit archivé</TitreCarte>
          <ListeArchives
            slug={slug}
            restaurant={restaurant}
            produits={[archive]}
            nomsCategories={new Map(categories.map(({ id, nom }) => [id, nom]))}
          />
        </Carte>
      </>
    );
  }
  const [
    composition,
    bibliotheque,
    produits,
    produitsEtapes,
    modeles,
    fonctionnalites,
    plagesVente,
    postes,
    postesProduit,
  ] = await Promise.all([
    compositionProduit(produit.id),
    bibliothequeArticles(restaurant.id),
    produitsRestaurant(restaurant.id),
    produitsAvecEtapes(restaurant.id),
    modelesProduit(restaurant.id),
    fonctionnalitesRestaurant(restaurant.id),
    plagesVenteProduit(produit.id),
    postesRestaurant(restaurant.id),
    postesDuProduit(produit.id),
  ]);
  const active = (code: string) =>
    fonctionnalites.find((fonctionnalite) => fonctionnalite.code === code)?.active ?? false;

  const nombreIgnores = Number(ignores) || 0;

  return (
    <>
      <Link
        href={`/app/${slug}/catalogue`}
        className="text-sm font-medium text-marque hover:underline"
      >
        ← Catalogue
      </Link>
      {copie ? (
        <Alerte ton="info">
          Copie créée et désactivée. Vérifiez-la puis cochez « Disponible à la vente ».
        </Alerte>
      ) : null}
      {importe ? (
        <Alerte ton="succes">
          Modèle importé : ce produit a maintenant sa configuration.
          {nombreIgnores > 0
            ? ` ${nombreIgnores} choix ${nombreIgnores > 1 ? "n'ont pas été repris" : "n'a pas été repris"} : l'article ou le produit n'existe plus, ou c'est ce produit lui-même.`
            : ""}
        </Alerte>
      ) : null}
      <BoutonsModele
        key={`modele-${importe ?? ""}`}
        restaurantId={restaurant.id}
        produit={{
          id: produit.id,
          nom: produit.nom,
          contenu: {
            etapes: composition.etapes.length,
            variantes: composition.variantes.length,
            postes: postesProduit.length,
            ingredients: composition.ingredients.length,
            plages: plagesVente.length,
          },
        }}
        modeles={modeles}
        actifs={active("duplication_avancee")}
      />
      <FormulaireProduit
        titre={produit.nom}
        // Après un import, le formulaire repart des valeurs importées.
        key={`${produit.id}-${importe ?? ""}`}
        action={enregistrerProduit.bind(null, restaurant.id, produit.id)}
        enLigne={produit.visibleMarketplace && produit.actif}
        imageActuelle={urlImage(produit.imageChemin)}
        devise={restaurant.devise}
        categories={categories.map((categorie) => ({
          valeur: categorie.id,
          libelle: categorie.nom,
        }))}
        initial={{
          nom: produit.nom,
          description: produit.description ?? "",
          composition: produit.composition ?? "",
          categorieId: produit.categorieId ?? "",
          prix: montantPourSaisie(produit.prix, restaurant.devise),
          tvaSurPlace: formaterTaux(produit.tvaSurPlace),
          tvaEmporter: formaterTaux(produit.tvaEmporter),
          tempsPreparation:
            produit.tempsPreparation === null ? "" : String(produit.tempsPreparation),
          allergenes: produit.allergenes.join(", "),
          actif: produit.actif,
          imprimeEtiquette: produit.imprimeEtiquette,
        }}
      />
      <SectionComposition
        restaurantId={restaurant.id}
        produitId={produit.id}
        devise={restaurant.devise}
        composition={composition}
        bibliotheque={bibliotheque}
        autresProduits={produits
          .filter((autre) => autre.id !== produit.id)
          .map((autre) => ({ valeur: autre.id, libelle: autre.nom }))}
        catalogue={{ chemin: `/app/${slug}/catalogue`, produits: produitsEtapes }}
        avance={active("compositions_avancees")}
        variantesIngredients={active("variantes_ingredients")}
      />
      <SectionPlagesVente
        restaurantId={restaurant.id}
        produitId={produit.id}
        plages={plagesVente}
      />
      {active("postes_preparation") && postes.length > 0 ? (
        <Carte>
          <TitreCarte>Postes de préparation</TitreCarte>
          <DescriptionCarte>
            Qui prépare ce produit ? Cochez plusieurs postes si sa préparation demande plusieurs
            interventions. Sans poste, il s&apos;affiche sur les écrans « toutes commandes ».
          </DescriptionCarte>
          <div className="mt-4">
            <FormulaireCases
              key={importe}
              action={enregistrerPostesProduit.bind(null, restaurant.id, produit.id)}
              nom="Postes du produit"
              libelleBouton="Enregistrer les postes"
              groupes={[
                {
                  name: "postes",
                  titre: "Postes",
                  options: postes
                    .filter((poste) => poste.actif || postesProduit.includes(poste.id))
                    .map((poste) => ({ valeur: poste.id, libelle: poste.nom })),
                  coches: postesProduit,
                },
              ]}
            />
          </div>
        </Carte>
      ) : null}
      <Carte className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <TitreCarte>Dupliquer, archiver ou supprimer</TitreCarte>
          <DescriptionCarte>
            La copie est indépendante de l&apos;original. Un produit archivé disparaît de la carte
            mais reste dans l&apos;historique des commandes ; il se restaure depuis l&apos;onglet «
            Archivés ». Un produit supprimé est effacé pour toujours.
          </DescriptionCarte>
        </div>
        <div className="flex flex-wrap gap-2">
          <form action={dupliquerProduit.bind(null, restaurant.id, produit.id)}>
            <Bouton type="submit" variante="secondaire">
              Dupliquer
            </Bouton>
          </form>
          <form action={archiverProduit.bind(null, restaurant.id, produit.id)}>
            <Bouton type="submit" variante="secondaire">
              Archiver
            </Bouton>
          </form>
          <BoutonSupprimer
            element={{ type: "produit", nom: produit.nom }}
            supprimer={supprimerProduit.bind(null, restaurant.id, produit.id, "catalogue")}
            archiver={archiverProduit.bind(null, restaurant.id, produit.id)}
          />
        </div>
      </Carte>
    </>
  );
}
