"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Maximize, Wifi, WifiOff } from "lucide-react";
import { niveauAttente, type ParametresEcran } from "@restoeat/shared";
import { Bouton, Modale } from "@/components/ui";
import { cn } from "@/lib/cn";
import { creerClientNavigateur } from "@/lib/supabase/navigateur";
import {
  grouperParCommande,
  LIBELLES_MODE_ECRAN,
  lireFlux,
  minutesEcoulees,
  type CommandeEcran,
  type FluxEcran,
  type TacheEcran,
} from "../flux";

/** Sans signal temps réel, l'écran se recharge quand même régulièrement. */
const RECHARGEMENT_MS = 15_000;

const TONS_ATTENTE = {
  normal: "border-bordure",
  alerte: "border-alerte bg-alerte-doux",
  retard: "border-danger bg-danger-doux",
} as const;

interface Confirmation {
  tache: TacheEcran;
  quantite: number | null;
}

/** Bip court à l'arrivée d'une commande (sans fichier son). */
function bip() {
  try {
    const contexte = new AudioContext();
    const oscillateur = contexte.createOscillator();
    const volume = contexte.createGain();
    oscillateur.frequency.value = 880;
    volume.gain.value = 0.15;
    oscillateur.connect(volume).connect(contexte.destination);
    oscillateur.start();
    oscillateur.stop(contexte.currentTime + 0.2);
    oscillateur.onended = () => void contexte.close();
  } catch {
    // Son bloqué par le navigateur tant que personne n'a touché l'écran.
  }
}

/**
 * Écran de préparation (R11.2 à R11.11) : temps réel, validation par produit ou par quantité,
 * confirmation facultative, code couleur selon l'attente, indicateur de connexion.
 */
export function EcranPreparation({ initial }: { initial: FluxEcran }) {
  const [flux, setFlux] = useState(initial);
  const [enLigne, setEnLigne] = useState(true);
  const [maintenant, setMaintenant] = useState(() => Date.now());
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const supabase = useMemo(() => creerClientNavigateur(), []);
  const ecranId = initial.ecran.id;
  const restaurantId = initial.ecran.restaurant_id;
  const commandesConnues = useRef(new Set(initial.taches.map((tache) => tache.commande_id)));
  const parametres: ParametresEcran = flux.ecran.parametres;

  const charger = useCallback(async () => {
    const { data, error } = await supabase.rpc("flux_ecran", { ecran: ecranId });
    if (error || !data) {
      setEnLigne(false);
      return;
    }
    const nouveau = lireFlux(data);
    const nouvelles = nouveau.taches.some(
      (tache) => !commandesConnues.current.has(tache.commande_id),
    );
    commandesConnues.current = new Set(nouveau.taches.map((tache) => tache.commande_id));
    if (nouvelles && nouveau.ecran.parametres.son) bip();
    setFlux(nouveau);
    setEnLigne(true);
  }, [supabase, ecranId]);

  useEffect(() => {
    let annule = false;
    const canal = supabase.channel(`ecran-${ecranId}`);
    void (async () => {
      // Le temps réel applique les règles d'accès avec le jeton de la session.
      await supabase.realtime.setAuth();
      if (annule) return;
      canal
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "taches_preparation",
            filter: `restaurant_id=eq.${restaurantId}`,
          },
          () => void charger(),
        )
        .subscribe((statut) => {
          if (statut === "SUBSCRIBED") void charger();
          if (statut === "CHANNEL_ERROR" || statut === "TIMED_OUT") setEnLigne(false);
        });
    })();
    const minuterie = setInterval(() => void charger(), RECHARGEMENT_MS);
    const horloge = setInterval(() => setMaintenant(Date.now()), 20_000);
    const horsLigne = () => setEnLigne(false);
    const retour = () => void charger();
    window.addEventListener("offline", horsLigne);
    window.addEventListener("online", retour);
    return () => {
      annule = true;
      clearInterval(minuterie);
      clearInterval(horloge);
      window.removeEventListener("offline", horsLigne);
      window.removeEventListener("online", retour);
      void supabase.removeChannel(canal);
    };
  }, [supabase, ecranId, restaurantId, charger]);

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

  const commandes = grouperParCommande(flux.taches);
  const parProduit = flux.ecran.affichage === "par_produit";

  return (
    <div
      className={cn(
        "flex min-h-dvh flex-col bg-fond text-texte",
        parametres.grandesCartes && "text-lg",
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-bordure bg-surface px-4 py-3">
        <h1 className="text-xl font-bold">{flux.ecran.nom}</h1>
        <div className="flex items-center gap-3">
          <span
            role="status"
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium",
              enLigne ? "bg-succes-doux text-succes" : "bg-danger-doux text-danger",
            )}
          >
            {enLigne ? (
              <Wifi className="size-4" aria-hidden />
            ) : (
              <WifiOff className="size-4" aria-hidden />
            )}
            {enLigne ? "En ligne" : "Hors ligne"}
          </span>
          <Bouton
            type="button"
            variante="secondaire"
            onClick={() => void document.documentElement.requestFullscreen?.()}
            aria-label="Plein écran"
          >
            <Maximize className="size-4" aria-hidden />
          </Bouton>
        </div>
      </header>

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
          <ul
            aria-label="Commandes en préparation"
            className={cn(
              "grid gap-4",
              flux.ecran.orientation === "portrait"
                ? "grid-cols-1 sm:grid-cols-2"
                : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
            )}
          >
            {parProduit
              ? flux.taches.map((tache) => (
                  <CarteCommande
                    key={tache.id}
                    commande={{ ...grouperParCommande([tache])[0]!, id: tache.id }}
                    parametres={parametres}
                    maintenant={maintenant}
                    enCours={enCours}
                    onValider={demanderValidation}
                  />
                ))
              : commandes.map((commande) => (
                  <CarteCommande
                    key={commande.id}
                    commande={commande}
                    parametres={parametres}
                    maintenant={maintenant}
                    enCours={enCours}
                    onValider={demanderValidation}
                  />
                ))}
          </ul>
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
    </div>
  );
}

function CarteCommande({
  commande,
  parametres,
  maintenant,
  enCours,
  onValider,
}: {
  commande: CommandeEcran;
  parametres: ParametresEcran;
  maintenant: number;
  enCours: string | null;
  onValider: (tache: TacheEcran, quantite: number | null) => void;
}) {
  const minutes = minutesEcoulees(commande.recueLe, maintenant);
  const niveau = niveauAttente(minutes, parametres);
  return (
    <li
      aria-label={`Commande ${commande.numero}`}
      className={cn(
        "flex flex-col rounded-2xl border-2 bg-surface shadow-sm",
        TONS_ATTENTE[niveau],
      )}
    >
      <div className="flex items-start justify-between gap-2 border-b border-bordure px-4 py-3">
        <div>
          <p className="text-2xl font-bold">n° {commande.numero}</p>
          <p className="text-sm text-texte-doux">
            {LIBELLES_MODE_ECRAN[commande.mode]}
            {commande.emplacement ? ` · ${commande.emplacement}` : ""}
            {commande.prenomClient ? ` · ${commande.prenomClient}` : ""}
          </p>
        </div>
        {parametres.chronometre ? (
          <span
            className={cn(
              "rounded-lg px-2 py-1 text-sm font-semibold tabular-nums",
              niveau === "retard" && "bg-danger text-white",
              niveau === "alerte" && "bg-alerte text-white",
            )}
          >
            {minutes} min
          </span>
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
    <li className={cn("flex items-start justify-between gap-3 px-4 py-3", prete && "opacity-50")}>
      <div className="min-w-0">
        <p className={cn("font-semibold", prete && "line-through")}>
          {tache.quantite} × {tache.produit}
          {tache.variante ? ` (${tache.variante})` : ""}
        </p>
        {tache.options.length > 0 ? (
          <p className="text-sm text-texte-doux">
            {tache.options
              .map((option) => (option.quantite > 1 ? `${option.quantite} × ` : "") + option.nom)
              .join(", ")}
          </p>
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
        <div className="flex shrink-0 gap-2">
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
