import Link from "next/link";
import { MapPin, UtensilsCrossed } from "lucide-react";
import { Badge } from "@/components/ui";
import type { RestaurantTrouve } from "@/modules/marketplace/requetes";
import { ImagePublique } from "./image-publique";

/**
 * Carte d'un restaurant (accueil et résultats de recherche). `prioritaire` charge les images
 * tout de suite pour les cartes visibles dès l'ouverture de la page.
 */
export function CarteRestaurant({
  restaurant,
  prioritaire = false,
}: {
  restaurant: RestaurantTrouve;
  prioritaire?: boolean;
}) {
  return (
    <Link
      href={`/restaurants/${restaurant.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-bordure bg-surface shadow-sm transition hover:shadow-md"
    >
      <div className="relative h-24 bg-surface-relief sm:h-32">
        {restaurant.couverture_chemin ? (
          <ImagePublique
            chemin={restaurant.couverture_chemin}
            className="h-full w-full"
            prioritaire={prioritaire}
          />
        ) : (
          // Pas de photo : un fond aux couleurs de la marque avec l'initiale, plutôt qu'un bloc gris.
          <div
            aria-hidden
            className="flex h-full w-full items-center justify-center bg-gradient-to-br from-marque to-marque-survol"
          >
            {restaurant.logo_chemin ? null : (
              <UtensilsCrossed className="size-8 text-sur-marque/90 sm:size-10" />
            )}
          </div>
        )}
        <ImagePublique
          chemin={restaurant.logo_chemin}
          prioritaire={prioritaire}
          className="absolute bottom-2 left-2 size-10 rounded-xl sm:left-3 sm:size-12 border-2 border-surface bg-white object-contain"
        />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
        <span className="text-sm font-semibold group-hover:text-marque sm:text-base">
          {restaurant.nom}
        </span>
        {restaurant.cuisines.length > 0 ? (
          <span className="text-xs text-texte-doux sm:text-sm">
            {restaurant.cuisines.join(" · ")}
          </span>
        ) : null}
        <span className="mt-auto flex flex-wrap items-center gap-1.5 text-xs sm:gap-2 sm:text-sm">
          {restaurant.ouvert ? <Badge ton="succes">Ouvert</Badge> : <Badge>Fermé</Badge>}
          {restaurant.commande_en_ligne ? <Badge ton="info">Commande en ligne</Badge> : null}
          {restaurant.mis_en_avant ? <Badge ton="premium">À la une</Badge> : null}
          {restaurant.ville ? (
            <span className="inline-flex items-center gap-1 text-texte-doux">
              <MapPin className="size-3.5" aria-hidden />
              {restaurant.ville}
              {restaurant.distance_km !== null
                ? ` · ${restaurant.distance_km.toLocaleString("fr-FR")} km`
                : ""}
            </span>
          ) : null}
        </span>
      </div>
    </Link>
  );
}
