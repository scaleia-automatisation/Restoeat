import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowUp, Copy, ImageOff, Plus } from "lucide-react";
import { formaterMontant } from "@restoeat/shared";
import { Alerte, Badge, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import {
  creerCategorie,
  deplacerCategorie,
  deplacerProduit,
  dupliquerProduit,
  modifierCategorie,
  modifierImageCategorie,
  supprimerCategorie,
} from "@/modules/catalogue/actions";
import { EnTeteCatalogue } from "@/modules/catalogue/composants/en-tete-catalogue";
import { FormulaireNouvelleCategorie } from "@/modules/catalogue/composants/formulaire-nouvelle-categorie";
import { LigneCategorie } from "@/modules/catalogue/composants/ligne-categorie";
import {
  categoriesRestaurant,
  produitsRestaurant,
  urlImage,
  type Produit,
} from "@/modules/catalogue/requetes";
import { RafraichirDans } from "@/components/rafraichir-dans";
import { enregistrerHorairesCategorie } from "@/modules/disponibilites/actions";
import { etatCarte, horairesCategories } from "@/modules/disponibilites/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Catalogue" };

const MESSAGES: Record<string, string> = {
  ajoute: "Produit créé.",
  archive: "Produit archivé : il n'apparaît plus sur la carte mais reste dans l'historique.",
};

export default async function PageCatalogue({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ ajoute?: string; archive?: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "catalogue.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [categories, produits, retour, horaires, etat] = await Promise.all([
    categoriesRestaurant(restaurant.id),
    produitsRestaurant(restaurant.id),
    searchParams,
    horairesCategories(restaurant.id),
    etatCarte(restaurant.id),
  ]);
  const message = retour.ajoute ? MESSAGES.ajoute : retour.archive ? MESSAGES.archive : null;

  const parCategorie = new Map<string | null, Produit[]>();
  for (const produit of produits) {
    const liste = parCategorie.get(produit.categorieId) ?? [];
    liste.push(produit);
    parCategorie.set(produit.categorieId, liste);
  }
  const groupes = [
    ...categories.map((categorie) => ({
      id: categorie.id,
      nom: categorie.nom,
      actif: categorie.actif,
      produits: parCategorie.get(categorie.id) ?? [],
    })),
    { id: null, nom: "Sans catégorie", actif: true, produits: parCategorie.get(null) ?? [] },
  ].filter((groupe) => groupe.produits.length > 0);

  return (
    <>
      <EnTeteCatalogue slug={slug} actif="produits">
        <Link
          href={`/app/${slug}/catalogue/produits/nouveau`}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-marque px-4 text-sm font-semibold text-sur-marque"
        >
          <Plus className="size-4" aria-hidden />
          Nouveau produit
        </Link>
      </EnTeteCatalogue>
      {message ? <Alerte ton="succes">{message}</Alerte> : null}

      <Carte>
        <TitreCarte>Produits</TitreCarte>
        {groupes.length === 0 ? (
          <DescriptionCarte>
            Aucun produit pour l&apos;instant. Commencez par « Nouveau produit ».
          </DescriptionCarte>
        ) : (
          <div className="mt-4 flex flex-col gap-6">
            {groupes.map((groupe) => (
              <section key={groupe.id ?? "sans"} aria-label={groupe.nom}>
                <h3 className="mb-2 flex items-center gap-2 rounded-lg bg-marque-doux px-3 py-2 text-sm font-semibold uppercase tracking-wide text-texte">
                  {groupe.nom}
                  {groupe.actif ? null : <Badge>Masquée</Badge>}
                </h3>
                <ul className="flex flex-col gap-2">
                  {groupe.produits.map((produit) => {
                    const image = urlImage(produit.imageChemin);
                    return (
                      <li
                        key={produit.id}
                        className="flex items-center gap-3 rounded-xl border border-bordure p-2"
                      >
                        <div className="flex flex-col">
                          <form
                            action={deplacerProduit.bind(null, restaurant.id, produit.id, "haut")}
                          >
                            <button
                              type="submit"
                              className="rounded p-1 text-texte-doux hover:bg-surface-relief"
                              aria-label={`Monter ${produit.nom}`}
                            >
                              <ArrowUp className="size-4" aria-hidden />
                            </button>
                          </form>
                          <form
                            action={deplacerProduit.bind(null, restaurant.id, produit.id, "bas")}
                          >
                            <button
                              type="submit"
                              className="rounded p-1 text-texte-doux hover:bg-surface-relief"
                              aria-label={`Descendre ${produit.nom}`}
                            >
                              <ArrowDown className="size-4" aria-hidden />
                            </button>
                          </form>
                        </div>
                        {image ? (
                          // eslint-disable-next-line @next/next/no-img-element -- image publique du stockage Supabase
                          <img src={image} alt="" className="size-12 rounded-lg object-cover" />
                        ) : (
                          <div className="flex size-12 items-center justify-center rounded-lg bg-surface-relief text-texte-doux">
                            <ImageOff className="size-4" aria-hidden />
                          </div>
                        )}
                        <Link
                          href={`/app/${slug}/catalogue/produits/${produit.id}`}
                          className="flex-1 font-medium hover:underline"
                        >
                          {produit.nom}
                        </Link>
                        {produit.actif ? null : <Badge>Indisponible</Badge>}
                        <span className="text-sm tabular-nums">
                          {formaterMontant(produit.prix, restaurant.devise)}
                        </span>
                        <form action={dupliquerProduit.bind(null, restaurant.id, produit.id)}>
                          <button
                            type="submit"
                            className="rounded-lg p-2 text-texte-doux hover:bg-surface-relief"
                            aria-label={`Dupliquer ${produit.nom}`}
                            title="Dupliquer"
                          >
                            <Copy className="size-4" aria-hidden />
                          </button>
                        </form>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </Carte>

      <Carte>
        <TitreCarte>Catégories</TitreCarte>
        <DescriptionCarte>
          Les catégories rangent la carte ; elles sont facultatives. Touchez le carré à gauche du
          nom pour ajouter une image : elle s&apos;affiche dans « Nouvelle commande ». Une catégorie
          masquée n&apos;apparaît plus à la caisse ni sur la marketplace. « Horaires » choisit les
          jours et les heures où elle est ouverte.
        </DescriptionCarte>
        <RafraichirDans secondes={etat.changementDans} />
        <ul className="mt-4 flex flex-col gap-2">
          {categories.map((categorie) => (
            <LigneCategorie
              key={categorie.id}
              categorie={categorie}
              image={urlImage(categorie.imageChemin)}
              nombreProduits={parCategorie.get(categorie.id)?.length ?? 0}
              creneaux={horaires.get(categorie.id) ?? []}
              fermee={etat.categoriesFermees.has(categorie.id)}
              enregistrerHoraires={enregistrerHorairesCategorie.bind(
                null,
                restaurant.id,
                categorie.id,
              )}
              enregistrer={modifierCategorie.bind(null, restaurant.id, categorie.id)}
              modifierImage={modifierImageCategorie.bind(null, restaurant.id, categorie.id)}
              supprimer={supprimerCategorie.bind(null, restaurant.id, categorie.id)}
              monter={deplacerCategorie.bind(null, restaurant.id, categorie.id, "haut")}
              descendre={deplacerCategorie.bind(null, restaurant.id, categorie.id, "bas")}
            />
          ))}
        </ul>
        <div className="mt-4">
          <FormulaireNouvelleCategorie action={creerCategorie.bind(null, restaurant.id)} />
        </div>
      </Carte>
    </>
  );
}
