"use client";

import { startTransition, useActionState, useId, useState } from "react";
import { PERMISSIONS, type Permission } from "@restoeat/shared";
import { Bouton, Modale } from "@/components/ui";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { CasesPermissions } from "./cases-permissions";

/** Coche ou décoche plusieurs permissions d'une personne, en plus de son rôle (Premium). */
export function FormulairePermissionsEmploye({
  action: actionServeur,
  nom,
  permissionsAttribuables,
  permissionsRole,
  particulieres,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  nom: string;
  permissionsAttribuables: Permission[];
  permissionsRole: Permission[];
  /** Permissions ajoutées (true) ou retirées (false) par rapport au rôle. */
  particulieres: [Permission, boolean][];
}) {
  const idFormulaire = useId();
  const [ouverte, setOuverte] = useState(false);
  const [etat, action, enCours] = useActionState(
    async (precedent: EtatFormulaire, formData: FormData) => {
      const resultat = await actionServeur(precedent, formData);
      if (resultat?.ok) setOuverte(false);
      return resultat;
    },
    null,
  );
  const exceptions = new Map(particulieres);
  const actuelles = PERMISSIONS.filter(
    (permission) => exceptions.get(permission) ?? permissionsRole.includes(permission),
  );
  return (
    <div className="flex flex-col gap-2">
      {etat?.ok ? <RetourFormulaire etat={etat} /> : null}
      <div>
        <Bouton
          variante="secondaire"
          taille="petite"
          onClick={() => setOuverte(true)}
          aria-label={`Permissions de ${nom}`}
        >
          Permissions
        </Bouton>
      </div>
      <Modale
        ouverte={ouverte}
        titre={`Permissions de ${nom}`}
        onFermer={() => setOuverte(false)}
        taille="borne"
        actions={
          <>
            <Bouton variante="secondaire" onClick={() => setOuverte(false)}>
              Annuler
            </Bouton>
            <Bouton type="submit" form={idFormulaire} enCours={enCours}>
              Enregistrer
            </Bouton>
          </>
        }
      >
        {ouverte ? (
          <form
            id={idFormulaire}
            // Pas d'attribut « action » : React viderait les cases après un refus.
            onSubmit={(evenement) => {
              evenement.preventDefault();
              const donnees = new FormData(evenement.currentTarget);
              startTransition(() => action(donnees));
            }}
            className="flex flex-col gap-3"
          >
            {etat?.ok ? null : <RetourFormulaire etat={etat} />}
            <CasesPermissions
              attribuables={permissionsAttribuables}
              initiales={actuelles}
              permissionsRole={permissionsRole}
            />
          </form>
        ) : null}
      </Modale>
    </div>
  );
}
