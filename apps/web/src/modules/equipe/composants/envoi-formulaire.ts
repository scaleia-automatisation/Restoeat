"use client";

import { useState, type SubmitEvent } from "react";
import type { EtatFormulaire } from "@/lib/formulaire";

type Action = (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;

/**
 * Envoie un formulaire sans le vider. L'attente s'arrête dès la réponse du serveur, sans
 * dépendre du rechargement de la page, et une coupure de réseau donne un message.
 */
export function useEnvoiFormulaire(action: Action, apresSucces?: () => void) {
  const [etat, setEtat] = useState<EtatFormulaire>(null);
  const [enCours, setEnCours] = useState(false);

  async function envoyer(evenement: SubmitEvent<HTMLFormElement>) {
    evenement.preventDefault();
    if (enCours) return;
    const donnees = new FormData(evenement.currentTarget);
    setEnCours(true);
    setEtat(null);
    try {
      const resultat = await action(null, donnees);
      setEtat(resultat);
      if (resultat?.ok) apresSucces?.();
    } catch {
      setEtat({
        ok: false,
        erreur: {
          code: "SERVICE_INDISPONIBLE",
          message: "Enregistrement impossible. Rechargez la page puis réessayez.",
        },
      });
    } finally {
      setEnCours(false);
    }
  }

  return { etat, enCours, envoyer };
}
