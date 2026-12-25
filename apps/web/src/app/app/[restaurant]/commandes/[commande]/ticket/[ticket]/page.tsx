import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { detailRemise, formaterMontant, formaterTaux, numeroCommande } from "@restoeat/shared";
import { formaterDateHeure } from "@/lib/dates";
import { BoutonImprimer } from "@/modules/caisse/composants/bouton-imprimer";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import { imprimerTicketCaisse } from "@/modules/impression/actions";
import { imprimantesRestaurant } from "@/modules/impression/requetes";
import { ticketParId } from "@/modules/caisse/requetes";
import { LIBELLES_MODES, type ModeCommande } from "@/modules/commandes/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Ticket" };

export default async function PageTicket({
  params,
}: {
  params: Promise<{ restaurant: string; commande: string; ticket: string }>;
}) {
  const { restaurant: slug, commande: commandeId, ticket: ticketId } = await params;
  const contexte = await exigerContexte(slug, "commandes.creer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const ticket = /^[0-9a-f-]{36}$/.test(ticketId)
    ? await ticketParId(restaurant.id, ticketId)
    : null;
  if (!ticket || ticket.commande_id !== commandeId) notFound();
  const { contenu } = ticket;
  const devise = restaurant.devise;
  const fuseau = contenu.restaurant.fuseau_horaire;
  const montant = (valeur: number) => formaterMontant(valeur, devise);
  const imprimantes = (await imprimantesRestaurant(restaurant.id)).filter(
    (imprimante) => imprimante.actif && imprimante.usage === "ticket",
  );

  return (
    <>
      <div className="flex justify-end print:hidden">
        <BoutonImprimer />
      </div>
      {imprimantes.length > 0 ? (
        <div className="mx-auto w-full max-w-sm print:hidden">
          <FormulaireSimple
            action={imprimerTicketCaisse.bind(null, restaurant.id, ticket.id)}
            nom="Envoyer à l'imprimante"
            libelleBouton="Envoyer à l'imprimante"
            champs={[
              {
                type: "liste",
                name: "imprimanteId",
                libelle: "Imprimante",
                options: imprimantes.map((imprimante) => ({
                  valeur: imprimante.id,
                  libelle: imprimante.nom,
                })),
              },
            ]}
          />
        </div>
      ) : null}
      <article
        aria-label={`Ticket n° ${ticket.numero}`}
        className="mx-auto w-full max-w-sm rounded-xl border border-bordure bg-white p-5 font-mono text-sm text-black"
      >
        {ticket.type === "duplicata" ? (
          <p className="mb-3 border-2 border-black py-1 text-center text-lg font-bold">DUPLICATA</p>
        ) : null}
        <header className="text-center">
          <p className="text-base font-bold">{contenu.restaurant.nom}</p>
          {contenu.restaurant.raison_sociale ? <p>{contenu.restaurant.raison_sociale}</p> : null}
          {contenu.restaurant.adresse ? <p>{contenu.restaurant.adresse}</p> : null}
          <p>
            {[contenu.restaurant.code_postal, contenu.restaurant.ville].filter(Boolean).join(" ")}
          </p>
          {contenu.restaurant.telephone ? <p>Tél. {contenu.restaurant.telephone}</p> : null}
          {contenu.restaurant.numero_entreprise ? (
            <p>N° entreprise {contenu.restaurant.numero_entreprise}</p>
          ) : null}
          {contenu.restaurant.numero_tva ? <p>N° TVA {contenu.restaurant.numero_tva}</p> : null}
        </header>
        <p className="mt-3 border-y border-dashed border-black py-1 text-center">
          Ticket n° {ticket.numero} · Commande n° {numeroCommande(contenu.commande)}
          <br />
          {formaterDateHeure(contenu.commande.cree_le, fuseau)} ·{" "}
          {LIBELLES_MODES[contenu.commande.mode as ModeCommande]}
          {contenu.commande.emplacement ? ` · ${contenu.commande.emplacement}` : ""}
        </p>
        <ul className="mt-2">
          {contenu.lignes.map((ligne, index) => (
            <li key={index} className="py-0.5">
              <div className="flex justify-between gap-2">
                <span>
                  {ligne.quantite} × {ligne.nom}
                  {ligne.variante ? ` ${ligne.variante}` : ""}
                </span>
                <span>{montant(ligne.prix_unitaire * ligne.quantite)}</span>
              </div>
              {ligne.options.map((option, rang) => (
                <p key={rang} className="pl-4 text-xs">
                  + {option.quantite > 1 ? `${option.quantite} × ` : ""}
                  {option.nom}
                </p>
              ))}
            </li>
          ))}
        </ul>
        <div className="mt-2 border-t border-dashed border-black pt-2">
          {contenu.remise > 0 ? (
            <>
              <p className="flex justify-between">
                <span>Sous-total</span>
                <span>{montant(contenu.total)}</span>
              </p>
              {detailRemise({
                remise: contenu.remise,
                remiseLibelle: contenu.remise_libelle,
                codePromo: contenu.code_promo,
                pourcentage: contenu.code_promo_pourcentage,
                remisePoints: contenu.remise_points,
                pointsUtilises: contenu.points_utilises,
              }).map((ligne) => (
                <p key={ligne.libelle} className="flex justify-between">
                  <span>{ligne.libelle}</span>
                  <span>− {montant(ligne.montant)}</span>
                </p>
              ))}
            </>
          ) : null}
          <p className="flex justify-between text-base font-bold">
            <span>TOTAL TTC</span>
            <span>{montant(contenu.a_payer)}</span>
          </p>
          {contenu.tva.map((taux) => (
            <p key={taux.taux_pdm} className="flex justify-between text-xs">
              <span>
                TVA {formaterTaux(taux.taux_pdm)} % sur {montant(taux.base_ttc)}
              </span>
              <span>{montant(taux.tva)}</span>
            </p>
          ))}
        </div>
        {contenu.paiements.length > 0 ? (
          <div className="mt-2 border-t border-dashed border-black pt-2">
            {contenu.paiements.map((paiement, index) => (
              <p key={index} className="flex justify-between">
                <span>{paiement.moyen}</span>
                <span>{montant(paiement.montant)}</span>
              </p>
            ))}
            {contenu.paiements
              .filter((paiement) => paiement.rendu)
              .map((paiement, index) => (
                <p key={`r${index}`} className="flex justify-between text-xs">
                  <span>Rendu monnaie</span>
                  <span>{montant(paiement.rendu ?? 0)}</span>
                </p>
              ))}
          </div>
        ) : null}
        {contenu.carte_fidelite ? (
          <p className="mt-2">Carte de fidélité : {contenu.carte_fidelite}</p>
        ) : null}
        {contenu.points ? (
          <p className="mt-2">
            Points de fidélité : {contenu.points.solde}
            {contenu.points.gagnes > 0 ? ` (+${contenu.points.gagnes})` : ""}
          </p>
        ) : null}
        <p className="mt-3 text-center text-xs">
          Encaissements déclarés par le restaurant. Merci de votre visite !
        </p>
      </article>
    </>
  );
}
