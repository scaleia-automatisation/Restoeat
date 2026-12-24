"use client";

import { useEffect, useRef, useState } from "react";
import { UserRound, X } from "lucide-react";
import { pointsGagnes, type Devise } from "@restoeat/shared";
import { Champ } from "@/components/ui";
import type { ClientTrouve } from "../actions";
import { ReductionPoints } from "./reduction-points";

export type ChercherClients = (recherche: string) => Promise<ClientTrouve[]>;

const chiffres = (texte: string) => texte.replace(/\D/g, "");
const carteRangee = (texte: string) => texte.trim().replace(/\s+/g, " ").toUpperCase();
const nomComplet = (client: ClientTrouve) =>
  [client.prenom, client.nom].filter(Boolean).join(" ") || client.telephone || client.carte;

/**
 * Client d'une commande à la caisse : cherché par nom, téléphone ou carte, ou reconnu tout seul
 * quand son téléphone ou sa carte est saisi en entier.
 */
export function useClientCaisse(
  chercher: ChercherClients,
  telephone: string,
  carte: string,
  onChoisir: (client: ClientTrouve) => void,
) {
  const [recherche, setRecherche] = useState("");
  const [resultats, setResultats] = useState<ClientTrouve[] | null>(null);
  const [erreur, setErreur] = useState(false);
  const [choisi, setChoisi] = useState<ClientTrouve | null>(null);
  const [utiliser, setUtiliser] = useState(false);
  const refChoisir = useRef(onChoisir);
  useEffect(() => {
    refChoisir.current = onChoisir;
  });

  // Le client choisi ne vaut que tant que sa carte ou son téléphone est celui de la commande.
  const correspond =
    choisi !== null &&
    (choisi.carte && carte.trim()
      ? carteRangee(carte) === choisi.carte
      : choisi.telephone !== "" && chiffres(telephone) === chiffres(choisi.telephone));
  const client = correspond ? choisi : null;

  useEffect(() => {
    const texte = recherche.trim();
    if (texte.length < 2) return;
    let actif = true;
    const attente = setTimeout(() => {
      chercher(texte).then(
        (trouves) => {
          if (!actif) return;
          setErreur(false);
          setResultats(trouves);
        },
        () => actif && setErreur(true),
      );
    }, 250);
    return () => {
      actif = false;
      clearTimeout(attente);
    };
  }, [recherche, chercher]);

  // Téléphone ou carte saisis directement dans la commande.
  useEffect(() => {
    if (correspond) return;
    const code = carteRangee(carte);
    const numero = chiffres(telephone);
    const texte = code.length >= 3 ? code : numero.length >= 8 ? telephone : "";
    if (!texte) return;
    let actif = true;
    const attente = setTimeout(() => {
      chercher(texte).then(
        (trouves) => {
          const exact = trouves.find((trouve) =>
            texte === code ? trouve.carte === code : chiffres(trouve.telephone) === numero,
          );
          if (!actif || !exact) return;
          setChoisi(exact);
          setUtiliser(false);
          refChoisir.current(exact);
        },
        () => undefined,
      );
    }, 400);
    return () => {
      actif = false;
      clearTimeout(attente);
    };
  }, [telephone, carte, correspond, chercher]);

  return {
    client,
    recherche,
    resultats: recherche.trim().length < 2 ? null : resultats,
    erreur,
    utiliser: utiliser && client !== null,
    setUtiliser,
    chercherTexte(texte: string) {
      setRecherche(texte);
      setResultats(null);
      setErreur(false);
    },
    choisir(trouve: ClientTrouve) {
      setChoisi(trouve);
      setUtiliser(false);
      setRecherche("");
      setResultats(null);
      onChoisir(trouve);
    },
    vider() {
      setChoisi(null);
      setUtiliser(false);
      setRecherche("");
      setResultats(null);
    },
  };
}

/** Recherche du client, puis son nom et ses points dès qu'il est choisi. */
export function ClientCaisse({
  etat,
  fidelite,
  devise,
  avantPoints,
  aPayer,
  onRetirer,
}: {
  etat: ReturnType<typeof useClientCaisse>;
  /** Points de fidélité activés dans ce restaurant. */
  fidelite: boolean;
  devise: Devise;
  /** Produits, code promo déduit, avant la réduction des points. */
  avantPoints: number;
  aPayer: number;
  onRetirer: () => void;
}) {
  if (etat.client) {
    const gagnes = pointsGagnes(aPayer, devise);
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-bordure bg-surface-relief p-3">
        <div className="flex items-center gap-2" role="status">
          <UserRound className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 truncate font-bold">{nomComplet(etat.client)}</span>
          {fidelite ? (
            <span
              data-testid="points-client"
              className="rounded-lg bg-marque px-2.5 py-1 font-bold text-sur-marque"
            >
              {etat.client.points} points
            </span>
          ) : null}
          <button
            type="button"
            aria-label="Retirer le client"
            className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg"
            onClick={onRetirer}
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {fidelite ? (
          <>
            <ReductionPoints
              points={etat.client.points}
              devise={devise}
              montant={avantPoints}
              utilises={etat.utiliser}
              onChanger={etat.setUtiliser}
            />
            {gagnes > 0 ? (
              <p className="text-sm text-texte-doux">
                Cette commande lui donnera {gagnes} points une fois payée.
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Champ
        libelle="Chercher un client"
        type="search"
        value={etat.recherche}
        maxLength={60}
        autoComplete="off"
        placeholder="Nom, téléphone ou carte"
        onChange={(evenement) => etat.chercherTexte(evenement.target.value)}
        erreur={etat.erreur ? "Recherche impossible. Réessayez." : undefined}
      />
      {etat.resultats ? (
        etat.resultats.length === 0 ? (
          <p className="text-sm text-texte-doux">Aucun client trouvé.</p>
        ) : (
          <ul className="flex flex-col gap-1" aria-label="Clients trouvés">
            {etat.resultats.map((trouve) => (
              <li key={trouve.id}>
                <button
                  type="button"
                  onClick={() => etat.choisir(trouve)}
                  className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-bordure px-3 py-2 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{nomComplet(trouve)}</span>
                    <span className="block text-sm text-texte-doux">
                      {trouve.telephone || trouve.carte}
                    </span>
                  </span>
                  {fidelite ? (
                    <span className="shrink-0 text-sm font-semibold">{trouve.points} points</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}
