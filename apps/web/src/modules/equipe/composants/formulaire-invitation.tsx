"use client";

import { useActionState, useState } from "react";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

export interface OptionRole {
  valeur: string;
  libelle: string;
}

export function FormulaireInvitation({
  action: actionServeur,
  roles,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  roles: OptionRole[];
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const [copie, setCopie] = useState(false);
  const valeurs = etat?.ok ? {} : (etat?.valeurs ?? {});
  const lien = etat?.ok ? etat.valeurs?.lien : undefined;
  return (
    <form
      action={action}
      className="flex flex-col gap-4"
      noValidate
      aria-label="Inviter une personne"
    >
      <RetourFormulaire etat={etat} />
      {lien ? (
        <div className="flex flex-col gap-2 rounded-xl border border-bordure bg-surface-relief p-3 text-sm">
          <span>Lien d&apos;invitation à transmettre (WhatsApp, SMS), valable 7 jours :</span>
          <code className="break-all text-xs" data-testid="lien-invitation">
            {lien}
          </code>
          <div>
            <Bouton
              type="button"
              variante="secondaire"
              taille="petite"
              onClick={() => {
                void navigator.clipboard?.writeText(lien).then(() => setCopie(true));
              }}
            >
              {copie ? "Lien copié" : "Copier le lien"}
            </Bouton>
          </div>
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
        <Champ
          libelle="Adresse e-mail"
          name="email"
          type="email"
          autoComplete="off"
          defaultValue={valeurs.email}
          erreur={erreurChamp(etat, "email")}
        />
        <Selection
          libelle="Rôle"
          name="roleId"
          options={roles}
          defaultValue={valeurs.roleId ?? roles.at(-1)?.valeur}
          erreur={erreurChamp(etat, "roleId")}
        />
      </div>
      <div>
        <Bouton type="submit" enCours={enCours}>
          Inviter
        </Bouton>
      </div>
    </form>
  );
}
