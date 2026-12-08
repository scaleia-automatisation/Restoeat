"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Bouton } from "@/components/ui";
import { ecrireConsentement, lireConsentement, type ChoixConsentement } from "../consentement";

function useConsentement() {
  return useSyncExternalStore(
    () => () => {},
    () => lireConsentement(document.cookie) ?? "aucun",
    () => "inconnu" as const,
  );
}

/** Choix sur les rapports d'erreurs du navigateur (page Cookies). */
export function ChoixCookies() {
  const initial = useConsentement();
  const [choix, setChoix] = useState<ChoixConsentement | null>(null);
  const actuel = choix ?? (initial === "erreurs" || initial === "refus" ? initial : null);
  const enregistrer = (valeur: ChoixConsentement) => {
    document.cookie = ecrireConsentement(valeur);
    setChoix(valeur);
  };
  return (
    <div
      className="flex flex-col gap-3 rounded-xl border border-bordure p-4"
      role="group"
      aria-label="Rapports d'erreurs"
    >
      <p className="text-sm">
        Votre choix :{" "}
        <strong>
          {actuel === "erreurs" ? "accepté" : actuel === "refus" ? "refusé" : "pas encore fait"}
        </strong>
        {actuel ? " (pris en compte au prochain chargement de page)" : null}
      </p>
      <div className="flex flex-wrap gap-3">
        <Bouton type="button" taille="petite" onClick={() => enregistrer("erreurs")}>
          Accepter les rapports d&apos;erreurs
        </Bouton>
        <Bouton
          type="button"
          taille="petite"
          variante="secondaire"
          onClick={() => enregistrer("refus")}
        >
          Refuser
        </Bouton>
      </div>
    </div>
  );
}

/**
 * Bandeau affiché tant qu'aucun choix n'est fait, seulement si les rapports d'erreurs du
 * navigateur sont configurés (sinon rien n'est facultatif et il n'y a rien à demander).
 */
export function BandeauConsentement() {
  const initial = useConsentement();
  const [ferme, setFerme] = useState(false);
  if (initial !== "aucun" || ferme) return null;
  const enregistrer = (valeur: ChoixConsentement) => {
    document.cookie = ecrireConsentement(valeur);
    setFerme(true);
  };
  return (
    <div
      role="region"
      aria-label="Consentement"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-2xl flex-col gap-3 rounded-2xl border border-bordure bg-surface p-4 text-sm shadow-lg sm:flex-row sm:items-center"
    >
      <p className="flex-1">
        Restoeat n&apos;utilise que des cookies nécessaires. Acceptez-vous que votre navigateur nous
        envoie des rapports d&apos;erreurs anonymes ?{" "}
        <Link href="/cookies" className="text-marque hover:underline">
          En savoir plus
        </Link>
      </p>
      <div className="flex gap-2">
        <Bouton type="button" taille="petite" onClick={() => enregistrer("erreurs")}>
          Accepter
        </Bouton>
        <Bouton
          type="button"
          taille="petite"
          variante="secondaire"
          onClick={() => enregistrer("refus")}
        >
          Refuser
        </Bouton>
      </div>
    </div>
  );
}
