"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { flushSync } from "react-dom";
import { Alerte, Badge, Bouton, Modale } from "@/components/ui";
import { resteAEncaisser, TONS_PAIEMENTS, TONS_STATUTS } from "@/modules/commandes/statuts";
import { libererTable } from "../actions";
import type { CommandeTable } from "../requetes";

/** « Libérer la table » (R13.6) : montre les commandes qui seront terminées, puis confirme. */
export function BoutonLibererTable({
  restaurantId,
  slug,
  table,
  commandes,
}: {
  restaurantId: string;
  slug: string;
  table: { id: string; nom: string };
  commandes: CommandeTable[];
}) {
  const [ouverte, setOuverte] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const declencheur = useRef<HTMLButtonElement>(null);

  const enAttente = commandes.some(({ statut }) => statut === "en_attente");
  const enCuisine = commandes.some(({ statut }) => ["nouvelle", "en_preparation"].includes(statut));
  const aEncaisser = commandes.some(resteAEncaisser);

  function fermer() {
    // La page reste inerte tant que la fenêtre est là : la retirer avant de rendre le focus.
    flushSync(() => setOuverte(false));
    declencheur.current?.focus();
  }

  function liberer() {
    demarrer(async () => {
      const message = await libererTable(
        restaurantId,
        table.id,
        commandes.map(({ id }) => id),
      ).catch(() => "La table n'a pas été libérée. Vérifiez la connexion puis réessayez.");
      setErreur(message);
      if (!message) setOuverte(false);
    });
  }

  return (
    <>
      <Bouton
        ref={declencheur}
        variante="secondaire"
        className="mt-2 h-auto min-h-11 w-full px-2 py-2"
        aria-label={`Libérer la table ${table.nom}`}
        onClick={() => {
          setErreur(null);
          setOuverte(true);
        }}
      >
        Libérer la table
      </Bouton>
      {ouverte ? (
        <Modale
          ouverte
          titre={`Libérer la table ${table.nom} ?`}
          onFermer={fermer}
          actions={
            <>
              <Bouton variante="secondaire" taille="grande" onClick={fermer} disabled={enCours}>
                Annuler
              </Bouton>
              <Bouton taille="grande" enCours={enCours} disabled={enAttente} onClick={liberer}>
                Libérer la table
              </Bouton>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <ul className="divide-y divide-bordure" aria-label="Commandes de la table">
              {commandes.map((commande) => (
                <li key={commande.id} className="flex flex-wrap items-center gap-2 py-2">
                  <Link
                    href={`/app/${slug}/commandes/${commande.id}`}
                    className="mr-auto font-semibold underline"
                  >
                    Commande {commande.numero}
                  </Link>
                  <Badge ton={TONS_STATUTS[commande.statut]}>{commande.libelleStatut}</Badge>
                  <Badge ton={TONS_PAIEMENTS[commande.statutPaiement]}>
                    {commande.libellePaiement}
                  </Badge>
                </li>
              ))}
            </ul>
            {enAttente ? (
              <Alerte ton="alerte">
                Une commande est en attente : ouvrez-la pour l&apos;accepter ou l&apos;annuler avant
                de libérer la table.
              </Alerte>
            ) : (
              <>
                <p>
                  {commandes.length > 1
                    ? "Ces commandes passeront à « Servie »."
                    : "Cette commande passera à « Servie »."}
                </p>
                {enCuisine ? (
                  <Alerte ton="alerte">
                    La préparation n&apos;est pas finie : la cuisine ne verra plus cette table.
                  </Alerte>
                ) : null}
                {aEncaisser ? (
                  <Alerte ton="alerte">Pas encore payé : à encaisser ensuite à la caisse.</Alerte>
                ) : null}
              </>
            )}
            {erreur ? <Alerte ton="danger">{erreur}</Alerte> : null}
          </div>
        </Modale>
      ) : null}
    </>
  );
}
