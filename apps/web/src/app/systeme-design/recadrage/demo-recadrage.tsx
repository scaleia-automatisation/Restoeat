"use client";

import { useState } from "react";
import { erreurSimple, type EtatFormulaire } from "@/lib/formulaire";
import { FormulaireVitrine } from "@/modules/marketplace/composants/formulaire-vitrine";

/** Imite l'enregistrement : refuse une présentation « erreur », sinon publie les images reçues. */
export function DemoRecadrage() {
  const [images, setImages] = useState<Record<string, string | null>>({
    logo: null,
    couverture: "/opengraph-image.png",
  });
  const [recus, setRecus] = useState<string[]>([]);

  async function enregistrer(_etat: EtatFormulaire, formData: FormData): Promise<EtatFormulaire> {
    if (formData.get("description") === "erreur") {
      return erreurSimple("DONNEES_INVALIDES", "Présentation refusée.");
    }
    const lignes: string[] = [];
    for (const champ of ["logo", "couverture"]) {
      const fichier = formData.get(champ);
      if (!(fichier instanceof File) || fichier.size === 0) continue;
      const { width, height } = await createImageBitmap(fichier);
      lignes.push(`${champ} ${fichier.type} ${width}x${height} ${fichier.size}`);
      const url = URL.createObjectURL(fichier);
      setImages((actuelles) => ({ ...actuelles, [champ]: url }));
    }
    setRecus(lignes);
    return { ok: true, message: "Vitrine enregistrée." };
  }

  return (
    <>
      <FormulaireVitrine
        action={enregistrer}
        presence="vitrine"
        description=""
        cuisines={[]}
        logo={images.logo ?? null}
        couverture={images.couverture ?? null}
      />
      <ul aria-label="Images reçues" className="mt-4 text-sm text-texte-doux">
        {recus.map((ligne) => (
          <li key={ligne}>{ligne}</li>
        ))}
      </ul>
    </>
  );
}
