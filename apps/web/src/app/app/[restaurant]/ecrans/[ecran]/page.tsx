import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AFFICHAGES_ECRAN, ORIENTATIONS_ECRAN, TYPES_ECRAN } from "@restoeat/shared";
import { Badge, Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { categoriesRestaurant } from "@/modules/catalogue/requetes";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import {
  enregistrerAffectations,
  enregistrerEcran,
  genererCodeAppairage,
  revoquerAppareil,
  supprimerEcran,
} from "@/modules/preparation/actions";
import { CodeAppairage } from "@/modules/preparation/composants/code-appairage";
import { FormulaireCases } from "@/modules/preparation/composants/formulaire-cases";
import {
  ecransRestaurant,
  LIBELLES_AFFICHAGE,
  LIBELLES_ORIENTATION,
  LIBELLES_TYPE_ECRAN,
  postesRestaurant,
} from "@/modules/preparation/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Réglages de l'écran" };

export default async function PageReglagesEcran({
  params,
}: {
  params: Promise<{ restaurant: string; ecran: string }>;
}) {
  const { restaurant: slug, ecran: ecranId } = await params;
  const contexte = await exigerContexte(slug, "materiel.gerer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [ecrans, postes, categories, fonctionnalites] = await Promise.all([
    ecransRestaurant(restaurant.id),
    postesRestaurant(restaurant.id),
    categoriesRestaurant(restaurant.id),
    fonctionnalitesRestaurant(restaurant.id),
  ]);
  const ecran = ecrans.find((candidat) => candidat.id === ecranId);
  if (!ecran) notFound();
  const active = (code: string) =>
    fonctionnalites.find((fonctionnalite) => fonctionnalite.code === code)?.active ?? false;
  const types = TYPES_ECRAN.filter(
    (type) =>
      type === ecran.type ||
      type === "toutes_commandes" ||
      (type === "preparation" && active("postes_preparation")) ||
      ((type === "comptoir" || type === "statut_client") && active("ecran_comptoir_public")),
  );
  const estPublic = ecran.type === "statut_client";
  const p = ecran.parametres;

  return (
    <>
      <Link
        href={`/app/${slug}/ecrans`}
        className="text-sm font-medium text-marque hover:underline"
      >
        ← Écrans
      </Link>
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        {ecran.nom} {ecran.actif ? null : <Badge>Désactivé</Badge>}
      </h1>

      <Carte>
        <TitreCarte>Réglages</TitreCarte>
        <div className="mt-4">
          <FormulaireSimple
            action={enregistrerEcran.bind(null, restaurant.id, ecran.id)}
            nom="Réglages de l'écran"
            libelleBouton="Enregistrer"
            champs={[
              { type: "texte", name: "nom", libelle: "Nom", defaut: ecran.nom },
              {
                type: "liste",
                name: "type",
                libelle: "Type",
                defaut: ecran.type,
                options: types.map((type) => ({
                  valeur: type,
                  libelle: LIBELLES_TYPE_ECRAN[type],
                })),
              },
              {
                type: "liste",
                name: "affichage",
                libelle: "Affichage",
                defaut: ecran.affichage,
                options: AFFICHAGES_ECRAN.map((valeur) => ({
                  valeur,
                  libelle: LIBELLES_AFFICHAGE[valeur],
                })),
              },
              {
                type: "liste",
                name: "orientation",
                libelle: "Orientation",
                defaut: ecran.orientation,
                options: ORIENTATIONS_ECRAN.map((valeur) => ({
                  valeur,
                  libelle: LIBELLES_ORIENTATION[valeur],
                })),
              },
              {
                type: "texte",
                name: "seuilAlerte",
                libelle: "Orange après (min)",
                inputMode: "numeric",
                defaut: String(p.seuilAlerte),
              },
              {
                type: "texte",
                name: "seuilRetard",
                libelle: "Rouge après (min)",
                inputMode: "numeric",
                defaut: String(p.seuilRetard),
              },
              ...(estPublic
                ? ([
                    {
                      type: "texte",
                      name: "dureePrete",
                      libelle: "Commande prête affichée (min)",
                      inputMode: "numeric",
                      defaut: String(p.dureePrete),
                    },
                    {
                      type: "couleur",
                      name: "couleur",
                      libelle: "Couleur de fond",
                      aide: "Laissez vide pour garder la couleur du restaurant.",
                      defaut: p.couleur,
                    },
                  ] as const)
                : ([
                    { type: "cache", name: "dureePrete", valeur: String(p.dureePrete) },
                    { type: "cache", name: "couleur", valeur: p.couleur },
                  ] as const)),
              {
                type: "case",
                name: "confirmation",
                libelle: "Demander une confirmation",
                defaut: p.confirmation,
              },
              { type: "case", name: "son", libelle: "Son à chaque commande", defaut: p.son },
              { type: "case", name: "chronometre", libelle: "Chronomètre", defaut: p.chronometre },
              {
                type: "case",
                name: "grandesCartes",
                libelle: "Grandes cartes",
                defaut: p.grandesCartes,
              },
            ]}
          />
        </div>
      </Carte>

      {ecran.type === "preparation" ? (
        <Carte>
          <TitreCarte>Ce que montre l&apos;écran</TitreCarte>
          <DescriptionCarte>
            Cochez des postes et/ou des catégories. Sans rien coché, l&apos;écran montre tous les
            produits.
          </DescriptionCarte>
          <div className="mt-4">
            <FormulaireCases
              action={enregistrerAffectations.bind(null, restaurant.id, ecran.id)}
              nom="Affectations de l'écran"
              libelleBouton="Enregistrer les affectations"
              groupes={[
                {
                  name: "postes",
                  titre: "Postes",
                  options: postes.map((poste) => ({ valeur: poste.id, libelle: poste.nom })),
                  coches: ecran.postes,
                },
                {
                  name: "categories",
                  titre: "Catégories",
                  options: categories.map((categorie) => ({
                    valeur: categorie.id,
                    libelle: categorie.nom,
                  })),
                  coches: ecran.categories,
                },
              ]}
            />
          </div>
        </Carte>
      ) : null}

      <Carte>
        <TitreCarte>Appareil</TitreCarte>
        <DescriptionCarte>
          {ecran.appareil
            ? ecran.appareil.connecte
              ? "Un appareil est appairé et connecté."
              : "Un appareil est appairé mais hors ligne."
            : "Aucun appareil appairé. Créez un code et saisissez-le sur la tablette ou la télévision."}
        </DescriptionCarte>
        <div className="mt-4 flex flex-col gap-4">
          <CodeAppairage
            action={genererCodeAppairage.bind(null, restaurant.id, ecran.id)}
            dejaAppaire={ecran.appareil !== null}
          />
          {ecran.appareil ? (
            <form action={revoquerAppareil.bind(null, restaurant.id, ecran.appareil.id)}>
              <Bouton type="submit" variante="danger">
                Révoquer l&apos;appareil
              </Bouton>
            </form>
          ) : null}
        </div>
      </Carte>

      <Carte>
        <TitreCarte>Supprimer l&apos;écran</TitreCarte>
        <DescriptionCarte>L&apos;appareil appairé est déconnecté immédiatement.</DescriptionCarte>
        <form action={supprimerEcran.bind(null, restaurant.id, ecran.id)} className="mt-4">
          <Bouton type="submit" variante="danger">
            Supprimer l&apos;écran
          </Bouton>
        </form>
      </Carte>
    </>
  );
}
