"use client";

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

/** Ajout d'une photo à la galerie de la vitrine. */
export function FormulairePhoto({
  action: actionServeur,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  return (
    <form action={action} className="flex flex-col gap-3" noValidate aria-label="Nouvelle photo">
      <Champ
        libelle="Photo"
        name="photo"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aide="JPEG, PNG ou WebP, 2 Mo au maximum."
        className="h-auto py-2"
      />
      <Champ libelle="Légende (facultatif)" name="legende" maxLength={120} />
      <RetourFormulaire etat={etat} />
      <div>
        <Bouton type="submit" variante="secondaire" enCours={enCours}>
          Ajouter la photo
        </Bouton>
      </div>
    </form>
  );
}
