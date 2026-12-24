import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { groupesVilles } from "@/modules/lieux/requetes";
import { BanniereVedettes } from "@/modules/marketplace/composants/banniere-vedettes";
import { CarteRestaurant } from "@/modules/marketplace/composants/carte-restaurant";
import { FiltresCuisines } from "@/modules/marketplace/composants/filtres-cuisines";
import { FormulaireRecherche } from "@/modules/marketplace/composants/formulaire-recherche";
import { PaginationListe } from "@/modules/marketplace/composants/pagination-liste";
import { PlusProches } from "@/modules/marketplace/composants/plus-proches";
import { paysPresents } from "@/modules/marketplace/lieux";
import { RESTAURANTS_PAR_PAGE, lienListe, nombreDePages } from "@/modules/marketplace/pagination";
import {
  accueilMarketplace,
  lieuxMarketplace,
  rechercherRestaurants,
} from "@/modules/marketplace/requetes";

export default async function Accueil() {
  const [accueil, tous, lieux] = await Promise.all([
    accueilMarketplace(),
    rechercherRestaurants({}),
    lieuxMarketplace(),
  ]);
  const pays = paysPresents(lieux);
  const groupes = await groupesVilles(pays.map((p) => p.valeur));
  const cuisines = accueil.cuisines.filter((cuisine) => cuisine.restaurants > 0);
  // Tous les restaurants dès l'ouverture (les restaurants à la une en premier, comme dans la
  // liste) : la première page ici, la suite sur /restaurants?page=2.
  const affiches = tous.slice(0, RESTAURANTS_PAR_PAGE);
  const pages = nombreDePages(tous.length);
  return (
    <>
      {/* La recherche d'abord, juste sous l'en-tête : pleine largeur et compacte sur téléphone. */}
      <Carte className="p-3 sm:p-5">
        <FormulaireRecherche pays={pays} />
        <div className="mt-3">
          <PlusProches groupes={groupes} />
        </div>
      </Carte>

      {/* Accueil compact : le logo (petit) est dans l'en-tête, et les restaurants viennent
          tout de suite après la phrase d'accroche, sur téléphone comme sur ordinateur. */}
      <section className="flex flex-col gap-1">
        <h1 className="sr-only">Eatresto</h1>
        <p className="text-base text-texte-doux sm:text-lg">
          Trouvez un restaurant près de chez vous, consultez sa carte et commandez à emporter ou en
          livraison.
        </p>
      </section>

      {tous.length > 0 ? (
        <section aria-labelledby="titre-restaurants" className="flex flex-col gap-3">
          {cuisines.length > 0 ? (
            // Puce « Tous » active par défaut ; les autres puces filtrent la liste complète.
            <FiltresCuisines
              cuisines={cuisines}
              total={tous.length}
              active=""
              lien={(slug) => lienListe({ cuisine: slug })}
            />
          ) : null}
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="titre-restaurants" className="text-xl font-semibold">
              {`${tous.length} restaurant${tous.length > 1 ? "s" : ""}`}
            </h2>
            {pages > 1 ? (
              <Link
                href={lienListe({ page: 2 })}
                className="inline-flex items-center gap-1 text-sm font-medium text-marque hover:underline"
              >
                Voir la suite
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            ) : null}
          </div>
          {/* 1 par rangée sur téléphone, 2 sur petite tablette, 3 sur tablette, 4 sur ordinateur (comme /restaurants). */}
          <ul
            className="grid grid-cols-1 gap-6 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4"
            aria-label="Tous les restaurants"
          >
            {affiches.map((restaurant, rang) => (
              <li key={restaurant.slug}>
                <CarteRestaurant restaurant={restaurant} prioritaire={rang < 8} />
              </li>
            ))}
          </ul>
          <PaginationListe page={1} pages={pages} lien={(n) => lienListe({ page: n })} />
        </section>
      ) : null}

      <BanniereVedettes restaurants={accueil.mis_en_avant} />

      <Carte>
        <TitreCarte>Vous êtes restaurateur ?</TitreCarte>
        <DescriptionCarte>
          Caisse, cuisine, impression et vente en ligne dans un seul outil, avec 7 jours
          d&apos;essai gratuit, en Essentiel comme en Premium.
        </DescriptionCarte>
        <Link
          href="/inscription?suivant=/app"
          className="mt-3 inline-flex h-10 items-center rounded-xl bg-marque px-4 text-sm font-medium text-sur-marque"
        >
          Inscrire mon restaurant
        </Link>
      </Carte>
    </>
  );
}
