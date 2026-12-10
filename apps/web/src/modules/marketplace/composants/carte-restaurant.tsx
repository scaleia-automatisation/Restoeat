import Link from "next/link";
import { MapPin, Trophy, UtensilsCrossed } from "lucide-react";
import { Badge } from "@/components/ui";
import type { RestaurantTrouve } from "@/modules/marketplace/requetes";
import { BoutonFavori } from "./bouton-favori";
import { ImagePublique } from "./image-publique";

/**
 * Carte d'un restaurant (accueil et résultats de recherche).
 * - Téléphone : une carte par ligne, grande photo arrondie avec le badge « À la une » en rouge,
 *   puis, sans fond de carte, le nom, le cœur favori, une ligne d'infos et un tag coloré.
 * - Tablette et ordinateur : carte encadrée en grille (photo, nom, badges).
 * Toute la carte est cliquable (le lien du nom la couvre) ; le cœur reste un bouton à part.
 * `prioritaire` charge les images tout de suite pour les cartes visibles dès l'ouverture.
 */
export function CarteRestaurant({
  restaurant,
  prioritaire = false,
}: {
  restaurant: RestaurantTrouve;
  prioritaire?: boolean;
}) {
  const distance =
    restaurant.distance_km !== null ? `${restaurant.distance_km.toLocaleString("fr-FR")} km` : "";
  return (
    <div className="group relative flex h-full flex-col sm:overflow-hidden sm:rounded-2xl sm:border sm:border-bordure sm:bg-surface sm:shadow-sm sm:transition sm:hover:shadow-md">
      <div className="relative h-44 overflow-hidden rounded-2xl bg-surface-relief sm:h-32 sm:rounded-none">
        {restaurant.couverture_chemin ? (
          <ImagePublique
            chemin={restaurant.couverture_chemin}
            className="h-full w-full"
            prioritaire={prioritaire}
          />
        ) : (
          // Pas de photo : fond rouge de la marque avec fourchette et couteau, plutôt qu'un bloc gris.
          <div
            aria-hidden
            className="flex h-full w-full items-center justify-center bg-gradient-to-br from-marque to-marque-survol"
          >
            <UtensilsCrossed className="size-10 text-sur-marque/90" />
          </div>
        )}
        {restaurant.mis_en_avant ? (
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-md bg-marque px-2 py-1 text-sm font-medium text-sur-marque sm:hidden">
            <Trophy className="size-4" aria-hidden />À la une
          </span>
        ) : null}
        {restaurant.logo_chemin ? (
          <ImagePublique
            chemin={restaurant.logo_chemin}
            prioritaire={prioritaire}
            className="absolute bottom-3 left-3 size-12 rounded-xl border-2 border-surface bg-white object-contain sm:bottom-2"
          />
        ) : (
          // Pas de logo : logo carré par défaut (fourchette et couteau), au même endroit.
          <span
            aria-hidden
            className="absolute bottom-3 left-3 flex size-12 items-center justify-center rounded-xl border-2 border-surface bg-marque sm:bottom-2"
          >
            <UtensilsCrossed className="size-6 text-sur-marque" />
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 pt-3 sm:gap-2 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={`/restaurants/${restaurant.slug}`}
            className="text-lg font-semibold after:absolute after:inset-0 group-hover:text-marque sm:text-base"
          >
            {restaurant.nom}
          </Link>
          <BoutonFavori slug={restaurant.slug} nom={restaurant.nom} />
        </div>
        {restaurant.cuisines.length > 0 ? (
          <span className="text-sm text-texte-doux">{restaurant.cuisines.join(" · ")}</span>
        ) : null}

        {/* Téléphone : une ligne d'infos et un tag, comme les applis de livraison. */}
        <span className="flex flex-wrap items-center gap-x-1.5 text-sm sm:hidden">
          {restaurant.ouvert ? (
            <span className="font-medium text-succes">Ouvert</span>
          ) : (
            <span className="font-medium text-texte-doux">Fermé</span>
          )}
          {restaurant.ville ? (
            <>
              <span aria-hidden className="text-texte-doux">
                •
              </span>
              <span className="inline-flex items-center gap-1 text-texte-doux">
                <MapPin className="size-3.5" aria-hidden />
                {restaurant.ville}
                {distance ? ` · ${distance}` : ""}
              </span>
            </>
          ) : null}
        </span>
        {restaurant.commande_en_ligne ? (
          <span className="mt-1 w-fit rounded-md bg-danger-doux px-2 py-1 text-sm font-medium text-marque sm:hidden">
            Commande en ligne
          </span>
        ) : null}

        {/* Tablette et ordinateur : badges. */}
        <span className="mt-auto hidden flex-wrap items-center gap-2 text-sm sm:flex">
          {restaurant.ouvert ? <Badge ton="succes">Ouvert</Badge> : <Badge>Fermé</Badge>}
          {restaurant.commande_en_ligne ? <Badge ton="info">Commande en ligne</Badge> : null}
          {restaurant.mis_en_avant ? <Badge ton="premium">À la une</Badge> : null}
          {restaurant.ville ? (
            <span className="inline-flex items-center gap-1 text-texte-doux">
              <MapPin className="size-3.5" aria-hidden />
              {restaurant.ville}
              {distance ? ` · ${distance}` : ""}
            </span>
          ) : null}
        </span>
      </div>
    </div>
  );
}
