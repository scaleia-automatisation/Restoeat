"use client";

import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Clock, X } from "lucide-react";
import { niveauAttente, type ParametresEcran } from "@restoeat/shared";
import { Bouton, Modale } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  grouperParCommande,
  libelleEcoule,
  libelleHeurePrevue,
  minutesEcoulees,
  optionsParEtape,
  pageEcran,
  type CommandeEcran,
  type FluxEcran,
  type TacheEcran,
} from "../flux";
import { EnTeteEcran } from "./en-tete-ecran";
import { IconesCommande } from "./icones-commande";
import { useFluxEcran } from "./use-flux-ecran";

const TONS_ATTENTE = {
  normal: "border-bordure bg-danger-doux",
  alerte: "border-alerte bg-alerte-doux",
  retard: "border-danger bg-danger-doux",
} as const;

interface Confirmation {
  tache: TacheEcran;
  quantite: number | null;
}

/**
 * Écran de préparation (R11.2 à R11.11) : temps réel, validation par produit ou par quantité,
 * confirmation facultative, code couleur selon l'attente, indicateur de connexion.
 */
export function EcranPreparation({ initial }: { initial: FluxEcran }) {
  const { flux, enLigne, maintenant, charger, supabase } = useFluxEcran(
    initial,
    (ancien, nouveau) => {
      const connues = new Set(ancien.taches.map((tache) => tache.commande_id));
      return nouveau.taches.some((tache) => !connues.has(tache.commande_id));
    },
  );
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [aSupprimer, setASupprimer] = useState<CommandeEcran | null>(null);
  const [suppression, setSuppression] = useState(false);
  const [pageDemandee, setPageDemandee] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const ecranId = initial.ecran.id;
  const parametres: ParametresEcran = flux.ecran.parametres;

  async function valider(tache: TacheEcran, quantite: number | null) {
    setConfirmation(null);
    setEnCours(tache.id);
    const { error } = await supabase.rpc("valider_tache", {
      tache: tache.id,
      quantite,
      ecran: ecranId,
    });
    setEnCours(null);
    setMessage(error ? (error.message ?? "Validation impossible.") : null);
    await charger();
  }

  function demanderValidation(tache: TacheEcran, quantite: number | null) {
    if (parametres.confirmation) setConfirmation({ tache, quantite });
    else void valider(tache, quantite);
  }

  /** La commande est annulée, pas effacée : elle reste dans l'historique et les comptes. */
  async function supprimer(commande: CommandeEcran) {
    setSuppression(true);
    const { error } = await supabase.rpc("annuler_commande", {
      commande: commande.id,
      motif: "Supprimée depuis l'écran cuisine",
    });
    setSuppression(false);
    setASupprimer(null);
    setMessage(error ? (error.message ?? "Suppression impossible.") : null);
    await charger();
  }

  // Une carte par commande, ou par produit selon le réglage de l'écran.
  const cartes =
    flux.ecran.affichage === "par_produit"
      ? flux.taches.map((tache) => ({ cle: tache.id, commande: grouperParCommande([tache])[0]! }))
      : grouperParCommande(flux.taches).map((commande) => ({ cle: commande.id, commande }));
  const { page, pages, visibles, avant, apres } = pageEcran(cartes, pageDemandee);
  const portrait = flux.ecran.orientation === "portrait";

  return (
    <div
      className={cn(
        "flex min-h-dvh flex-col bg-fond text-texte",
        parametres.grandesCartes && "text-lg",
      )}
    >
      <EnTeteEcran nom={flux.ecran.nom} enLigne={enLigne} rushJusquAu={flux.rush_jusqu_au} />

      {message ? (
        <p role="alert" className="bg-danger-doux px-4 py-2 text-sm text-danger">
          {message}
        </p>
      ) : null}

      <main className="flex-1 p-4">
        {flux.bloque ? (
          <p className="mx-auto mt-16 max-w-md text-center text-lg">{flux.bloque}</p>
        ) : flux.taches.length === 0 ? (
          <p className="mt-16 text-center text-lg text-texte-doux">Aucune commande en cours.</p>
        ) : (
          <div
            className={cn(
              pages > 1 &&
                "grid grid-cols-2 gap-3 lg:grid-cols-[4rem_minmax(0,1fr)_4rem] lg:items-stretch",
            )}
          >
            <ul
              aria-label="Commandes en préparation"
              className={cn(
                "grid grid-cols-1 content-start gap-3 sm:grid-cols-2",
                pages > 1 && "col-span-2 lg:col-span-1 lg:col-start-2 lg:row-start-1",
                // 2 rangées de 4 qui remplissent l'écran ; une longue commande agrandit sa rangée.
                !portrait && "lg:auto-rows-[minmax(calc((100dvh-8rem)/2),auto)] lg:grid-cols-4",
              )}
            >
              {visibles.map(({ cle, commande }) => (
                <CarteCommande
                  key={cle}
                  commande={commande}
                  parametres={parametres}
                  fuseau={flux.restaurant.fuseau}
                  maintenant={maintenant}
                  enCours={enCours}
                  onValider={demanderValidation}
                  onSupprimer={flux.peut_supprimer ? setASupprimer : undefined}
                />
              ))}
            </ul>
            {pages > 1 ? (
              <>
                <Fleche sens="precedent" nombre={avant} onClick={() => setPageDemandee(page - 1)} />
                <Fleche sens="suivant" nombre={apres} onClick={() => setPageDemandee(page + 1)} />
                <p
                  aria-live="polite"
                  className="col-span-2 text-center font-semibold lg:col-span-3"
                >
                  Page {page + 1} sur {pages}
                </p>
              </>
            ) : null}
          </div>
        )}
      </main>

      <Modale
        ouverte={confirmation !== null}
        titre="Confirmer que ce produit est prêt ?"
        onFermer={() => setConfirmation(null)}
        actions={
          <>
            <Bouton type="button" variante="secondaire" onClick={() => setConfirmation(null)}>
              Annuler
            </Bouton>
            <Bouton
              type="button"
              onClick={() =>
                confirmation && void valider(confirmation.tache, confirmation.quantite)
              }
            >
              Confirmer
            </Bouton>
          </>
        }
      >
        {confirmation ? (
          <p className="text-lg">
            Commande n° {confirmation.tache.numero} :{" "}
            <strong>
              {confirmation.quantite ??
                confirmation.tache.quantite - confirmation.tache.quantite_prete}{" "}
              × {confirmation.tache.produit}
            </strong>
          </p>
        ) : null}
      </Modale>

      <Modale
        ouverte={aSupprimer !== null}
        titre={`Supprimer la commande n° ${aSupprimer?.numero ?? ""} ?`}
        onFermer={() => setASupprimer(null)}
        actions={
          <>
            <Bouton type="button" variante="secondaire" onClick={() => setASupprimer(null)}>
              Non, garder
            </Bouton>
            <Bouton
              type="button"
              variante="danger"
              disabled={suppression}
              onClick={() => aSupprimer && void supprimer(aSupprimer)}
            >
              Oui, supprimer
            </Bouton>
          </>
        }
      >
        <p className="text-lg">
          Toute la commande sera annulée et disparaîtra des écrans. Vous ne pourrez pas revenir en
          arrière.
        </p>
        {aSupprimer?.statutPaiement === "payee" ||
        aSupprimer?.statutPaiement === "partiellement_payee" ? (
          <p className="mt-3 font-semibold text-danger">
            Le client a déjà payé : pensez à le rembourser à la caisse.
          </p>
        ) : null}
      </Modale>
    </div>
  );
}

/** Grande flèche de page, avec le nombre de commandes qui attendent de ce côté. */
function Fleche({
  sens,
  nombre,
  onClick,
}: {
  sens: "precedent" | "suivant";
  nombre: number;
  onClick: () => void;
}) {
  const Icone = sens === "precedent" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      disabled={nombre === 0}
      onClick={onClick}
      aria-label={
        (sens === "precedent" ? "Commandes précédentes" : "Commandes suivantes") +
        (nombre > 0 ? ` (${nombre})` : "")
      }
      className={cn(
        "sticky bottom-2 flex min-h-16 items-center justify-center rounded-2xl bg-marque text-sur-marque shadow-lg",
        "hover:bg-marque-survol focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
        "disabled:bg-surface-relief disabled:text-texte-doux disabled:shadow-none",
        "lg:static lg:row-start-1",
        sens === "precedent" ? "lg:col-start-1" : "lg:col-start-3",
      )}
    >
      <span className="flex items-center gap-1 lg:sticky lg:top-1/2 lg:bottom-1/2 lg:flex-col">
        <Icone className="size-10" aria-hidden />
        {nombre > 0 ? <span className="text-xl font-bold">{nombre}</span> : null}
      </span>
    </button>
  );
}

function CarteCommande({
  commande,
  parametres,
  fuseau,
  maintenant,
  enCours,
  onValider,
  onSupprimer,
}: {
  commande: CommandeEcran;
  parametres: ParametresEcran;
  fuseau: string;
  maintenant: number;
  enCours: string | null;
  onValider: (tache: TacheEcran, quantite: number | null) => void;
  onSupprimer?: (commande: CommandeEcran) => void;
}) {
  const minutes = minutesEcoulees(commande.recueLe, maintenant);
  const niveau = niveauAttente(minutes, parametres);
  const heurePrevue = libelleHeurePrevue(commande.mode, commande.heurePrevue, fuseau, maintenant);
  return (
    <li
      aria-label={`Commande ${commande.numero}`}
      className={cn("flex flex-col rounded-2xl border-2 shadow-sm", TONS_ATTENTE[niveau])}
    >
      <div className="flex flex-col gap-2 border-b border-bordure p-3">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 text-3xl font-bold whitespace-nowrap">
            n° {commande.numero}
          </p>
          {onSupprimer ? (
            <button
              type="button"
              onClick={() => onSupprimer(commande)}
              aria-label={`Supprimer la commande ${commande.numero}`}
              title="Supprimer la commande"
              className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-bordure bg-surface text-danger hover:bg-danger hover:text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
            >
              <X className="size-6" aria-hidden />
            </button>
          ) : null}
        </div>
        <IconesCommande
          mode={commande.mode}
          origine={commande.origine}
          statutPaiement={commande.statutPaiement}
        />
        {heurePrevue ? (
          <p className="flex items-center justify-center gap-1.5 rounded-lg bg-black px-2 py-1.5 text-center text-lg font-bold text-white">
            <Clock className="size-5 shrink-0" aria-hidden />
            {heurePrevue}
          </p>
        ) : null}
        {commande.emplacement || commande.prenomClient ? (
          <p className="text-lg font-semibold break-words">
            {[commande.emplacement, commande.prenomClient].filter(Boolean).join(" · ")}
          </p>
        ) : null}
        {parametres.chronometre ? (
          <p
            className={cn(
              "rounded-lg bg-surface-relief px-2 py-1 text-center text-sm font-semibold tabular-nums",
              niveau === "retard" && "bg-danger text-white",
              niveau === "alerte" && "bg-alerte text-white",
            )}
          >
            Enregistrée {libelleEcoule(commande.recueLe, maintenant)}
          </p>
        ) : null}
      </div>
      {commande.instructions ? (
        <p className="border-b border-bordure px-4 py-2 text-sm font-medium">
          ⚠ {commande.instructions}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-bordure">
        {commande.taches.map((tache) => (
          <LigneTache key={tache.id} tache={tache} enCours={enCours} onValider={onValider} />
        ))}
      </ul>
    </li>
  );
}

function LigneTache({
  tache,
  enCours,
  onValider,
}: {
  tache: TacheEcran;
  enCours: string | null;
  onValider: (tache: TacheEcran, quantite: number | null) => void;
}) {
  const reste = tache.quantite - tache.quantite_prete;
  const prete = tache.statut === "prete";
  const occupe = enCours === tache.id;
  return (
    <li
      className={cn("flex flex-wrap items-start justify-between gap-2 p-3", prete && "opacity-50")}
    >
      <div className="min-w-0 flex-[1_1_9rem]">
        <p className={cn("text-lg font-bold break-words", prete && "line-through")}>
          {tache.quantite} × {tache.produit}
          {tache.variante ? ` (${tache.variante})` : ""}
        </p>
        {tache.options.length > 0 ? (
          <ul aria-label={`Choix pour ${tache.produit}`}>
            {optionsParEtape(tache.options).map(({ etape, choix }) => (
              <li key={etape} className="break-words">
                <span className="text-sm text-texte-doux">{etape} : </span>
                <span className="font-medium">{choix}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {tache.instructions ? (
          <p className="text-sm font-medium text-alerte">{tache.instructions}</p>
        ) : null}
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-texte-doux">
          {tache.poste ? (
            <span
              className="rounded-full px-2 py-0.5 font-medium text-white"
              style={{ backgroundColor: tache.poste.couleur }}
            >
              {tache.poste.nom}
            </span>
          ) : null}
          {tache.quantite > 1 ? (
            <span>
              {tache.quantite_prete} / {tache.quantite} prêt(s)
            </span>
          ) : null}
        </p>
      </div>
      {prete ? (
        <span className="flex items-center gap-1 text-sm font-medium text-succes">
          <Check className="size-4" aria-hidden /> Prêt
        </span>
      ) : (
        <div className="ml-auto flex shrink-0 gap-2">
          {reste > 1 ? (
            <Bouton
              type="button"
              variante="secondaire"
              disabled={occupe}
              onClick={() => onValider(tache, 1)}
              aria-label={`Valider 1 ${tache.produit} (commande ${tache.numero})`}
            >
              +1
            </Bouton>
          ) : null}
          <Bouton
            type="button"
            disabled={occupe}
            onClick={() => onValider(tache, null)}
            aria-label={`${tache.produit} prêt (commande ${tache.numero})`}
          >
            <Check className="size-5" aria-hidden />
          </Bouton>
        </div>
      )}
    </li>
  );
}
