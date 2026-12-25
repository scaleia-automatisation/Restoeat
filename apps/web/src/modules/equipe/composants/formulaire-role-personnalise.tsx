"use client";

import { useActionState, useState } from "react";
import type { Permission } from "@restoeat/shared";
import { Bouton, Champ } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { CasesPermissions } from "./cases-permissions";
import { useEnvoiFormulaire } from "./envoi-formulaire";

type Action = (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;

export function FormulaireRolePersonnalise({
  action: actionServeur,
  supprimer,
  permissionsAttribuables,
  initial,
  membres,
}: {
  action: Action;
  supprimer?: Action;
  /** Seules les permissions que l'utilisateur possède lui-même peuvent être données. */
  permissionsAttribuables: Permission[];
  initial?: { nom: string; permissions: Permission[] };
  /** Noms des personnes qui ont déjà ce rôle. */
  membres?: string[];
}) {
  // Change après chaque création, pour repartir d'un formulaire vide.
  const [creations, setCreations] = useState(0);
  const { etat, enCours, envoyer } = useEnvoiFormulaire(actionServeur, () => {
    if (!initial) setCreations((nombre) => nombre + 1);
  });
  const [etatSuppression, actionSuppression, enCoursSuppression] = useActionState(
    supprimer ?? (async () => null),
    null,
  );
  return (
    <div className="flex flex-col gap-3">
      <form
        onSubmit={envoyer}
        className="flex flex-col gap-3"
        noValidate
        aria-label={initial ? `Rôle ${initial.nom}` : "Nouveau rôle"}
        key={creations}
      >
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
        {/* Sous le bouton : en haut du formulaire, le message serait hors de l'écran. */}
        <RetourFormulaire etat={etat} />
        {membres ? (
          <p className="text-sm text-texte-doux">
            {membres.length > 0
              ? `Ces permissions s'appliquent dès l'enregistrement à : ${membres.join(", ")}.`
              : "Aucun membre n'a encore ce rôle. Pour le donner, choisissez-le dans « Membres de l'équipe », puis « Changer »."}
          </p>
        ) : null}
      </form>
      {supprimer ? (
        <form action={actionSuppression}>
          <Bouton type="submit" variante="fantome" taille="petite" enCours={enCoursSuppression}>
            Supprimer ce rôle
          </Bouton>
          <RetourFormulaire etat={etatSuppression} />
        </form>
      ) : null}
    </div>
  );
}
