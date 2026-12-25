import { randomUUID } from "node:crypto";
import Link from "next/link";
import { formaterMontant, montantPourSaisie, type Devise } from "@restoeat/shared";
import { Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { appliquerRemise, encaisser, imprimerTicket, rembourser } from "@/modules/caisse/actions";
import { ListeEncaissements } from "@/modules/caisse/composants/liste-encaissements";
import { caisseCommande, moyensActifs } from "@/modules/caisse/requetes";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import { RemiseCommande } from "@/modules/remises/composants/remise-commande";
import { reglagesRemise } from "@/modules/remises/requetes";

/** Encaissements d'une commande : saisie, liste, corrections, remise, remboursement, ticket. */
export async function SectionCaisse({
  restaurantId,
  slug,
  commandeId,
  devise,
  fuseau,
  annulee,
  total,
  remise,
  motifRemise,
  produits,
  reste,
  dejaPaye,
  permissions,
}: {
  restaurantId: string;
  slug: string;
  commandeId: string;
  devise: Devise;
  fuseau: string;
  annulee: boolean;
  total: number;
  remise: number;
  /** Motif interne de la remise, pour l'équipe seulement. */
  motifRemise: string | null;
  /** Prix des produits, hors livraison et avant remise. */
  produits: number;
  reste: number;
  dejaPaye: number;
  permissions: string[];
}) {
  const [{ encaissements, remboursements, tickets }, moyens, remises] = await Promise.all([
    caisseCommande(commandeId),
    moyensActifs(restaurantId),
    reglagesRemise(restaurantId),
  ]);
  const peutEncaisser = permissions.includes("encaissements.enregistrer");
  const peutCorriger = permissions.includes("encaissements.corriger");
  const options = moyens.map((moyen) => ({ valeur: moyen.id, libelle: moyen.libelle }));
  // Une clé par affichage : un double envoi du même formulaire n'encaisse qu'une fois.
  const cle = randomUUID();

  return (
    <Carte id="encaissement" className="scroll-mt-24">
      <TitreCarte>Encaissement</TitreCarte>
      <DescriptionCarte>
        Encaissements déclarés par l&apos;équipe : ce ne sont pas des confirmations bancaires.
      </DescriptionCarte>
      <dl className="mt-3 grid grid-cols-3 gap-3 text-sm" aria-label="Solde de la commande">
        <div>
          <dt className="text-texte-doux">À payer</dt>
          <dd className="text-lg font-bold">{formaterMontant(total - remise, devise)}</dd>
        </div>
        <div>
          <dt className="text-texte-doux">Déjà payé</dt>
          <dd className="text-lg font-bold">{formaterMontant(dejaPaye, devise)}</dd>
        </div>
        <div>
          <dt className="text-texte-doux">Reste à payer</dt>
          <dd className="text-lg font-bold" data-testid="reste-a-payer">
            {formaterMontant(Math.max(reste, 0), devise)}
          </dd>
        </div>
      </dl>
      {remise > 0 ? (
        <p className="mt-2 text-sm text-texte-doux">
          Remise : {formaterMontant(remise, devise)}
          {motifRemise ? ` · ${motifRemise}` : ""}
        </p>
      ) : null}

      <ListeEncaissements
        restaurantId={restaurantId}
        slug={slug}
        encaissements={encaissements}
        moyens={moyens}
        devise={devise}
        fuseau={fuseau}
        peutCorriger={peutCorriger}
        nom="Encaissements"
      />

      {remboursements.length > 0 ? (
        <ul className="mt-3 text-sm" aria-label="Remboursements">
          {remboursements.map((ligne) => (
            <li key={ligne.id}>
              Remboursement {ligne.moyen} : {formaterMontant(ligne.montant, devise)} · {ligne.motif}
            </li>
          ))}
        </ul>
      ) : null}

      {!annulee && reste <= 0 && dejaPaye > 0 ? (
        <p className="mt-4 rounded-xl bg-succes-doux p-3 text-sm font-medium text-succes">
          Tout est réglé : il n&apos;y a plus rien à encaisser.
        </p>
      ) : null}
      {!annulee && reste > 0 && !peutEncaisser ? (
        <p className="mt-4 text-sm text-texte-doux">
          Votre rôle ne permet pas d&apos;encaisser : adressez-vous à la caisse.
        </p>
      ) : null}
      {!annulee && reste > 0 && peutEncaisser && options.length === 0 ? (
        <p className="mt-4 rounded-xl bg-alerte-doux p-3 text-sm">
          Aucun moyen de paiement n&apos;est actif.{" "}
          {permissions.includes("parametres.modifier") ? (
            <Link
              href={`/app/${slug}/parametres`}
              className="font-medium text-marque hover:underline"
            >
              Activer un moyen de paiement
            </Link>
          ) : (
            "Demandez au responsable d'en activer un."
          )}
        </p>
      ) : null}

      {!annulee && remises && (reste > 0 || remise > 0) ? (
        <div className="mt-4 flex flex-col gap-2 border-t border-bordure pt-4">
          <RemiseCommande
            restaurantId={restaurantId}
            commandeId={commandeId}
            reglages={remises}
            devise={devise}
            produits={produits}
            accordee={remise > 0}
          />
        </div>
      ) : null}

      {!annulee && peutEncaisser && reste > 0 && options.length > 0 ? (
        <div className="mt-4 border-t border-bordure pt-4">
          <FormulaireSimple
            action={encaisser.bind(null, restaurantId, commandeId)}
            nom="Nouvel encaissement"
            libelleBouton="Encaisser"
            varianteBouton="principal"
            champs={[
              { type: "cache", name: "cle", valeur: cle },
              { type: "liste", name: "moyen", libelle: "Moyen", options },
              {
                type: "texte",
                name: "montant",
                libelle: "Montant reçu",
                montant: devise,
                defaut: montantPourSaisie(reste, devise),
              },
              { type: "texte", name: "payeur", libelle: "Payeur (facultatif)" },
              { type: "texte", name: "reference", libelle: "Référence (facultatif)" },
            ]}
          />
          <p className="mt-2 text-xs text-texte-doux">
            En espèces, saisissez la somme reçue : le rendu monnaie est calculé.
          </p>
        </div>
      ) : null}

      {!annulee && peutCorriger ? (
        <div className="mt-4 grid gap-4 border-t border-bordure pt-4 lg:grid-cols-2">
          <FormulaireSimple
            action={appliquerRemise.bind(null, restaurantId, commandeId)}
            nom="Remise"
            libelleBouton="Appliquer la remise"
            champs={[
              {
                type: "texte",
                name: "valeur",
                libelle: "Remise (500 ou 10 %)",
                defaut: remise > 0 ? montantPourSaisie(remise, devise) : "",
              },
              { type: "texte", name: "motif", libelle: "Motif de la remise" },
            ]}
          />
          {dejaPaye > 0 ? (
            <FormulaireSimple
              action={rembourser.bind(null, restaurantId, commandeId)}
              nom="Remboursement"
              libelleBouton="Rembourser"
              champs={[
                { type: "liste", name: "moyen", libelle: "Moyen du remboursement", options },
                {
                  type: "texte",
                  name: "montant",
                  libelle: "Montant remboursé",
                  montant: devise,
                },
                { type: "texte", name: "motif", libelle: "Motif du remboursement" },
              ]}
            />
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-bordure pt-4">
        <form action={imprimerTicket.bind(null, restaurantId, commandeId)}>
          <Bouton type="submit" variante="secondaire">
            {tickets.some((ticket) => ticket.type === "ticket")
              ? "Réimprimer le ticket (duplicata)"
              : "Imprimer le ticket"}
          </Bouton>
        </form>
        {tickets.length > 0 ? (
          <span className="text-sm text-texte-doux">
            Ticket n° {tickets[0]!.numero} · {tickets.length - 1} duplicata(s)
          </span>
        ) : null}
      </div>
    </Carte>
  );
}
