import Link from "next/link";
import { MapPin } from "lucide-react";
import { Badge } from "@/components/ui";
import type { RestaurantTrouve } from "@/modules/marketplace/requetes";
import { ImagePublique } from "./image-publique";

/** Carte d'un restaurant dans les résultats de recherche. */
export function CarteRestaurant({ restaurant }: { restaurant: RestaurantTrouve }) {
  return (
    <Link
      href={`/restaurants/${restaurant.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-bordure bg-surface shadow-sm transition hover:shadow-md"
    >
      <div className="relative h-24 bg-surface-relief sm:h-32">
        <ImagePublique chemin={restaurant.couverture_chemin} className="h-full w-full" />
        <ImagePublique
          chemin={restaurant.logo_chemin}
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
