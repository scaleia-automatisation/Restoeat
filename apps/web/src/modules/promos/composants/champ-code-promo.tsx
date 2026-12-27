"use client";

import { useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { reductionPromo } from "@restoeat/shared";
import { Champ } from "@/components/ui";
import { useTextes, useTraduireMessage } from "@/lib/langues/contexte";
import type { ResultatCodePromo } from "../actions";

export type VerifierCodePromo = (code: string) => Promise<ResultatCodePromo>;

/** Code promo d'un panier : vérifié tout seul au quatrième chiffre. */
export function useCodePromo(verifier: VerifierCodePromo) {
  const [saisie, setSaisie] = useState("");
  const [pourcentage, setPourcentage] = useState<number | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  // Seule la réponse à la dernière saisie compte.
  const essai = useRef(0);

  async function saisir(valeur: string) {
    const code = valeur.replace(/\D/g, "").slice(0, 4);
    const numero = ++essai.current;
    setSaisie(code);
    setPourcentage(null);
    setErreur(null);
    setEnCours(code.length === 4);
    if (code.length < 4) return;
    let resultat: ResultatCodePromo;
    try {
      resultat = await verifier(code);
    } catch {
      resultat = { ok: false, message: "Vérification impossible. Réessayez." };
    }
    if (numero !== essai.current) return;
    setEnCours(false);
    if (resultat.ok) setPourcentage(resultat.pourcentage);
    else setErreur(resultat.message);
  }

  return {
    saisie,
    pourcentage,
    erreur,
    enCours,
    saisir,
    vider: () => void saisir(""),
    /** Code accepté, à envoyer avec la commande. */
    code: pourcentage === null ? "" : saisie,
    reduction: (sousTotal: number) =>
      pourcentage === null ? 0 : reductionPromo(sousTotal, pourcentage),
    /** Vrai si la commande peut partir ; sinon le champ dit quoi corriger. */
    pret() {
      if (saisie === "" || pourcentage !== null) return true;
      if (!enCours) setErreur(erreur ?? "Le code promo a 4 chiffres. Corrigez-le ou effacez-le.");
      return false;
    },
  };
}

export function ChampCodePromo({
  promo,
  onChange,
}: {
  promo: ReturnType<typeof useCodePromo>;
  onChange?: () => void;
}) {
  const t = useTextes();
  const traduire = useTraduireMessage();
  const changer = (valeur: string) => {
    onChange?.();
    void promo.saisir(valeur);
  };
  if (promo.pourcentage !== null) {
    return (
      <div
        role="status"
        className="flex min-h-11 items-center gap-2 rounded-xl bg-succes-doux px-3.5 text-sm font-semibold text-succes"
      >
        <Check className="size-5 shrink-0" aria-hidden />
        <span className="flex-1">{t.codeApplique(promo.saisie)}</span>
        <button
          type="button"
          aria-label={t.retirerCode}
          className="-mr-2 flex size-11 items-center justify-center rounded-lg"
          onClick={() => changer("")}
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
    );
  }
  return (
    <Champ
      libelle={t.codePromo}
      inputMode="numeric"
      autoComplete="off"
      placeholder={t.quatreChiffres}
      value={promo.saisie}
      onChange={(evenement) => changer(evenement.target.value)}
      aide={promo.enCours ? t.verification : undefined}
      erreur={promo.erreur === null ? undefined : traduire(promo.erreur)}
    />
  );
}
