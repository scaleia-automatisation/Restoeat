"use client";

import { useActionState, useState } from "react";
import { Shuffle } from "lucide-react";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { optionsNombre, suite } from "@/lib/options-nombre";

/** Quatre chiffres au hasard, différents des codes existants. */
function genererCode(existants: string[]): string {
  let code: string;
  do {
    const tirage = crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
    code = String(tirage % 10_000).padStart(4, "0");
  } while (existants.includes(code) && existants.length < 10_000);
  return code;
}

/** Création d'un code promo : code généré ou choisi, pourcentage, jours de validité (R9.19). */
export function FormulaireCodePromo({
  action: actionServeur,
  existants,
  debutParDefaut,
  finParDefaut,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  existants: string[];
  debutParDefaut: string;
  finParDefaut: string;
}) {
  const [code, setCode] = useState("");
  const [etat, action, enCours] = useActionState(
    async (precedent: EtatFormulaire, formData: FormData) => {
      const resultat = await actionServeur(precedent, formData);
      if (resultat?.ok) setCode("");
      return resultat;
    },
    null,
  );
  const saisies = etat && !etat.ok ? etat.valeurs : undefined;
  return (
    <form
      action={action}
      noValidate
      aria-label="Nouveau code promo"
      className="flex flex-col gap-3"
      key={etat ? JSON.stringify(etat) : "initial"}
    >
      <RetourFormulaire etat={etat} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.7fr_1fr_1fr_1fr]">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <Champ
              libelle="Code à 4 chiffres"
              name="code"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              placeholder="Ex. 4821"
              className="w-full font-semibold tracking-[0.2em]"
              value={code}
              onChange={(evenement) => setCode(evenement.target.value.replace(/\D/g, ""))}
              erreur={erreurChamp(etat, "code")}
            />
          </div>
          <Bouton
            type="button"
            variante="secondaire"
            className="mt-6.5 h-11 shrink-0 px-3"
            onClick={() => setCode(genererCode(existants))}
          >
            <Shuffle className="size-4" aria-hidden />
            Générer
          </Bouton>
        </div>
        <Selection
          libelle="Réduction"
          name="pourcentage"
          options={[
            { valeur: "", libelle: "Choisir…" },
            ...optionsNombre(suite(5, 100, 5), (taux) => `${taux} %`),
          ]}
          defaultValue={saisies?.pourcentage ?? ""}
          erreur={erreurChamp(etat, "pourcentage")}
        />
        <Champ
          libelle="Valable du"
          name="debut"
          type="date"
          defaultValue={saisies?.debut ?? debutParDefaut}
          erreur={erreurChamp(etat, "debut")}
        />
        <Champ
          libelle="Jusqu'au (inclus)"
          name="fin"
          type="date"
          defaultValue={saisies?.fin ?? finParDefaut}
          erreur={erreurChamp(etat, "fin")}
        />
      </div>
      <Bouton type="submit" enCours={enCours} className="self-start">
        Créer le code promo
      </Bouton>
    </form>
  );
}
