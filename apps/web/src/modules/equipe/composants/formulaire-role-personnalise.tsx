"use client";

import { startTransition, useActionState, useState } from "react";
import type { Permission } from "@restoeat/shared";
import { Bouton, Champ } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { CasesPermissions } from "./cases-permissions";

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
  // Change après chaque création, pour repartir d'un formulaire vide.
  const [creations, setCreations] = useState(0);
  const [etat, action, enCours] = useActionState(
    async (precedent: EtatFormulaire, formData: FormData) => {
      const resultat = await actionServeur(precedent, formData);
      if (resultat?.ok && !initial) setCreations((nombre) => nombre + 1);
      return resultat;
    },
    null,
  );
  const [etatSuppression, actionSuppression, enCoursSuppression] = useActionState(
    supprimer ?? (async () => null),
    null,
  );
  return (
    <div className="flex flex-col gap-3">
      <form
        // Pas d'attribut « action » : React viderait les cases après un refus.
        onSubmit={(evenement) => {
          evenement.preventDefault();
          const donnees = new FormData(evenement.currentTarget);
          startTransition(() => action(donnees));
        }}
        className="flex flex-col gap-3"
        noValidate
        aria-label={initial ? `Rôle ${initial.nom}` : "Nouveau rôle"}
        key={creations}
      >
        <RetourFormulaire etat={etat} />
        <RetourFormulaire etat={etatSuppression} />
        <Champ
          libelle="Nom du rôle"
          name="nom"
          defaultValue={initial?.nom}
          erreur={erreurChamp(etat, "nom")}
        />
        <CasesPermissions
          attribuables={permissionsAttribuables}
          initiales={initial?.permissions ?? []}
        />
        <div>
          <Bouton type="submit" variante={initial ? "secondaire" : "principal"} enCours={enCours}>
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
