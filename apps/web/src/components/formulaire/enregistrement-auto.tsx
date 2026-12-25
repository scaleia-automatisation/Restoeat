"use client";

import {
  startTransition,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type SubmitEvent,
} from "react";
import { Check, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/cn";
import type { EtatFormulaire } from "@/lib/formulaire";

type ActionFormulaire = (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
type Statut = "repos" | "enCours" | "enregistre" | "refuse" | "coupure";

/** Attente après la dernière frappe dans un champ texte. */
const DELAI_FRAPPE = 1000;

/** Un clic suffit : ces champs s'enregistrent tout de suite. */
function choixImmediat(champ: EventTarget): boolean {
  return (
    champ instanceof HTMLSelectElement ||
    (champ instanceof HTMLInputElement && (champ.type === "checkbox" || champ.type === "radio"))
  );
}

/** Le formulaire a été touché avant que la page soit prête : sa saisie diffère de la page reçue. */
function dejaModifie(formulaire: HTMLFormElement): boolean {
  return [...formulaire.elements].some((champ) => {
    if (champ instanceof HTMLSelectElement) {
      const options = [...champ.options];
      return (
        options.some((o) => o.defaultSelected) &&
        options.some((o) => o.selected !== o.defaultSelected)
      );
    }
    if (!(champ instanceof HTMLInputElement) || !champ.name || champ.type === "hidden")
      return false;
    return champ.type === "checkbox" || champ.type === "radio"
      ? champ.checked !== champ.defaultChecked
      : champ.value !== champ.defaultValue;
  });
}

/**
 * Enregistre un formulaire dès qu'il change, sans bouton. Un seul envoi à la fois : ce qui change
 * pendant un envoi part juste après, donc le dernier choix gagne toujours.
 *
 * Les champs doivent garder leurs valeurs de départ (`useState(() => …)`) : la page se
 * rafraîchit après chaque envoi et ne doit pas écraser une saisie en cours.
 */
export function useEnregistrementAuto(
  action: ActionFormulaire,
  /** `null` : un champ texte attend qu'on le quitte (heures, incomplètes pendant la frappe). */
  { delai = DELAI_FRAPPE }: { delai?: number | null } = {},
) {
  const refFormulaire = useRef<HTMLFormElement>(null);
  const [statut, setStatut] = useState<Statut>("repos");
  const [etat, setEtat] = useState<EtatFormulaire>(null);
  const refAction = useRef(action);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enAttente = useRef(false);
  const aEnvoyer = useRef<FormData | null>(null);
  const envoiEnCours = useRef(false);

  useEffect(() => {
    refAction.current = action;
  });

  async function vider() {
    if (envoiEnCours.current) return;
    envoiEnCours.current = true;
    while (aEnvoyer.current) {
      const donnees = aEnvoyer.current;
      aEnvoyer.current = null;
      let resultat: EtatFormulaire = null;
      let coupure = false;
      try {
        resultat = await refAction.current(null, donnees);
      } catch {
        coupure = true;
      }
      if (aEnvoyer.current) continue;
      setEtat(resultat);
      setStatut(coupure ? "coupure" : resultat?.ok ? "enregistre" : "refuse");
    }
    envoiEnCours.current = false;
  }

  function enregistrer(formulaire: HTMLFormElement | null = refFormulaire.current) {
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = null;
    enAttente.current = false;
    if (!formulaire) return;
    aEnvoyer.current = new FormData(formulaire);
    setStatut("enCours");
    startTransition(() => void vider());
  }

  function planifier() {
    enAttente.current = true;
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = delai === null ? null : setTimeout(() => enregistrer(), delai);
  }

  const refEnregistrer = useRef(enregistrer);
  useEffect(() => {
    refEnregistrer.current = enregistrer;
  });
  useEffect(() => {
    const formulaire = refFormulaire.current;
    if (formulaire && dejaModifie(formulaire)) refEnregistrer.current(formulaire);
    // Page quittée avant la fin de l'attente : la saisie part quand même.
    return () => {
      if (enAttente.current) refEnregistrer.current(formulaire);
    };
  }, []);

  return {
    etat,
    statut,
    enregistrer: () => enregistrer(),
    /** Pour un champ qui change sans événement du navigateur (cercle des couleurs). */
    planifier,
    proprietes: {
      ref: refFormulaire,
      noValidate: true,
      // Sans quoi le navigateur peut remettre d'anciennes valeurs en rechargeant la page.
      autoComplete: "off",
      onChange: (evenement: ChangeEvent<HTMLFormElement>) => {
        if (choixImmediat(evenement.target)) enregistrer();
        else planifier();
      },
      onBlur: () => {
        if (enAttente.current) enregistrer();
      },
      onSubmit: (evenement: SubmitEvent<HTMLFormElement>) => {
        evenement.preventDefault();
        enregistrer();
      },
    },
  };
}

/** Retour discret d'un enregistrement automatique, à la place du bouton « Enregistrer ». */
export function StatutEnregistrement({
  statut,
  etat,
  enregistrer,
  discret = false,
  className,
}: Pick<ReturnType<typeof useEnregistrementAuto>, "statut" | "etat" | "enregistrer"> & {
  /** Dans une liste : rien tant que rien n'a changé. */
  discret?: boolean;
  className?: string;
}) {
  const refus = statut === "refuse" || statut === "coupure";
  return (
    <div
      className={cn(
        "flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-sm",
        // Place réservée : si le retour déplaçait les champs voisins, un clic en cours tomberait à côté.
        discret ? "min-w-36" : "min-w-72",
        className,
      )}
    >
      <p
        role="status"
        className={cn(
          "flex items-center gap-1.5",
          refus ? "text-danger" : statut === "enregistre" ? "text-succes" : "text-texte-doux",
        )}
      >
        {statut === "enCours" ? (
          <>
            <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden />
            Enregistrement…
          </>
        ) : statut === "enregistre" ? (
          <>
            <Check className="size-4 shrink-0" aria-hidden />
            Enregistré.
          </>
        ) : statut === "coupure" ? (
          "Non enregistré. Vérifiez internet."
        ) : statut === "refuse" ? (
          `Non enregistré. ${etat?.erreur?.message ?? "Réessayez."}`
        ) : discret ? null : (
          "Vos changements s'enregistrent tout seuls."
        )}
      </p>
      {statut === "coupure" ? (
        <button
          type="button"
          onClick={enregistrer}
          className="rounded font-medium text-marque underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
        >
          Réessayer
        </button>
      ) : null}
    </div>
  );
}
