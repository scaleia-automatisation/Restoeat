import type { Metadata } from "next";
import Link from "next/link";
import { Carte } from "@/components/ui";
import { groupesVilles, listeVilles } from "@/modules/lieux/requetes";
import { BanniereVedettes } from "@/modules/marketplace/composants/banniere-vedettes";
import { CarteRestaurant } from "@/modules/marketplace/composants/carte-restaurant";
import { FiltresCuisines } from "@/modules/marketplace/composants/filtres-cuisines";
import { FormulaireRecherche } from "@/modules/marketplace/composants/formulaire-recherche";
import { PaginationListe } from "@/modules/marketplace/composants/pagination-liste";
import { PlusProches } from "@/modules/marketplace/composants/plus-proches";
import { nomPays, paysPresents } from "@/modules/marketplace/lieux";
import {
  RESTAURANTS_PAR_PAGE,
  lienListe,
  nombreDePages,
  pageCourante,
  type ParametresListe,
} from "@/modules/marketplace/pagination";
import {
  accueilMarketplace,
  lieuxMarketplace,
  rechercherRestaurants,
} from "@/modules/marketplace/requetes";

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
  const ville = texte(parametres.ville, 100);
  const cuisine = texte(parametres.cuisine, 60);
  const ouverts = texte(parametres.ouvert) === "1";
  const latitude = coordonnee(parametres.lat, 90);
  const longitude = coordonnee(parametres.lng, 180);
  const position = latitude !== undefined && longitude !== undefined;

  const [lieux, villes] = await Promise.all([lieuxMarketplace(), listeVilles()]);
  // Ancien lien avec une ville sans pays : le pays se déduit de la ville.
  const pays =
    texte(parametres.pays, 2).toUpperCase() ||
    (ville && lieux.find((l) => l.ville?.toLowerCase() === ville.toLowerCase())?.pays) ||
    "";
  // Tri par distance : position exacte du visiteur, sinon centre de la ville choisie.
  const pres = position ? undefined : villes.find((v) => v.code === texte(parametres.pres));
  const depart = position ? { latitude, longitude } : pres;

  // Orthographe de la liste, pour que la ville reste sélectionnée (« dakar » devient « Dakar »).
  const villeAffichee =
    lieux.find((l) => l.pays === pays && l.ville?.toLowerCase() === ville.toLowerCase())?.ville ??
    ville;

  const filtre = Boolean(cuisine || recherche || pays || ville || ouverts || depart);
  const presents = paysPresents(lieux);
  const [accueil, restaurants, tous, groupes] = await Promise.all([
    accueilMarketplace(),
    rechercherRestaurants({
      recherche,
      pays,
      ville,
      cuisine,
      ouverts,
      latitude: depart?.latitude,
      longitude: depart?.longitude,
    }),
    // Nombre total pour la puce « Tous » : la liste elle-même quand rien n'est filtré.
    filtre ? rechercherRestaurants({}) : null,
    groupesVilles(pays ? [pays] : presents.map((p) => p.valeur)),
  ]);
  const cuisineChoisie = accueil.cuisines.find((c) => c.slug === cuisine);
  const total = (tous ?? restaurants).length;

  // Filtres conservés dans les liens (puces de cuisine, proximité et pagination).
  const filtres: ParametresListe = {
    q: recherche,
    pays,
    ville: villeAffichee,
    cuisine,
    ouvert: ouverts,
    pres: pres?.code,
    lat: position ? latitude : undefined,
    lng: position ? longitude : undefined,
  };
  const lieu = villeAffichee ? `${villeAffichee}, ${nomPays(pays)}` : pays ? nomPays(pays) : "";
  const titre = [cuisineChoisie?.nom, lieu].filter(Boolean).join(" · ");
  const pages = nombreDePages(restaurants.length);
  const page = pageCourante(texte(parametres.page, 6), restaurants.length);
  const debut = (page - 1) * RESTAURANTS_PAR_PAGE;
  const affiches = restaurants.slice(debut, debut + RESTAURANTS_PAR_PAGE);

  return (
    <>
      <h1 className="text-2xl font-bold">{titre ? `Restaurants : ${titre}` : "Restaurants"}</h1>
      <Carte>
        <FormulaireRecherche filtres={filtres} pays={presents} />
        <div className="mt-3 flex flex-col gap-3 text-sm">
          <PlusProches
            filtres={filtres}
            groupes={groupes}
            depart={pres?.nom ?? (position ? "votre position" : "")}
          />
          {filtre ? (
            <Link href="/restaurants" className="w-fit text-marque hover:underline">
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
