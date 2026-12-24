import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  formaterMontant,
  monnaieDeDevise,
  montantPourSaisie,
  MOYENS_REGLEMENT,
  nomDevise,
  paysParCode,
  STATUTS_ABONNEMENT,
} from "@restoeat/shared";
import {
  Badge,
  Bouton,
  Carte,
  Selection,
  Cellule,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import {
  changerFormule,
  changerStatutRestaurant,
  definirFonctionnalite,
  enregistrerPaiementManuel,
  fermerAccesSupport,
  modifierRestaurantAdmin,
  ouvrirAccesSupport,
} from "@/modules/admin/actions";
import { BadgeStatut } from "@/modules/admin/composants/badge-statut";
import { FormulaireAccesSupport } from "@/modules/admin/composants/formulaire-acces-support";
import {
  accesSupportRestaurant,
  historiqueStatuts,
  journalActivite,
} from "@/modules/admin/requetes";
import { FormulairePaiementManuel } from "@/modules/admin/composants/formulaire-paiement-manuel";
import { FormulaireStatutRestaurant } from "@/modules/admin/composants/formulaire-statut-restaurant";
import { LIBELLES_STATUTS } from "@/modules/admin/composants/badge-statut";
import {
  abonnementRestaurant,
  fonctionnalitesRestaurant,
  formules,
  paiementsRestaurant,
  prixPour,
} from "@/modules/abonnements/requetes";
import { villesParPays } from "@/modules/lieux/requetes";
import { FormulaireInfosRestaurant } from "@/modules/restaurants/composants/formulaire-infos-restaurant";
import { restaurantParId } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Restaurant" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PageRestaurantAdmin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const restaurant = await restaurantParId(id);
  if (!restaurant) notFound();
  const [acces, journal, abonnement, catalogue, fonctionnalites, historique, paiements, villes] =
    await Promise.all([
      accesSupportRestaurant(id),
      journalActivite({ restaurantId: id, limite: 20 }),
      abonnementRestaurant(id),
      formules(),
      fonctionnalitesRestaurant(id),
      historiqueStatuts(id),
      paiementsRestaurant(id),
      villesParPays(),
    ]);
  const formuleActuelle = catalogue.find((f) => f.code === abonnement?.formule.code);
  const prixActuel = formuleActuelle ? prixPour(formuleActuelle, restaurant.devise) : null;
  const maintenant = new Date().toISOString();
  const accesEnCours = acces.find((a) => !a.revoque_le && a.fin > maintenant);
  const retour = `/admin/restaurants/${id}`;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{restaurant.nom}</h1>
        <BadgeStatut statut={restaurant.statut} />
      </div>
      <p className="-mt-4 text-sm text-texte-doux">
        {paysParCode(restaurant.pays)?.nom ?? restaurant.pays} · {nomDevise(restaurant.devise)} ·
        adresse /app/{restaurant.slug}
      </p>

      <Carte>
        <TitreCarte>Accès support</TitreCarte>
        <DescriptionCarte>
          Ouvre l&apos;espace du restaurant pour une durée limitée. Un bandeau signale l&apos;accès
          et chaque action est inscrite au journal.
        </DescriptionCarte>
        <div className="mt-4">
          {accesEnCours ? (
            <div className="flex flex-wrap items-center gap-3">
              <Badge ton="alerte">
                Accès en cours ({accesEnCours.mode}) jusqu&apos;à{" "}
                {formaterDateHeure(accesEnCours.fin)}
              </Badge>
              <Link
                href={`/app/${restaurant.slug}`}
                className="text-sm font-medium text-marque hover:underline"
              >
                Entrer dans le restaurant
              </Link>
              <form action={fermerAccesSupport.bind(null, accesEnCours.id, retour)}>
                <Bouton type="submit" variante="secondaire" taille="petite">
                  Mettre fin à l&apos;accès
                </Bouton>
              </form>
            </div>
          ) : (
            <FormulaireAccesSupport action={ouvrirAccesSupport.bind(null, id)} />
          )}
        </div>
      </Carte>

      <Carte>
        <div className="flex flex-wrap items-center gap-3">
          <TitreCarte>Abonnement</TitreCarte>
          {abonnement ? (
            <Badge>
              {abonnement.formule.nom} · {STATUTS_ABONNEMENT[abonnement.statut]} · jusqu&apos;au{" "}
              {formaterDateHeure(abonnement.periodeFin)}
            </Badge>
          ) : (
            <Badge ton="danger">Aucun abonnement</Badge>
          )}
        </div>
        {abonnement ? (
          <div className="mt-4 flex flex-col gap-6">
            <form action={changerFormule.bind(null, id)} className="flex flex-wrap items-end gap-3">
              <div className="w-56">
                <Selection
                  libelle="Formule"
                  name="formule"
                  options={catalogue.map((f) => ({ valeur: f.code, libelle: f.nom }))}
                  defaultValue={abonnement.formule.code}
                />
              </div>
              <Bouton type="submit" variante="secondaire">
                Changer de formule
              </Bouton>
            </form>
            <div>
              <h3 className="mb-3 font-semibold">Enregistrer un paiement reçu</h3>
              <FormulairePaiementManuel
                action={enregistrerPaiementManuel.bind(null, id)}
                devise={prixActuel?.devise ?? restaurant.devise}
                montantSuggere={
                  prixActuel ? montantPourSaisie(prixActuel.montant, prixActuel.devise) : ""
                }
              />
            </div>
            {paiements.length > 0 ? (
              <Tableau>
                <thead>
                  <tr>
                    <EnTete>Date</EnTete>
                    <EnTete>Montant</EnTete>
                    <EnTete>Moyen</EnTete>
                    <EnTete>Référence</EnTete>
                    <EnTete>Jusqu&apos;au</EnTete>
                  </tr>
                </thead>
                <tbody>
                  {paiements.map((p) => (
                    <tr key={p.id}>
                      <Cellule className="whitespace-nowrap">{formaterDateHeure(p.creeLe)}</Cellule>
                      <Cellule className="tabular-nums">
                        {formaterMontant(p.montant, p.devise)}
                      </Cellule>
                      <Cellule>
                        {p.moyen === "carte_stripe"
                          ? "Carte (Stripe)"
                          : (MOYENS_REGLEMENT.find((m) => m.valeur === p.moyen)?.libelle ??
                            p.moyen)}
                      </Cellule>
                      <Cellule>{p.reference ?? "—"}</Cellule>
                      <Cellule className="whitespace-nowrap">
                        {formaterDateHeure(p.periodeFin)}
                      </Cellule>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
            ) : null}
          </div>
        ) : null}
      </Carte>

      <Carte>
        <TitreCarte>Statut du restaurant</TitreCarte>
        <DescriptionCarte>
          Suspendre bloque l&apos;espace, la caisse, les écrans et les commandes en ligne, et
          déconnecte l&apos;équipe. Aucune donnée n&apos;est supprimée.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireStatutRestaurant action={changerStatutRestaurant.bind(null, id)} />
        </div>
        {historique.length > 0 ? (
          <ul className="mt-4 flex flex-col gap-1 text-sm">
            {historique.map((ligne) => (
              <li key={ligne.id}>
                <span className="text-texte-doux">{formaterDateHeure(ligne.cree_le)}</span> ·{" "}
                {LIBELLES_STATUTS[ligne.ancien_statut]} → {LIBELLES_STATUTS[ligne.nouveau_statut]}
                {ligne.motif ? ` (${ligne.motif})` : ""} · {ligne.acteur_type}
              </li>
            ))}
          </ul>
        ) : null}
      </Carte>

      <Carte>
        <TitreCarte>Fonctionnalités</TitreCarte>
        <DescriptionCarte>
          Par défaut, la formule décide. Une dérogation active ou désactive une fonctionnalité pour
          ce restaurant seulement.
        </DescriptionCarte>
        <ul className="mt-4 flex flex-col divide-y divide-bordure">
          {fonctionnalites.map((f) => (
            <li key={f.code} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="text-sm">
                <p className="font-medium">{f.libelle}</p>
                <p className="text-texte-doux">
                  {f.active ? "Active" : "Inactive"}
                  {f.active && f.avecLimite
                    ? ` · ${f.limite === null ? "illimité" : `limite ${f.limite}`}`
                    : ""}
                </p>
              </div>
              <form
                action={definirFonctionnalite.bind(null, id, f.code)}
                className="flex items-end gap-2"
              >
                <select
                  name="etat"
                  aria-label={`Réglage : ${f.libelle}`}
                  defaultValue={
                    f.derogation === null ? "formule" : f.derogation ? "activee" : "desactivee"
                  }
                  className="h-9 rounded-lg border border-bordure bg-surface px-2 text-sm"
                >
                  <option value="formule">Selon la formule</option>
                  <option value="activee">Activée</option>
                  <option value="desactivee">Désactivée</option>
                </select>
                <Bouton type="submit" variante="secondaire" taille="petite">
                  Appliquer
                </Bouton>
              </form>
            </li>
          ))}
        </ul>
      </Carte>

      <Carte>
        <TitreCarte>Informations du restaurant</TitreCarte>
        <DescriptionCarte>Chaque modification est inscrite au journal.</DescriptionCarte>
        <div className="mt-4">
          <FormulaireInfosRestaurant
            action={modifierRestaurantAdmin.bind(null, id)}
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

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Derniers accès support</h2>
        {acces.length === 0 ? (
          <p className="text-sm text-texte-doux">Aucun accès support pour ce restaurant.</p>
        ) : (
          <Tableau>
            <thead>
              <tr>
                <EnTete>Début</EnTete>
                <EnTete>Mode</EnTete>
                <EnTete>Motif</EnTete>
                <EnTete>Fin</EnTete>
              </tr>
            </thead>
            <tbody>
              {acces.map((a) => (
                <tr key={a.id}>
                  <Cellule className="whitespace-nowrap">{formaterDateHeure(a.debut)}</Cellule>
                  <Cellule>{a.mode === "lecture" ? "Lecture" : "Intervention"}</Cellule>
                  <Cellule>{a.motif}</Cellule>
                  <Cellule className="whitespace-nowrap">
                    {formaterDateHeure(a.revoque_le && a.revoque_le < a.fin ? a.revoque_le : a.fin)}
                  </Cellule>
                </tr>
              ))}
            </tbody>
          </Tableau>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Journal du restaurant</h2>
        </div>
        {journal.length === 0 ? (
          <p className="text-sm text-texte-doux">Aucune action enregistrée.</p>
        ) : (
          <Tableau>
            <thead>
              <tr>
                <EnTete>Date</EnTete>
                <EnTete>Action</EnTete>
                <EnTete>Auteur</EnTete>
              </tr>
            </thead>
            <tbody>
              {journal.map((entree) => (
                <tr key={entree.id}>
                  <Cellule className="whitespace-nowrap">
                    {formaterDateHeure(entree.cree_le)}
                  </Cellule>
                  <Cellule className="font-mono text-xs">{entree.action}</Cellule>
                  <Cellule>{entree.acteur_type}</Cellule>
                </tr>
              ))}
            </tbody>
          </Tableau>
        )}
      </section>
    </>
  );
}
