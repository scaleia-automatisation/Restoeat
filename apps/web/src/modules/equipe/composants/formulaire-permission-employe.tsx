"use client";

import { useActionState } from "react";
import { LIBELLES_PERMISSIONS, type Permission } from "@restoeat/shared";
import { Bouton } from "@/components/ui";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

const CHOIX = [
  { valeur: "accorder", libelle: "Ajouter" },
  { valeur: "refuser", libelle: "Retirer" },
  { valeur: "role", libelle: "Comme son rôle" },
];

/** Ajoute ou retire une permission à une personne, en plus de son rôle (Premium). */
export function FormulairePermissionEmploye({
  action: actionServeur,
  nom,
  permissionsAttribuables,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  nom: string;
  permissionsAttribuables: Permission[];
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  return (
    <form action={action} className="flex flex-col gap-2">
      <RetourFormulaire etat={etat} />
      <div className="flex flex-wrap items-center gap-2">
        <select
          name="permission"
          aria-label={`Permission de ${nom}`}
          className="h-9 rounded-lg border border-bordure bg-surface px-2 text-sm"
        >
          {permissionsAttribuables.map((permission) => (
            <option key={permission} value={permission}>
              {LIBELLES_PERMISSIONS[permission]}
            </option>
          ))}
        </select>
        <select
          name="choix"
          aria-label={`Choix pour ${nom}`}
          className="h-9 rounded-lg border border-bordure bg-surface px-2 text-sm"
        >
          {CHOIX.map((choix) => (
            <option key={choix.valeur} value={choix.valeur}>
              {choix.libelle}
            </option>
          ))}
        </select>
        <Bouton type="submit" variante="secondaire" taille="petite" enCours={enCours}>
          Appliquer
        </Bouton>
      </div>
    </form>
  );
}
