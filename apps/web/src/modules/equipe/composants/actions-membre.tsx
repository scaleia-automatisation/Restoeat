"use client";

import { useActionState, useId } from "react";
import { Bouton } from "@/components/ui";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import type { OptionRole } from "./formulaire-invitation";

type Action = (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;

/** Changement de rôle et retrait d'un membre, sur une ligne du tableau de l'équipe. */
export function ActionsMembre({
  nom,
  roleId,
  roles,
  changerRole,
  retirer,
}: {
  nom: string;
  roleId: string;
  roles: OptionRole[];
  changerRole: Action;
  retirer: Action;
}) {
  const idSelection = useId();
  const [etatRole, actionRole, enCoursRole] = useActionState(changerRole, null);
  const [etatRetrait, actionRetrait, enCoursRetrait] = useActionState(retirer, null);
  return (
    <div className="flex flex-col gap-2">
      <RetourFormulaire etat={etatRole} />
      <RetourFormulaire etat={etatRetrait} />
      <div className="flex flex-wrap items-center gap-2">
        <form action={actionRole} className="flex items-center gap-2">
          <label className="sr-only" htmlFor={idSelection}>
            Rôle de {nom}
          </label>
          <select
            // Repart du rôle enregistré après un changement.
            key={roleId}
            id={idSelection}
            name="roleId"
            defaultValue={roleId}
            className="h-9 rounded-lg border border-bordure bg-surface px-2 text-sm"
          >
            {roles.map((role) => (
              <option key={role.valeur} value={role.valeur}>
                {role.libelle}
              </option>
            ))}
          </select>
          <Bouton type="submit" variante="secondaire" taille="petite" enCours={enCoursRole}>
            Changer
          </Bouton>
        </form>
        <form
          action={actionRetrait}
          onSubmit={(evenement) => {
            if (
              !window.confirm(`Retirer ${nom} de l'équipe ? Son accès sera coupé tout de suite.`)
            ) {
              evenement.preventDefault();
            }
          }}
        >
          <Bouton type="submit" variante="fantome" taille="petite" enCours={enCoursRetrait}>
            Retirer
          </Bouton>
        </form>
      </div>
    </div>
  );
}
