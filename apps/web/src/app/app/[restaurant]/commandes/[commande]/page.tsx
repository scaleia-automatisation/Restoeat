import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { detailRemise, formaterMontant } from "@restoeat/shared";
import { Badge, Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { formaterDateHeure, formaterHeure } from "@/lib/dates";
import { annulerCommande, changerStatutCommande } from "@/modules/commandes/actions";
import { FormulaireAnnulation } from "@/modules/commandes/composants/formulaire-annulation";
import { lignesParEtape, ListeChoix } from "@/modules/commandes/composants/liste-choix";
import {
  ficheCommande,
  LIBELLES_MODES,
  LIBELLES_PAIEMENTS,
  LIBELLES_STATUTS,
  type StatutCommande,
  type StatutPaiement,
} from "@/modules/commandes/requetes";
import { actionsStatut, TONS_PAIEMENTS, TONS_STATUTS } from "@/modules/commandes/statuts";
import { SectionCaisse } from "@/modules/caisse/composants/section-caisse";
import { SectionCommandeImpayee } from "@/modules/caisses/composants/formulaire-impayee";
import { SectionImpression } from "@/modules/impression/composants/section-impression";
import { SectionPreparation } from "@/modules/preparation/composants/section-preparation";
import { postesRestaurant, tachesCommande } from "@/modules/preparation/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Commande" };

function libelleEvenement(evenement: string, ancien: string | null, nouveau: string | null) {
  const statut = (valeur: string | null) =>
    valeur ? (LIBELLES_STATUTS[valeur as StatutCommande] ?? valeur) : "";
  if (evenement === "creation") return `Commande créée (${statut(nouveau)})`;
  if (evenement === "statut") return `${statut(ancien)} → ${statut(nouveau)}`;
  if (evenement === "annulation") return `Annulée : ${nouveau ?? ""}`;
  if (evenement === "paiement") {
    const paiement = (valeur: string | null) =>
      valeur ? (LIBELLES_PAIEMENTS[valeur as StatutPaiement] ?? valeur) : "";
    return `Paiement : ${paiement(ancien)} → ${paiement(nouveau)}`;
  }
  if (evenement === "annulation_encaissement") return `Encaissement annulé : ${nouveau ?? ""}`;
  if (evenement === "remboursement") return `Remboursement : ${nouveau ?? ""}`;
  if (evenement === "remise") return `Remise : ${nouveau ?? ""}`;
  if (evenement === "reaffectation") return `Réaffecté : ${ancien ?? ""} → ${nouveau ?? ""}`;
  return evenement;
}

export default async function PageCommande({
  params,
}: {
  params: Promise<{ restaurant: string; commande: string }>;
}) {
  const { restaurant: slug, commande: commandeId } = await params;
  const contexte = await exigerContexte(slug, "commandes.creer");
  if (!contexte) return null;
  const { restaurant, permissions } = contexte;
  const commande = /^[0-9a-f-]{36}$/.test(commandeId)
    ? await ficheCommande(restaurant.id, commandeId)
    : null;
  if (!commande) notFound();
  const [taches, postes] = await Promise.all([
    tachesCommande(commande.id),
    postesRestaurant(restaurant.id),
  ]);
  const devise = restaurant.devise;
  const fuseau = restaurant.fuseauHoraire;
  const actions = actionsStatut(commande.statut, commande.mode, commande.origine);
  const dejaPaye = commande.montantPaye - commande.montantRembourse;
  const reste = commande.total - commande.remise - dejaPaye;
  const encaissable =
    commande.statut !== "annulee" && reste > 0 && permissions.includes("encaissements.enregistrer");
  const client = [commande.client.prenom, commande.client.nom].filter(Boolean).join(" ");
  const minutes = Math.round(
    ((commande.termineeLe ? new Date(commande.termineeLe) : new Date()).getTime() -
      new Date(commande.creeLe).getTime()) /
      60_000,
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Commande n° {commande.numero}</h1>
        <Badge ton={TONS_STATUTS[commande.statut]}>{LIBELLES_STATUTS[commande.statut]}</Badge>
        <Badge ton={TONS_PAIEMENTS[commande.statutPaiement]}>
          {LIBELLES_PAIEMENTS[commande.statutPaiement]}
        </Badge>
        {commande.corrigee ? <Badge ton="alerte">Corrigé</Badge> : null}
        {encaissable ? (
          <a
            href="#encaissement"
            className="ml-auto inline-flex h-11 items-center rounded-xl bg-marque px-4 text-sm font-medium text-sur-marque shadow-sm hover:bg-marque-survol"
          >
            Encaisser {formaterMontant(reste, devise)}
          </a>
        ) : null}
      </div>

      <Carte>
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-texte-doux">Mode</dt>
            <dd className="font-medium">
              {LIBELLES_MODES[commande.mode]}
              {commande.emplacement ? ` · ${commande.emplacement}` : ""}
            </dd>
          </div>
          <div>
            <dt className="text-texte-doux">Passée le</dt>
            <dd className="font-medium">{formaterDateHeure(commande.creeLe, fuseau)}</dd>
          </div>
          <div>
            <dt className="text-texte-doux">{commande.termineeLe ? "Durée" : "Temps écoulé"}</dt>
            <dd className="font-medium">{minutes} min</dd>
          </div>
          {commande.programmeePour ? (
            <div>
              <dt className="text-texte-doux">
                {commande.mode === "livraison"
                  ? "Livraison prévue"
                  : commande.mode === "sur_place"
                    ? "Programmée pour"
                    : "Retrait prévu"}
              </dt>
              <dd className="font-medium">{formaterDateHeure(commande.programmeePour, fuseau)}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-texte-doux">Client</dt>
            <dd className="font-medium">
              {client || "—"}
              {commande.client.telephone ? ` · ${commande.client.telephone}` : ""}
            </dd>
          </div>
          {commande.points ? (
            <div>
              <dt className="text-texte-doux">Points de fidélité du client</dt>
              <dd className="font-medium">
                {commande.points.solde} points
                {commande.points.gagnes > 0 ? ` (+${commande.points.gagnes} ici)` : ""}
              </dd>
            </div>
          ) : null}
          {commande.paiementPrevu ? (
            <div>
              <dt className="text-texte-doux">Commandée à la borne</dt>
              <dd className="font-medium">
                {commande.paiementPrevu === "carte"
                  ? "Paiement par carte au comptoir"
                  : "Paiement au comptoir"}
              </dd>
            </div>
          ) : null}
          {commande.carteFidelite ? (
            <div>
              <dt className="text-texte-doux">Carte de fidélité</dt>
              <dd className="font-medium">{commande.carteFidelite}</dd>
            </div>
          ) : null}
          {commande.livraison ? (
            <div className="sm:col-span-2">
              <dt className="text-texte-doux">Livraison</dt>
              <dd className="font-medium">
                {commande.livraison.adresse}
                {commande.livraison.indications ? ` · ${commande.livraison.indications}` : ""}
                {commande.livraison.frais > 0
                  ? ` · frais ${formaterMontant(commande.livraison.frais, restaurant.devise)}`
                  : ""}
              </dd>
            </div>
          ) : null}
          {commande.tempsEstime !== null ? (
            <div>
              <dt className="text-texte-doux">Temps estimé</dt>
              <dd className="font-medium">{commande.tempsEstime} min</dd>
            </div>
          ) : null}
        </dl>
        {commande.instructions ? (
          <p className="mt-4 rounded-xl bg-alerte-doux p-3 text-sm">
            <span className="font-semibold">Instructions : </span>
            {commande.instructions}
          </p>
        ) : null}
      </Carte>

      <Carte>
        <TitreCarte>Produits</TitreCarte>
        <ul className="mt-3 divide-y divide-bordure" aria-label="Produits de la commande">
          {commande.lignes.map((ligne) => (
            <li key={ligne.id} className="py-2">
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 break-words text-lg font-bold">
                  {ligne.quantite} × {ligne.nomProduit}
                  {ligne.nomVariante ? ` · ${ligne.nomVariante}` : ""}
                </p>
                <span className="shrink-0 font-medium">
                  {formaterMontant(ligne.prixUnitaire * ligne.quantite, devise)}
                </span>
              </div>
              <ListeChoix
                lignes={lignesParEtape(
                  ligne.options.map((option) => ({
                    etape: option.etape,
                    libelle: `${option.quantite > 1 ? `${option.quantite} × ` : ""}${option.nom}${
                      option.montant > 0 ? ` (+ ${formaterMontant(option.montant, devise)})` : ""
                    }`,
                  })),
                )}
              />
              {ligne.instructions ? (
                <p className="text-sm italic text-texte-doux">« {ligne.instructions} »</p>
              ) : null}
            </li>
          ))}
        </ul>
        <dl className="mt-3 flex flex-col gap-1 border-t border-bordure pt-3 text-sm">
          {commande.remise > 0 ? (
            <>
              <div className="flex justify-between">
                <dt>Sous-total</dt>
                <dd>{formaterMontant(commande.total, devise)}</dd>
              </div>
              {detailRemise({ ...commande, pourcentage: commande.codePromoPourcentage }).map(
                (ligne) => (
                  <div key={ligne.libelle} className="flex justify-between">
                    <dt>{ligne.libelle}</dt>
                    <dd>− {formaterMontant(ligne.montant, devise)}</dd>
                  </div>
                ),
              )}
            </>
          ) : null}
          <div className="flex justify-between text-base font-bold">
            <dt>Total</dt>
            <dd>{formaterMontant(commande.total - commande.remise, devise)}</dd>
          </div>
          <div className="flex justify-between text-texte-doux">
            <dt>Dont TVA</dt>
            <dd>{formaterMontant(commande.totalTva, devise)}</dd>
          </div>
        </dl>
      </Carte>

      <SectionCaisse
        restaurantId={restaurant.id}
        slug={slug}
        commandeId={commande.id}
        devise={devise}
        fuseau={fuseau}
        annulee={commande.statut === "annulee"}
        total={commande.total}
        remise={commande.remise}
        reste={reste}
        dejaPaye={dejaPaye}
        permissions={permissions}
      />

      <SectionPreparation
        restaurantId={restaurant.id}
        taches={taches}
        postes={postes}
        peutCorriger={
          permissions.includes("preparation.corriger") &&
          permissions.includes("preparation.valider")
        }
        terminee={["servie", "recuperee", "annulee"].includes(commande.statut)}
      />

      {commande.statut !== "annulee" &&
      dejaPaye === 0 &&
      reste > 0 &&
      permissions.includes("commandes.annuler") ? (
        <SectionCommandeImpayee restaurantId={restaurant.id} commandeId={commande.id} />
      ) : null}

      <SectionImpression
        restaurantId={restaurant.id}
        commandeId={commande.id}
        fuseau={restaurant.fuseauHoraire}
      />

      {actions.length > 0 ? (
        <Carte className="flex flex-wrap items-center gap-2">
          <TitreCarte className="mr-auto">Avancer la commande</TitreCarte>
          {actions.map((action, index) => (
            <form
              key={action.statut}
              action={changerStatutCommande.bind(null, restaurant.id, commande.id, action.statut)}
            >
              <Bouton type="submit" variante={index === 0 ? "principal" : "secondaire"}>
                {action.libelle}
              </Bouton>
            </form>
          ))}
        </Carte>
      ) : null}

      {actions.length > 0 && permissions.includes("commandes.annuler") ? (
        <Carte>
          <TitreCarte>
            {commande.statut === "en_attente" && commande.origine !== "caisse"
              ? "Refuser la commande"
              : "Annuler la commande"}
          </TitreCarte>
          <DescriptionCarte>
            L&apos;annulation est définitive et garde la trace du motif et de votre nom.
          </DescriptionCarte>
          <div className="mt-3">
            <FormulaireAnnulation action={annulerCommande.bind(null, restaurant.id, commande.id)} />
          </div>
        </Carte>
      ) : null}
      {commande.motifAnnulation ? (
        <Carte>
          <TitreCarte>Motif de l&apos;annulation</TitreCarte>
          <p className="mt-2">{commande.motifAnnulation}</p>
        </Carte>
      ) : null}

      <Carte>
        <TitreCarte>Historique</TitreCarte>
        <ol className="mt-3 flex flex-col gap-1 text-sm" aria-label="Historique de la commande">
          {commande.historique.map((evenement) => (
            <li key={evenement.id}>
              <span className="text-texte-doux">{formaterHeure(evenement.le, fuseau)}</span>{" "}
              {libelleEvenement(evenement.evenement, evenement.ancien, evenement.nouveau)}
              {evenement.par ? ` · ${evenement.par}` : ""}
            </li>
          ))}
        </ol>
      </Carte>
    </>
  );
}
