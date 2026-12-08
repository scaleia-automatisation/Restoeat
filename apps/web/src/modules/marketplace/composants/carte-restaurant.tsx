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
      className="group flex flex-col overflow-hidden rounded-2xl border border-bordure bg-surface shadow-sm transition hover:shadow-md"
    >
      <div className="relative h-32 bg-surface-relief">
        <ImagePublique chemin={restaurant.couverture_chemin} className="h-full w-full" />
        <ImagePublique
          chemin={restaurant.logo_chemin}
          className="absolute bottom-2 left-3 size-12 rounded-xl border-2 border-surface bg-white object-contain"
        />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <span className="text-base font-semibold group-hover:text-marque">{restaurant.nom}</span>
        {restaurant.cuisines.length > 0 ? (
          <span className="text-sm text-texte-doux">{restaurant.cuisines.join(" · ")}</span>
        ) : null}
        <span className="mt-auto flex flex-wrap items-center gap-2 text-sm">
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
