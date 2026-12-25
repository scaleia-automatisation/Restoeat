"use client";

import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Clock, Maximize2, X } from "lucide-react";
import { niveauAttente, type ParametresEcran } from "@restoeat/shared";
import { Bouton, Modale } from "@/components/ui";
import { cn } from "@/lib/cn";
import { LigneDeChoix } from "@/modules/commandes/composants/liste-choix";
import {
  choixAPreparer,
  lignesDeChoix,
  grouperParCommande,
  libelleEcoule,
  libelleHeurePrevue,
  minutesEcoulees,
  pageEcran,
  type CommandeEcran,
  type FluxEcran,
  type TacheEcran,
} from "../flux";
import { EnTeteEcran } from "./en-tete-ecran";
import { IconesCommande } from "./icones-commande";
import { useCommandesParPage } from "./use-commandes-par-page";
import { useFluxEcran } from "./use-flux-ecran";
import { SonnerieEcran } from "./sonnerie-ecran";
import { ZoneDefilante } from "./zone-defilante";

const TONS_ATTENTE = {
  normal: "border-bordure bg-danger-doux",
  alerte: "border-alerte bg-alerte-doux",
  retard: "border-danger bg-danger-doux",
} as const;

/** Vue agrandie : tout le contenu de la carte grossit d'un même facteur. */
const GRAND = "sm:[zoom:1.5]";

interface Confirmation {
  tache: TacheEcran;
  quantite: number | null;
}

/**
 * Écran de préparation (R11.2 à R11.11) : temps réel, validation par produit ou par quantité,
 * confirmation facultative, code couleur selon l'attente, indicateur de connexion.
 */
export function EcranPreparation({ initial }: { initial: FluxEcran }) {
  const { flux, alerte, enLigne, maintenant, charger, supabase } = useFluxEcran(
    initial,
    (ancien, nouveau) => {
      const connues = new Set(ancien.taches.map((tache) => tache.commande_id));
      const commandes = grouperParCommande(
        nouveau.taches.filter((tache) => !connues.has(tache.commande_id)),
      );
      return commandes.length > 0 ? { nature: "nouvelle", commandes } : null;
    },
  );
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [aSupprimer, setASupprimer] = useState<CommandeEcran | null>(null);
  const [suppression, setSuppression] = useState(false);
  const [pageDemandee, setPageDemandee] = useState(0);
  const [cleAgrandie, setCleAgrandie] = useState<string | null>(null);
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
  const portrait = flux.ecran.orientation === "portrait";
  const parPage = useCommandesParPage(portrait);
  const { page, pages, visibles, avant, apres } = pageEcran(cartes, pageDemandee, parPage);
  // Une commande terminée ou annulée pendant la lecture rend la place à toutes les autres.
  const agrandie = cartes.find((carte) => carte.cle === cleAgrandie) ?? null;

  return (
    <div
      className={cn(
        "flex min-h-dvh flex-col bg-fond text-texte sm:h-dvh",
        parametres.grandesCartes && "text-lg",
      )}
    >
      <EnTeteEcran
        nom={flux.ecran.nom}
        enLigne={enLigne}
        rushJusquAu={flux.rush_jusqu_au}
        sonnerie={<SonnerieEcran flux={flux} alerte={alerte} maintenant={maintenant} />}
      />

      {message ? (
        <p role="alert" className="bg-danger-doux px-4 py-2 text-sm text-danger">
          {message}
        </p>
      ) : null}

      {/* À partir de la tablette, les 2 rangées remplissent l'écran ; un écran très bas défile. */}
      <main className="flex flex-1 flex-col p-4 sm:min-h-0 sm:overflow-y-auto">
        {flux.bloque ? (
          <p className="mx-auto mt-16 max-w-md text-center text-lg">{flux.bloque}</p>
        ) : flux.taches.length === 0 ? (
          <p className="mt-16 text-center text-lg text-texte-doux">Aucune commande en cours.</p>
        ) : agrandie ? (
          <>
            <ul
              aria-label="Commande agrandie"
              className="grid flex-1 shrink-0"
              onKeyDown={(evenement) => {
                if (evenement.key === "Escape") setCleAgrandie(null);
              }}
            >
              <CarteCommande
                commande={agrandie.commande}
                parametres={parametres}
                fuseau={flux.restaurant.fuseau}
                maintenant={maintenant}
                enCours={enCours}
                onValider={demanderValidation}
                onFermer={() => setCleAgrandie(null)}
              />
            </ul>
            {cartes.length > 1 ? (
              <p aria-live="polite" className="mt-3 text-center font-semibold">
                {cartes.length === 2
                  ? "1 autre commande en attente"
                  : `${cartes.length - 1} autres commandes en attente`}
              </p>
            ) : null}
          </>
        ) : (
          <div
            className={cn(
              "grid flex-1 gap-3 sm:min-h-[37rem] sm:grid-rows-[minmax(0,1fr)_auto]",
              pages > 1 ? "grid-cols-2 sm:grid-cols-[4rem_minmax(0,1fr)_4rem]" : "grid-cols-1",
            )}
          >
            <ul
              aria-label="Commandes en préparation"
              className={cn(
                "grid auto-rows-[24rem] grid-cols-1 content-start gap-3 min-[30rem]:grid-cols-2",
                // Tous les blocs ont la même taille, même s'il n'y a qu'une commande.
                "sm:grid-rows-[repeat(2,minmax(17rem,1fr))] sm:content-stretch",
                pages > 1 && "col-span-2 sm:col-span-1 sm:col-start-2 sm:row-start-1",
                !portrait && "min-[56rem]:grid-cols-3 min-[80rem]:grid-cols-4",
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
                  onAgrandir={() => setCleAgrandie(cle)}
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
                  className="col-span-2 text-center font-semibold sm:col-span-3"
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
            {choixAPreparer(confirmation.tache.options) ? (
              <>
                {" "}
                pour <strong>{choixAPreparer(confirmation.tache.options)}</strong>
              </>
            ) : null}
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
        "sm:static sm:row-start-1",
        sens === "precedent" ? "sm:col-start-1" : "sm:col-start-3",
      )}
    >
      <span className="flex items-center gap-1 sm:flex-col">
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
  onAgrandir,
  onFermer,
}: {
  commande: CommandeEcran;
  parametres: ParametresEcran;
  fuseau: string;
  maintenant: number;
  enCours: string | null;
  onValider: (tache: TacheEcran, quantite: number | null) => void;
  onSupprimer?: (commande: CommandeEcran) => void;
  onAgrandir?: () => void;
  /** Présent quand la carte est agrandie : sa croix referme, elle ne supprime jamais. */
  onFermer?: () => void;
}) {
  const agrandie = onFermer !== undefined;
  const minutes = minutesEcoulees(commande.recueLe, maintenant);
  const niveau = niveauAttente(minutes, parametres);
  const heurePrevue = libelleHeurePrevue(commande.mode, commande.heurePrevue, fuseau, maintenant);
  const contenu = (
    <>
      <div
        className={cn("flex flex-col gap-2 border-b border-bordure px-3 pb-3", agrandie && GRAND)}
      >
        {heurePrevue ? (
          <p className="flex items-center justify-center gap-1.5 rounded-lg bg-black px-2 py-1.5 text-center text-lg font-bold text-white">
            <Clock className="size-5 shrink-0" aria-hidden />
            {heurePrevue}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {commande.emplacement || commande.prenomClient ? (
            <p className="min-w-0 text-lg font-semibold break-words">
              {[commande.emplacement, commande.prenomClient].filter(Boolean).join(" · ")}
            </p>
          ) : null}
          {parametres.chronometre ? (
            <p
              className={cn(
                "grow rounded-lg bg-surface-relief px-2 py-1 text-center text-sm font-semibold tabular-nums",
                niveau === "retard" && "bg-danger text-white",
                niveau === "alerte" && "bg-alerte text-white",
              )}
            >
              <span className="sr-only">Enregistrée il y a </span>
              {libelleEcoule(commande.recueLe, maintenant)}
            </p>
          ) : null}
        </div>
      </div>
      {commande.instructions ? (
        <p
          className={cn("border-b border-bordure px-4 py-2 text-sm font-medium", agrandie && GRAND)}
        >
          ⚠ {commande.instructions}
        </p>
      ) : null}
      <ul
        className={cn(
          "divide-y divide-bordure",
          agrandie && GRAND,
          // Une longue commande tient sur deux colonnes, dans l'ordre : la gauche puis la droite.
          agrandie && commande.taches.length > 4 && "lg:columns-2",
        )}
      >
        {commande.taches.map((tache) => (
          <LigneTache key={tache.id} tache={tache} enCours={enCours} onValider={onValider} />
        ))}
      </ul>
    </>
  );
  return (
    <li
      aria-label={`Commande ${commande.numero}`}
      className={cn(
        "@container flex min-w-0 flex-col rounded-2xl border-2 shadow-sm",
        !agrandie && "min-h-0 overflow-hidden",
        TONS_ATTENTE[niveau],
      )}
    >
      <div className={cn("p-3 pb-2", agrandie && GRAND)}>
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="text-2xl font-bold whitespace-nowrap @[20rem]:text-3xl">
            <span className="text-base">n°</span> {commande.numero}
          </p>
          {/* Sur un bloc trop étroit, les icônes passent sous le numéro au lieu de déborder. */}
          <div
            className={cn(
              "order-last min-w-0 basis-full",
              commande.origine === "marketplace"
                ? "@[22rem]:order-none @[22rem]:flex-1 @[22rem]:basis-0"
                : "@[16.5rem]:order-none @[16.5rem]:flex-1 @[16.5rem]:basis-0",
            )}
          >
            <IconesCommande
              mode={commande.mode}
              origine={commande.origine}
              statutPaiement={commande.statutPaiement}
            />
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {onAgrandir ? (
              <button
                type="button"
                onClick={onAgrandir}
                aria-label={`Agrandir la commande ${commande.numero}`}
                title="Agrandir la commande"
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-bordure bg-surface text-texte hover:bg-surface-relief focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
              >
                <Maximize2 className="size-6" aria-hidden />
              </button>
            ) : null}
            {onFermer ? (
              <button
                type="button"
                autoFocus
                onClick={onFermer}
                aria-label={`Refermer la commande ${commande.numero}`}
                className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-black px-3 font-semibold text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
              >
                <X className="size-6" aria-hidden />
                Fermer
              </button>
            ) : null}
            {onSupprimer ? (
              <button
                type="button"
                onClick={() => onSupprimer(commande)}
                aria-label={`Supprimer la commande ${commande.numero}`}
                title="Supprimer la commande"
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-bordure bg-surface text-danger hover:bg-danger hover:text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
              >
                <X className="size-6" aria-hidden />
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {agrandie ? (
        contenu
      ) : (
        <ZoneDefilante libelle={`Contenu de la commande ${commande.numero}`}>
          {contenu}
        </ZoneDefilante>
      )}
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
  const aPreparer = choixAPreparer(tache.options);
  // Le même produit peut attendre à plusieurs postes : le bouton dit lequel des choix il valide.
  const libelle = aPreparer ? `${aPreparer} de ${tache.produit}` : tache.produit;
  return (
    <li
      className={cn(
        "flex break-inside-avoid flex-wrap items-start justify-between gap-x-2 gap-y-1 p-3",
        prete && "opacity-50",
      )}
    >
      {/* Ce que ce poste doit faire se lit en premier, avant le nom du produit (R11.27). */}
      {aPreparer ? (
        <p
          className="w-full rounded-lg border-2 bg-surface px-3 py-2"
          style={{ borderColor: tache.poste?.couleur }}
        >
          <span className="block text-sm font-medium">À préparer ici</span>
          <span className="block text-2xl leading-tight font-bold break-words">
            <LigneDeChoix>{aPreparer}</LigneDeChoix>
          </span>
        </p>
      ) : null}
      <div className="min-w-0 flex-[1_1_9rem]">
        <p className={cn("text-2xl leading-tight font-bold break-words", prete && "line-through")}>
          {tache.quantite} × {tache.produit}
          {tache.variante ? ` (${tache.variante})` : ""}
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
              aria-label={`Valider 1 ${libelle} (commande ${tache.numero})`}
            >
              +1
            </Bouton>
          ) : null}
          <Bouton
            type="button"
            disabled={occupe}
            onClick={() => onValider(tache, null)}
            aria-label={`${libelle} prêt (commande ${tache.numero})`}
          >
            <Check className="size-5" aria-hidden />
          </Bouton>
        </div>
      )}
      {/* La composition prend toute la largeur, sous les boutons : « Oignons rouges » reste entier. */}
      <div className="w-full min-w-0">
        {tache.options.length > 0 ? (
          <ul aria-label={`Choix pour ${tache.produit}`}>
            {lignesDeChoix(tache.options).map((ligneDeChoix, rang) => (
              <li key={rang} className="font-bold break-words">
                <LigneDeChoix>{ligneDeChoix}</LigneDeChoix>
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
    </li>
  );
}
