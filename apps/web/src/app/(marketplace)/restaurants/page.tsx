import type { Metadata } from "next";
import Link from "next/link";
import { Carte } from "@/components/ui";
import { AutourDeMoi } from "@/modules/marketplace/composants/autour-de-moi";
import { BanniereVedettes } from "@/modules/marketplace/composants/banniere-vedettes";
import { CarteRestaurant } from "@/modules/marketplace/composants/carte-restaurant";
import { FiltresCuisines } from "@/modules/marketplace/composants/filtres-cuisines";
import { FormulaireRecherche } from "@/modules/marketplace/composants/formulaire-recherche";
import { PaginationListe } from "@/modules/marketplace/composants/pagination-liste";
import {
  RESTAURANTS_PAR_PAGE,
  lienListe,
  nombreDePages,
  pageCourante,
  type ParametresListe,
} from "@/modules/marketplace/pagination";
import { accueilMarketplace, rechercherRestaurants } from "@/modules/marketplace/requetes";

export const metadata: Metadata = { title: "Restaurants" };

function texte(valeur: string | string[] | undefined, max = 80): string {
  const brut = Array.isArray(valeur) ? valeur[0] : valeur;
  return (brut ?? "").trim().slice(0, max);
}

function coordonnee(valeur: string | string[] | undefined, limite: number): number | undefined {
  const nombre = Number(texte(valeur, 20));
  return texte(valeur) !== "" && Number.isFinite(nombre) && Math.abs(nombre) <= limite
    ? nombre
    : undefined;
}

export default async function PageRestaurants({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametres = await searchParams;
  const recherche = texte(parametres.q);
  const ville = texte(parametres.ville);
  const cuisine = texte(parametres.cuisine, 60);
  const ouverts = texte(parametres.ouvert) === "1";
  const latitude = coordonnee(parametres.lat, 90);
  const longitude = coordonnee(parametres.lng, 180);
  const position = latitude !== undefined && longitude !== undefined;

  const filtre = Boolean(cuisine || recherche || ville || ouverts || position);
  const [accueil, restaurants, tous] = await Promise.all([
    accueilMarketplace(),
    rechercherRestaurants({
      recherche,
      ville,
      cuisine,
      ouverts,
      latitude: position ? latitude : undefined,
      longitude: position ? longitude : undefined,
    }),
    // Nombre total pour la puce « Tous » : la liste elle-même quand rien n'est filtré.
    filtre ? rechercherRestaurants({}) : null,
  ]);
  const cuisineChoisie = accueil.cuisines.find((c) => c.slug === cuisine);
  const total = (tous ?? restaurants).length;

  // Filtres conservés dans les liens (puces de cuisine et pagination).
  const filtres: ParametresListe = {
    q: recherche,
    ville,
    cuisine,
    ouvert: ouverts,
    lat: position ? latitude : undefined,
    lng: position ? longitude : undefined,
  };
  const pages = nombreDePages(restaurants.length);
  const page = pageCourante(texte(parametres.page, 6), restaurants.length);
  const debut = (page - 1) * RESTAURANTS_PAR_PAGE;
  const affiches = restaurants.slice(debut, debut + RESTAURANTS_PAR_PAGE);

  return (
    <>
      <h1 className="text-2xl font-bold">
        {cuisineChoisie ? `Restaurants : ${cuisineChoisie.nom}` : "Restaurants"}
      </h1>
      <Carte>
        <FormulaireRecherche
          recherche={recherche}
          ville={ville}
          cuisine={cuisine}
          ouverts={ouverts}
          villes={accueil.villes}
        />
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <AutourDeMoi />
          {position ? (
            <span className="text-texte-doux">Triés du plus proche au plus loin.</span>
          ) : null}
          {filtre ? (
            <Link href="/restaurants" className="text-marque hover:underline">
              Effacer les filtres
            </Link>
          ) : null}
        </div>
      </Carte>
      <FiltresCuisines
        cuisines={accueil.cuisines}
        total={total}
        active={cuisineChoisie ? cuisine : ""}
        lien={(slug) => lienListe({ ...filtres, cuisine: slug })}
      />
      {filtre || page > 1 ? null : <BanniereVedettes restaurants={accueil.mis_en_avant} />}
      <div aria-live="polite">
        {restaurants.length === 0 ? (
          <p className="text-sm text-texte-doux">
            Aucun restaurant ne correspond à votre recherche.
          </p>
        ) : (
          // Même style de titre que « Les plats à la une » (bannière des vedettes).
          <h2 className="text-xl font-semibold">
            {`${restaurants.length} restaurant${restaurants.length > 1 ? "s" : ""}`}
            {pages > 1 ? (
              <span className="ml-2 text-sm font-normal text-texte-doux">
                {`· page ${page} sur ${pages}`}
              </span>
            ) : null}
          </h2>
        )}
      </div>
      {restaurants.length > 0 ? (
        // 1 par rangée sur téléphone, 2 sur petite tablette, 3 sur tablette, 4 sur ordinateur (16 = 4 rangées de 4).
        <ul
          className="grid grid-cols-1 gap-6 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4"
          aria-label="Résultats"
        >
          {affiches.map((restaurant, rang) => (
            <li key={restaurant.slug}>
              <CarteRestaurant restaurant={restaurant} prioritaire={rang < 8} />
            </li>
          ))}
        </ul>
      ) : null}
      <PaginationListe page={page} pages={pages} lien={(n) => lienListe({ ...filtres, page: n })} />
    </>
  );
}
