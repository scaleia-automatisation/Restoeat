import Link from "next/link";
import { ChefHat } from "lucide-react";
import { Badge, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { AutourDeMoi } from "@/modules/marketplace/composants/autour-de-moi";
import { BanniereVedettes } from "@/modules/marketplace/composants/banniere-vedettes";
import { FormulaireRecherche } from "@/modules/marketplace/composants/formulaire-recherche";
import { ImagePublique } from "@/modules/marketplace/composants/image-publique";
import { accueilMarketplace } from "@/modules/marketplace/requetes";

export default async function Accueil() {
  const accueil = await accueilMarketplace();
  const cuisines = accueil.cuisines.filter((cuisine) => cuisine.restaurants > 0);
  // Les restaurants à la une avec un produit vedette sont dans la bannière ; les autres, dans la liste.
  const aLaUne = accueil.mis_en_avant.filter((restaurant) => restaurant.produit === null);
  return (
    <>
      <section className="flex flex-col items-center gap-4 py-6 text-center">
        <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-marque text-sur-marque shadow-lg">
          <ChefHat className="size-7" aria-hidden />
        </span>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Restoeat</h1>
        <p className="max-w-xl text-lg text-texte-doux">
          Trouvez un restaurant près de chez vous, consultez sa carte et commandez à retirer ou en
          livraison.
        </p>
      </section>
      <Carte>
        <FormulaireRecherche villes={accueil.villes} />
        <div className="mt-3">
          <AutourDeMoi />
        </div>
      </Carte>

      <BanniereVedettes restaurants={accueil.mis_en_avant} />

      {aLaUne.length > 0 ? (
        <section aria-labelledby="titre-une" className="flex flex-col gap-3">
          <h2 id="titre-une" className="text-xl font-semibold">
            À la une
          </h2>
          <ul
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            aria-label="Restaurants à la une"
          >
            {aLaUne.map((restaurant) => (
              <li key={restaurant.slug}>
                <Link
                  href={`/restaurants/${restaurant.slug}`}
                  className="flex items-center gap-3 rounded-2xl border border-bordure bg-surface p-3 hover:shadow-md"
                >
                  <span className="size-14 shrink-0 overflow-hidden rounded-xl bg-surface-relief">
                    <ImagePublique
                      chemin={restaurant.logo ?? restaurant.couverture}
                      className="size-14"
                    />
                  </span>
                  <span className="flex flex-col">
                    <span className="font-semibold">{restaurant.nom}</span>
                    <span className="text-sm text-texte-doux">
                      {restaurant.titre ?? restaurant.ville ?? ""}
                    </span>
                    {restaurant.ouvert ? (
                      <Badge ton="succes" className="mt-1 w-fit">
                        Ouvert
                      </Badge>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {cuisines.length > 0 ? (
        <section aria-labelledby="titre-cuisines" className="flex flex-col gap-3">
          <h2 id="titre-cuisines" className="text-xl font-semibold">
            Cuisines
          </h2>
          <nav aria-label="Cuisines" className="flex flex-wrap gap-2">
            {cuisines.map((cuisine) => (
              <Link
                key={cuisine.slug}
                href={`/restaurants?cuisine=${cuisine.slug}`}
                className="rounded-full border border-bordure bg-surface px-4 py-2 text-sm hover:border-marque"
              >
                {cuisine.nom} <span className="text-texte-doux">({cuisine.restaurants})</span>
              </Link>
            ))}
          </nav>
        </section>
      ) : null}

      <Carte>
        <TitreCarte>Vous êtes restaurateur ?</TitreCarte>
        <DescriptionCarte>
          Caisse, cuisine, impression et vente en ligne dans un seul outil, avec 14 jours
          d&apos;essai.
        </DescriptionCarte>
        <Link
          href="/inscription"
          className="mt-3 inline-flex h-10 items-center rounded-xl bg-marque px-4 text-sm font-medium text-sur-marque"
        >
          Inscrire mon restaurant
        </Link>
      </Carte>
    </>
  );
}
