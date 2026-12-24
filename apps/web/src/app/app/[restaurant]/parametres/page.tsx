import type { Metadata } from "next";
import { DEVISES, monnaieDeDevise, montantPourSaisie } from "@restoeat/shared";
import { Badge, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import {
  ajouterMoyenPaiement,
  deplacerMoyenPaiement,
  enregistrerModeCommande,
  enregistrerMoyenPaiement,
  reglerLiberationAuto,
  supprimerMoyenPaiement,
} from "@/modules/salle/actions";
import { liberationAutoTables, modesCommande, moyensPaiement } from "@/modules/salle/requetes";
import { SectionFidelite } from "@/modules/fidelite/composants/section-fidelite";
import { SectionCodesPromo } from "@/modules/promos/composants/section-codes-promo";
import { villesParPays } from "@/modules/lieux/requetes";
import { modifierInfosRestaurant } from "@/modules/restaurants/actions";
import { FormulaireInfosRestaurant } from "@/modules/restaurants/composants/formulaire-infos-restaurant";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Paramètres" };

const LIBELLES_MODES = {
  sur_place: "Sur place",
  emporter: "À emporter",
  click_collect: "À emporter",
  livraison: "Livraison",
} as const;

export default async function PageParametres({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "parametres.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [moyens, modes, fonctionnalites, villes, liberationAuto] = await Promise.all([
    moyensPaiement(restaurant.id),
    modesCommande(restaurant.id),
    fonctionnalitesRestaurant(restaurant.id),
    villesParPays(),
    liberationAutoTables(restaurant.id),
  ]);
  // « À emporter » : un seul réglage pour la caisse et pour les commandes en ligne (R8.2).
  const enLigne = modes.find((mode) => mode.mode === "click_collect");
  const modesAffiches = modes
    .filter((mode) => mode.mode !== "click_collect")
    .map((mode) =>
      mode.mode === "emporter" && enLigne
        ? {
            ...mode,
            actif: mode.actif || enLigne.actif,
            delaiMinimum: enLigne.actif ? enLigne.delaiMinimum : mode.delaiMinimum,
            aAligner: mode.actif !== enLigne.actif,
          }
        : { ...mode, aAligner: false },
    );
  const livraisonPremium =
    fonctionnalites.find((fonctionnalite) => fonctionnalite.code === "livraison")?.active ?? false;
  const tablesPremium =
    fonctionnalites.find((fonctionnalite) => fonctionnalite.code === "tables_chevalets")?.active ??
    false;
  const symbole = DEVISES[restaurant.devise].symbole;
  const saisieMontant = (montant: number) =>
    montant === 0 ? "" : montantPourSaisie(montant, restaurant.devise);

  return (
    <>
      <h1 className="text-2xl font-bold">Paramètres</h1>
      <Carte>
        <TitreCarte>Informations du restaurant</TitreCarte>
        <DescriptionCarte>
          Utilisées sur les tickets, les factures et la vitrine en ligne.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireInfosRestaurant
            action={modifierInfosRestaurant.bind(null, restaurant.id)}
            villes={villes}
            initial={{
              nom: restaurant.nom,
              raisonSociale: restaurant.raisonSociale ?? "",
              numeroEntreprise: restaurant.numeroEntreprise ?? "",
              numeroTva: restaurant.numeroTva ?? "",
              adresse: restaurant.adresse ?? "",
              codePostal: restaurant.codePostal ?? "",
              pays: restaurant.pays,
              ville: restaurant.ville ?? "",
              latitude: restaurant.latitude?.toString() ?? "",
              longitude: restaurant.longitude?.toString() ?? "",
              telephone: restaurant.telephone ?? "",
              emailContact: restaurant.emailContact ?? "",
              monnaie: monnaieDeDevise(restaurant.devise),
              fuseauHoraire: restaurant.fuseauHoraire,
              heureDebutJournee: restaurant.heureDebutJournee,
            }}
          />
        </div>
      </Carte>

      <Carte>
        <TitreCarte>Moyens de paiement</TitreCarte>
        <DescriptionCarte>
          Les moyens actifs sont proposés à la caisse, dans cet ordre. « Accepté en ligne » : le
          client peut payer ainsi au retrait ou à la livraison. Un encaissement reste une
          déclaration du vendeur, pas une confirmation bancaire.
        </DescriptionCarte>
        <ul className="mt-4 flex flex-col divide-y divide-bordure" aria-label="Moyens de paiement">
          {moyens.map((moyen, index) => (
            <li key={moyen.id} className="flex flex-wrap items-end justify-between gap-3 py-3">
              <div className="flex-1">
                <FormulaireSimple
                  action={enregistrerMoyenPaiement.bind(null, restaurant.id, moyen.id)}
                  nom={`Moyen ${moyen.libelle}`}
                  libelleBouton="Enregistrer"
                  champs={[
                    { type: "texte", name: "libelle", libelle: "Nom", defaut: moyen.libelle },
                    { type: "case", name: "actif", libelle: "Actif", defaut: moyen.actif },
                    {
                      type: "case",
                      name: "enLigne",
                      libelle: "Accepté en ligne",
                      defaut: moyen.disponibleMarketplace,
                    },
                  ]}
                />
              </div>
              <div className="flex items-center gap-1 pb-0.5">
                {moyen.renduMonnaie ? <Badge ton="info">Rendu monnaie</Badge> : null}
                <form action={deplacerMoyenPaiement.bind(null, restaurant.id, moyen.id, "haut")}>
                  <button
                    type="submit"
                    disabled={index === 0}
                    className="rounded-lg px-2 py-1 text-texte-doux hover:bg-surface-relief disabled:opacity-30"
                    aria-label={`Monter ${moyen.libelle}`}
                  >
                    ↑
                  </button>
                </form>
                <form action={deplacerMoyenPaiement.bind(null, restaurant.id, moyen.id, "bas")}>
                  <button
                    type="submit"
                    disabled={index === moyens.length - 1}
                    className="rounded-lg px-2 py-1 text-texte-doux hover:bg-surface-relief disabled:opacity-30"
                    aria-label={`Descendre ${moyen.libelle}`}
                  >
                    ↓
                  </button>
                </form>
                {moyen.code === "autre" ? (
                  <form action={supprimerMoyenPaiement.bind(null, restaurant.id, moyen.id)}>
                    <button
                      type="submit"
                      className="rounded-lg px-2 py-1 text-texte-doux hover:text-danger"
                      aria-label={`Supprimer ${moyen.libelle}`}
                    >
                      ×
                    </button>
                  </form>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-4 border-t border-bordure pt-4">
          <FormulaireSimple
            action={ajouterMoyenPaiement.bind(null, restaurant.id)}
            nom="Nouveau moyen de paiement"
            libelleBouton="Ajouter le moyen"
            champs={[{ type: "texte", name: "libelle", libelle: "Autre moyen (ex. Free Money)" }]}
          />
        </div>
      </Carte>

      <SectionCodesPromo restaurantId={restaurant.id} fuseau={restaurant.fuseauHoraire} />

      <SectionFidelite restaurantId={restaurant.id} devise={restaurant.devise} />

      <Carte>
        <TitreCarte>Modes de commande</TitreCarte>
        <DescriptionCarte>
          Les modes actifs sont proposés à la prise de commande. Le délai minimum s&apos;applique
          aux commandes en ligne : le client ne peut pas demander son retrait plus tôt.
        </DescriptionCarte>
        <div className="mt-4 flex flex-col gap-5">
          {modesAffiches.map((reglage) => {
            const verrouille = reglage.mode === "livraison" && !livraisonPremium;
            return (
              <section
                key={reglage.mode}
                aria-label={`Mode ${LIBELLES_MODES[reglage.mode]}`}
                className="rounded-xl border border-bordure p-4"
              >
                <h3 className="mb-2 flex items-center gap-2 font-semibold">
                  {LIBELLES_MODES[reglage.mode]}
                </h3>
                {reglage.aAligner ? (
                  <p className="mb-3 text-sm text-alerte">
                    {enLigne?.actif
                      ? "Actif seulement pour les commandes en ligne : enregistrez pour l'activer aussi en caisse."
                      : "Actif seulement en caisse : enregistrez pour l'activer aussi pour les commandes en ligne."}
                  </p>
                ) : null}
                {verrouille ? (
                  <p className="text-sm text-texte-doux">
                    La livraison est incluse dans les formules Essentiel et Premium. Elle a été
                    désactivée pour ce restaurant : contactez le support Eatresto.
                  </p>
                ) : (
                  <FormulaireSimple
                    action={enregistrerModeCommande.bind(null, restaurant.id, reglage.mode)}
                    nom={`Réglages ${LIBELLES_MODES[reglage.mode]}`}
                    libelleBouton="Enregistrer"
                    champs={[
                      { type: "case", name: "actif", libelle: "Actif", defaut: reglage.actif },
                      {
                        type: "texte",
                        name: "delaiMinimum",
                        libelle: "Délai minimum (min)",
                        inputMode: "numeric",
                        defaut: String(reglage.delaiMinimum),
                      },
                      ...(reglage.mode === "livraison"
                        ? ([
                            {
                              type: "texte",
                              name: "fraisLivraison",
                              libelle: `Frais (${symbole})`,
                              montant: restaurant.devise,
                              defaut: saisieMontant(reglage.fraisLivraison),
                            },
                            {
                              type: "texte",
                              name: "minimumCommande",
                              libelle: `Minimum (${symbole})`,
                              montant: restaurant.devise,
                              defaut: saisieMontant(reglage.minimumCommande),
                            },
                            {
                              type: "texte",
                              name: "zoneLivraison",
                              libelle: "Zone de livraison",
                              aide: "Quartiers ou distance, affichés au client.",
                              defaut: reglage.zoneLivraison,
                            },
                            {
                              type: "texte",
                              name: "rayonKm",
                              libelle: "Rayon de livraison (km, facultatif)",
                              aide: "Refuse les adresses plus éloignées quand le client partage sa position.",
                              inputMode: "decimal",
                              defaut:
                                reglage.rayonKm === null
                                  ? ""
                                  : String(reglage.rayonKm).replace(".", ","),
                            },
                            {
                              type: "texte",
                              name: "modalitesRemise",
                              libelle: "Modalités de remise",
                              aide: "Par exemple : le livreur vous appelle à l'arrivée, paiement à la livraison.",
                              defaut: reglage.modalitesRemise,
                            },
                          ] as const)
                        : []),
                    ]}
                  />
                )}
              </section>
            );
          })}
        </div>
      </Carte>

      {tablesPremium ? (
        <Carte>
          <TitreCarte>Libération automatique de la table après paiement</TitreCarte>
          <DescriptionCarte>
            Pour les restaurants où le client paie après avoir mangé. Dès qu&apos;une commande sur
            place est entièrement payée, elle passe à « Servie » et sa table redevient libre. Si le
            client paie dès la prise de commande, la table reste occupée : libérez-la depuis le plan
            des tables.
          </DescriptionCarte>
          <div className="mt-4">
            <FormulaireSimple
              action={reglerLiberationAuto.bind(null, restaurant.id)}
              nom="Libération automatique de la table"
              libelleBouton="Enregistrer"
              champs={[
                {
                  type: "case",
                  name: "liberationAuto",
                  libelle: "Libérer la table dès que la commande est payée",
                  defaut: liberationAuto,
                },
              ]}
            />
          </div>
        </Carte>
      ) : null}
    </>
  );
}
