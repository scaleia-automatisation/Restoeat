"use client";

import { startTransition, useActionState, useState } from "react";
import { Bouton, Selection } from "@/components/ui";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { CaseACocher } from "@/modules/catalogue/composants/case-a-cocher";
import { FORMAT_COUVERTURE, FORMAT_LOGO } from "@/modules/marketplace/recadrage";
import { ChampImage, type ImageEnAttente, type SourceRecadree } from "./champ-image";

const PRESENCES = [
  { valeur: "aucune", libelle: "Invisible sur la marketplace" },
  { valeur: "vitrine", libelle: "Vitrine seule (carte et infos, sans commande)" },
  { valeur: "commande", libelle: "Vitrine et commande en ligne" },
];

type Images<T> = { logo: T | null; couverture: T | null };
const AUCUNE_IMAGE = { logo: null, couverture: null };

/** Réglages de la vitrine : présence, description, cuisines, logo et couverture. */
export function FormulaireVitrine({
  action: actionServeur,
  presence,
  description,
  cuisines,
  logo,
  couverture,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  presence: string;
  description: string;
  cuisines: { id: string; nom: string; choisie: boolean }[];
  /** Adresses publiques des images enregistrées. */
  logo: string | null;
  couverture: string | null;
}) {
  const [enAttente, setEnAttente] = useState<Images<ImageEnAttente>>(AUCUNE_IMAGE);
  const [sources, setSources] = useState<Images<SourceRecadree>>(AUCUNE_IMAGE);
  const [etat, action, enCours] = useActionState(
    async (precedent: EtatFormulaire, formData: FormData) => {
      // Le navigateur vide les champs fichier après chaque envoi, même refusé : les images
      // recadrées sont donc jointes ici, pour ne pas les perdre si le formulaire a une erreur.
      if (enAttente.logo) formData.set("logo", enAttente.logo.fichier);
      if (enAttente.couverture) formData.set("couverture", enAttente.couverture.fichier);
      const resultat = await actionServeur(precedent, formData);
      if (resultat?.ok) {
        startTransition(() => {
          setSources((s) => ({
            logo: enAttente.logo ?? s.logo,
            couverture: enAttente.couverture ?? s.couverture,
          }));
          setEnAttente(AUCUNE_IMAGE);
        });
      }
      return resultat;
    },
    null,
  );
  const saisies = etat && !etat.ok ? etat.valeurs : undefined;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate aria-label="Vitrine">
      <Selection
        libelle="Présence sur la marketplace"
        name="presence"
        options={PRESENCES}
        defaultValue={saisies?.presence ?? presence}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="description" className="text-sm font-medium">
          Présentation du restaurant
        </label>
        <textarea
          id="description"
          name="description"
          rows={4}
          maxLength={1000}
          defaultValue={saisies?.description ?? description}
          className="rounded-xl border border-bordure bg-surface px-3.5 py-2 text-base"
        />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Cuisines (trois au maximum)</legend>
        <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
          {cuisines.map((cuisine) => (
            <CaseACocher
              key={cuisine.id}
              libelle={cuisine.nom}
              name={`cuisine_${cuisine.id}`}
              defaultChecked={
                saisies && `cuisine_${cuisine.id}` in saisies
                  ? saisies[`cuisine_${cuisine.id}`] === "on"
                  : cuisine.choisie
              }
            />
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <ChampImage
          name="logo"
          libelle={logo ? "Remplacer le logo" : "Logo"}
          titreRecadrage="Recadrer le logo"
          aide="Carré, JPEG, PNG ou WebP. Vous pourrez le recadrer."
          format={FORMAT_LOGO}
          urlEnregistree={logo}
          sourceEnregistree={sources.logo}
          enAttente={enAttente.logo}
          onChange={(image) => setEnAttente((e) => ({ ...e, logo: image }))}
        />
        <ChampImage
          name="couverture"
          libelle={couverture ? "Remplacer la photo de couverture" : "Photo de couverture"}
          titreRecadrage="Recadrer la photo de couverture"
          aide="Format paysage, JPEG, PNG ou WebP. Vous pourrez la recadrer."
          format={FORMAT_COUVERTURE}
          repereGrandEcran
          urlEnregistree={couverture}
          sourceEnregistree={sources.couverture}
          enAttente={enAttente.couverture}
          onChange={(image) => setEnAttente((e) => ({ ...e, couverture: image }))}
        />
      </div>
      <RetourFormulaire etat={etat} />
      <div>
        <Bouton type="submit" enCours={enCours}>
          Enregistrer la vitrine
        </Bouton>
      </div>
    </form>
  );
}
