import Link from "next/link";
import { formaterMontant } from "@restoeat/shared";
import type { RestaurantAvant } from "@/modules/marketplace/requetes";
import { ImagePublique } from "./image-publique";

type AvecProduit = RestaurantAvant & { produit: NonNullable<RestaurantAvant["produit"]> };

/** Restaurants à la une qui ont un produit vedette en vente en ligne. */
export function avecProduitVedette(restaurants: RestaurantAvant[]): AvecProduit[] {
  return restaurants.filter((r): r is AvecProduit => r.produit !== null);
}

/**
 * Bannière de la marketplace : un produit vedette par restaurant à la une (visuel, nom, prix),
 * qui mène à la fiche du produit. Défile horizontalement sur mobile.
 */
export function BanniereVedettes({ restaurants }: { restaurants: RestaurantAvant[] }) {
  const vedettes = avecProduitVedette(restaurants);
  if (vedettes.length === 0) return null;
  return (
    <section aria-labelledby="titre-vedettes" className="flex flex-col gap-3">
      <h2 id="titre-vedettes" className="text-xl font-semibold">
        Les plats à la une
      </h2>
      <ul
        aria-label="Produits à la une"
        className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4"
      >
        {vedettes.map((restaurant) => (
          <li
            key={restaurant.slug}
            className="w-64 shrink-0 snap-start sm:w-auto"
            data-testid="produit-vedette"
          >
            <Link
              href={`/restaurants/${restaurant.slug}/produits/${restaurant.produit.id}`}
              className="group flex h-full flex-col overflow-hidden rounded-2xl border border-bordure bg-surface shadow-sm transition hover:shadow-md"
            >
              <div
                className="relative aspect-[4/3] bg-surface-relief"
                style={restaurant.couleur ? { backgroundColor: restaurant.couleur } : undefined}
              >
                <ImagePublique
                  chemin={restaurant.produit.image}
                  alt={restaurant.produit.nom}
                  className="h-full w-full transition group-hover:scale-[1.02]"
                />
                <span className="absolute bottom-2 right-2 rounded-full bg-surface/95 px-3 py-1 text-sm font-bold shadow">
                  {formaterMontant(restaurant.produit.prix, restaurant.devise)}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-1 p-3">
                <span className="text-base font-semibold group-hover:text-marque">
                  {restaurant.produit.nom}
                </span>
                <span className="flex items-center gap-2 text-sm text-texte-doux">
                  <span className="size-6 shrink-0 overflow-hidden rounded-md bg-surface-relief">
                    <ImagePublique chemin={restaurant.logo} className="size-6" />
                  </span>
                  <span className="truncate">
                    {restaurant.nom}
                    {restaurant.ville ? ` · ${restaurant.ville}` : ""}
                  </span>
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
