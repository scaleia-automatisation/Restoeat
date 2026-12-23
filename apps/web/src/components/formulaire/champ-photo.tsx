"use client";

import { useState } from "react";
import { TAILLE_MAX_IMAGE } from "@restoeat/shared";
import { Champ } from "@/components/ui";

/** Choix d'une photo : tous les formats, 3 Mo au plus ; le serveur l'enregistre en WebP. */
export function ChampPhoto({
  libelle,
  name,
  erreur,
}: {
  libelle: string;
  name: string;
  erreur?: string;
}) {
  const [tropLourde, setTropLourde] = useState(false);
  return (
    <Champ
      libelle={libelle}
      name={name}
      type="file"
      accept="image/*,.heic,.heif"
      aide="Tous formats (JPEG, PNG, WebP, HEIC…), 3 Mo au maximum."
      className="h-auto py-2"
      erreur={tropLourde ? "Photo trop lourde : 3 Mo au maximum. Choisissez-en une autre." : erreur}
      onChange={(evenement) => {
        const champ = evenement.currentTarget;
        const lourde = (champ.files?.[0]?.size ?? 0) > TAILLE_MAX_IMAGE;
        // Vidé tout de suite : une photo trop lourde ne pourrait pas être envoyée.
        if (lourde) champ.value = "";
        setTropLourde(lourde);
      }}
    />
  );
}
