"use client";

import { useActionState } from "react";
import type { Permission } from "@restoeat/shared";
import { LIBELLES_PERMISSIONS } from "@restoeat/shared";
import { Bouton, Champ } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

type Action = (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;

export function FormulaireRolePersonnalise({
  action: actionServeur,
  supprimer,
  permissionsAttribuables,
  initial,
}: {
  action: Action;
  supprimer?: Action;
  /** Seules les permissions que l'utilisateur possède lui-même peuvent être données. */
  permissionsAttribuables: Permission[];
  initial?: { nom: string; permissions: Permission[] };
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const [etatSuppression, actionSuppression, enCoursSuppression] = useActionState(
    supprimer ?? (async () => null),
    null,
  );
  const valeurs = etat?.ok && !initial ? {} : (etat?.valeurs ?? {});
  const cochees = new Set(initial?.permissions ?? []);
  return (
    <div className="flex flex-col gap-3">
      <form
        action={action}
        className="flex flex-col gap-3"
        noValidate
        aria-label={initial ? `Rôle ${initial.nom}` : "Nouveau rôle"}
        key={etat?.ok && !initial ? "ok" : "saisie"}
      >
        <RetourFormulaire etat={etat} />
        <RetourFormulaire etat={etatSuppression} />
        <Champ
          libelle="Nom du rôle"
          name="nom"
          defaultValue={valeurs.nom ?? initial?.nom}
          erreur={erreurChamp(etat, "nom")}
        />
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="mb-1 text-sm font-medium">Permissions</legend>
          {permissionsAttribuables.map((permission) => (
            <label key={permission} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="permissions"
                value={permission}
                defaultChecked={cochees.has(permission)}
                className="size-4"
              />
              {LIBELLES_PERMISSIONS[permission]}
            </label>
          ))}
        </fieldset>
        <div>
          <Bouton
            type="submit"
            variante={initial ? "secondaire" : "principal"}
            taille="petite"
            enCours={enCours}
          >
            {initial ? "Enregistrer le rôle" : "Créer le rôle"}
          </Bouton>
        </div>
      </form>
      {supprimer ? (
        <form action={actionSuppression}>
          <Bouton type="submit" variante="fantome" taille="petite" enCours={enCoursSuppression}>
            Supprimer ce rôle
          </Bouton>
        </form>
      ) : null}
    </div>
  );
}
