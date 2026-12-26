import type { Metadata } from "next";
import Link from "next/link";
import {
  Alerte,
  Badge,
  BadgePremium,
  Bouton,
  Carte,
  DescriptionCarte,
  TitreCarte,
} from "@/components/ui";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import {
  commandePossible,
  emplacementScanne,
  sansLivraison,
  sectionsCarte,
  vitrine,
} from "@/modules/marketplace/requetes";
import {
  ajouterEcran,
  ajouterPoste,
  basculerEcran,
  basculerPoste,
  supprimerPoste,
} from "@/modules/preparation/actions";
import { BoutonApercu } from "@/modules/preparation/composants/apercu-ecran";
import {
  ecransRestaurant,
  LIBELLES_TYPE_ECRAN,
  postesRestaurant,
} from "@/modules/preparation/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Réglages des écrans" };

export default async function PageEcrans({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  const { restaurant: slug } = await params;
  const { erreur } = await searchParams;
  const contexte = await exigerContexte(slug, "materiel.gerer");
  if (!contexte) return null;
  const { restaurant, permissions } = contexte;
  const [ecrans, postes, fonctionnalites, donneesBorne, qr] = await Promise.all([
    ecransRestaurant(restaurant.id),
    postesRestaurant(restaurant.id),
    fonctionnalitesRestaurant(restaurant.id),
    vitrine(slug),
    emplacementScanne(slug),
  ]);
  const borneOuverte =
    donneesBorne !== null &&
    commandePossible(sansLivraison(donneesBorne), qr) &&
    sectionsCarte(donneesBorne).length > 0;
  const active = (code: string) =>
    fonctionnalites.find((fonctionnalite) => fonctionnalite.code === code)?.active ?? false;
  const premium = active("postes_preparation");
  const comptoirPublic = active("ecran_comptoir_public");
  const limite = fonctionnalites.find((fonctionnalite) => fonctionnalite.code === "ecrans")?.limite;
  const actifs = ecrans.filter((ecran) => ecran.actif).length;

  return (
    <>
      <h1 className="text-2xl font-bold">Réglages des écrans</h1>
      {erreur ? <Alerte ton="danger">{erreur}</Alerte> : null}

      <Carte>
        <TitreCarte>Écrans de cuisine</TitreCarte>
        <DescriptionCarte>
          Chaque écran affiche les commandes à préparer en temps réel. Ouvrez-le sur cet appareil,
          ou appairez une tablette ou une télévision avec un code.
          {limite
            ? ` Votre formule permet ${limite} écran${limite > 1 ? "s" : ""} actif${limite > 1 ? "s" : ""}.`
            : ""}
        </DescriptionCarte>
        {ecrans.length > 0 ? (
          <ul className="mt-4 divide-y divide-bordure" aria-label="Écrans">
            {ecrans.map((ecran) => (
              <li key={ecran.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="flex flex-col">
                  <span className="flex items-center gap-2 font-medium">
                    {ecran.nom}
                    {ecran.actif ? null : <Badge>Désactivé</Badge>}
                  </span>
                  <span className="text-sm text-texte-doux">
                    {LIBELLES_TYPE_ECRAN[ecran.type]} ·{" "}
                    {ecran.appareil
                      ? ecran.appareil.connecte
                        ? "appareil connecté"
                        : "appareil hors ligne"
                      : "aucun appareil appairé"}
                  </span>
                </span>
                <span className="flex flex-wrap gap-2">
                  <Link
                    href={`/ecran/${ecran.id}`}
                    className="inline-flex h-10 items-center rounded-xl border border-bordure px-4 text-sm font-medium hover:bg-surface-relief"
                  >
                    Ouvrir
                  </Link>
                  <BoutonApercu
                    adresse={`/ecran/${ecran.id}/apercu`}
                    nom={ecran.nom}
                    portrait={ecran.orientation === "portrait"}
                  />
                  <Link
                    href={`/app/${slug}/ecrans/${ecran.id}`}
                    className="inline-flex h-10 items-center rounded-xl border border-bordure px-4 text-sm font-medium hover:bg-surface-relief"
                    aria-label={`Régler l'écran ${ecran.nom}`}
                  >
                    Régler
                  </Link>
                  <form action={basculerEcran.bind(null, restaurant.id, ecran.id, !ecran.actif)}>
                    <Bouton
                      type="submit"
                      variante="secondaire"
                      aria-label={`${ecran.actif ? "Désactiver" : "Activer"} l'écran ${ecran.nom}`}
                    >
                      {ecran.actif ? "Désactiver" : "Activer"}
                    </Bouton>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-texte-doux">Aucun écran pour l&apos;instant.</p>
        )}
        {limite && actifs >= limite ? (
          <p className="mt-4 text-sm text-texte-doux">
            Limite atteinte. Passez en Premium pour ajouter des écrans par poste.
          </p>
        ) : (
          <div className="mt-4">
            <FormulaireSimple
              action={ajouterEcran.bind(null, restaurant.id)}
              nom="Nouvel écran"
              libelleBouton="Ajouter l'écran"
              champs={[
                { type: "texte", name: "nom", libelle: "Nom de l'écran", defaut: "Cuisine" },
                {
                  type: "liste",
                  name: "type",
                  libelle: "Type",
                  options: [
                    { valeur: "toutes_commandes", libelle: LIBELLES_TYPE_ECRAN.toutes_commandes },
                    ...(premium
                      ? [{ valeur: "preparation", libelle: LIBELLES_TYPE_ECRAN.preparation }]
                      : []),
                    ...(comptoirPublic
                      ? [
                          { valeur: "comptoir", libelle: LIBELLES_TYPE_ECRAN.comptoir },
                          { valeur: "statut_client", libelle: LIBELLES_TYPE_ECRAN.statut_client },
                        ]
                      : []),
                  ],
                },
              ]}
            />
          </div>
        )}
      </Carte>

      <Carte>
        <TitreCarte>Borne de commande</TitreCarte>
        <DescriptionCarte>
          L&apos;écran où le client compose sa commande au restaurant. La livraison n&apos;y est pas
          proposée : elle reste sur le menu en ligne et à la caisse.
        </DescriptionCarte>
        <div className="mt-4">
          {borneOuverte ? (
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/restaurants/${slug}/commander?borne=1`}
                className="inline-flex h-11 items-center rounded-xl border border-bordure px-4 text-sm font-medium hover:bg-surface-relief"
              >
                Ouvrir la borne
              </Link>
              <BoutonApercu
                adresse={`/restaurants/${slug}/commander?borne=1&apercu=1`}
                nom="Borne de commande"
              />
            </div>
          ) : (
            <p className="text-sm text-texte-doux">
              L&apos;aperçu sera disponible quand les clients pourront commander en ligne.
            </p>
          )}
        </div>
      </Carte>

      <Carte>
        <TitreCarte className="flex items-center gap-2">
          Postes de préparation {premium ? null : <BadgePremium />}
        </TitreCarte>
        <DescriptionCarte>
          Un poste désigne qui prépare (Grill, Bar, Pâtisserie). Un produit peut aller vers
          plusieurs postes ; chaque poste reçoit sa tâche et la commande n&apos;est prête que quand
          tous ont fini.
        </DescriptionCarte>
        {premium ? (
          <>
            {postes.length > 0 ? (
              <ul className="mt-4 divide-y divide-bordure" aria-label="Postes de préparation">
                {postes.map((poste) => (
                  <li
                    key={poste.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="size-4 rounded-full"
                        style={{ backgroundColor: poste.couleur }}
                        aria-hidden
                      />
                      <span className="font-medium">{poste.nom}</span>
                      {poste.actif ? null : <Badge>Désactivé</Badge>}
                    </span>
                    <span className="flex gap-2">
                      <form
                        action={basculerPoste.bind(null, restaurant.id, poste.id, !poste.actif)}
                      >
                        <Bouton
                          type="submit"
                          variante="secondaire"
                          aria-label={`${poste.actif ? "Désactiver" : "Activer"} le poste ${poste.nom}`}
                        >
                          {poste.actif ? "Désactiver" : "Activer"}
                        </Bouton>
                      </form>
                      <form action={supprimerPoste.bind(null, restaurant.id, poste.id)}>
                        <Bouton
                          type="submit"
                          variante="secondaire"
                          aria-label={`Supprimer le poste ${poste.nom}`}
                        >
                          Supprimer
                        </Bouton>
                      </form>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="mt-4">
              <FormulaireSimple
                action={ajouterPoste.bind(null, restaurant.id)}
                nom="Nouveau poste"
                libelleBouton="Ajouter le poste"
                champs={[
                  { type: "texte", name: "nom", libelle: "Nom du poste" },
                  {
                    type: "couleur",
                    name: "couleur",
                    libelle: "Couleur",
                    defaut: "#dc2626",
                  },
                ]}
              />
            </div>
          </>
        ) : (permissions as string[]).includes("abonnement.gerer") ? (
          <Link
            href={`/app/${slug}/abonnement`}
            className="mt-4 inline-block font-medium text-marque hover:underline"
          >
            Voir les formules →
          </Link>
        ) : null}
      </Carte>
    </>
  );
}
