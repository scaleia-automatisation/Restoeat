"use client";

import { useEffect, useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import { TAILLE_MAX_IMAGE } from "@restoeat/shared";
import { Bouton, Champ } from "@/components/ui";

/**
 * Choix d'une photo : tous les formats, 3 Mo au plus ; le serveur l'enregistre en WebP.
 * La photo choisie s'affiche tout de suite, à la place de la photo enregistrée.
 */
export function ChampPhoto({
  libelle,
  name,
  erreur,
  actuelle = null,
}: {
  libelle: string;
  name: string;
  erreur?: string;
  /** Adresse de la photo déjà enregistrée. */
  actuelle?: string | null;
}) {
  const [tropLourde, setTropLourde] = useState(false);
  const [apercu, setApercu] = useState<string | null>(null);
  // Certains navigateurs ne savent pas afficher le HEIC, que le serveur accepte pourtant.
  const [illisible, setIllisible] = useState(false);
  const champ = useRef<HTMLInputElement>(null);

  // L'image reste en mémoire tant que son adresse locale n'est pas libérée.
  useEffect(() => (apercu ? () => URL.revokeObjectURL(apercu) : undefined), [apercu]);

  // Après l'envoi, le formulaire est vidé : l'aperçu disparaît avec le fichier.
  useEffect(() => {
    const formulaire = champ.current?.form;
    const vider = () => setApercu(null);
    formulaire?.addEventListener("reset", vider);
    return () => formulaire?.removeEventListener("reset", vider);
  }, []);

  function choisir(fichier: File | undefined) {
    const lourde = (fichier?.size ?? 0) > TAILLE_MAX_IMAGE;
    // Vidé tout de suite : une photo trop lourde ne pourrait pas être envoyée.
    if (lourde && champ.current) champ.current.value = "";
    setTropLourde(lourde);
    setIllisible(false);
    setApercu(fichier && !lourde ? URL.createObjectURL(fichier) : null);
  }

  const image = apercu ?? actuelle;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Champ
        ref={champ}
        libelle={libelle}
        name={name}
        type="file"
        accept="image/*,.heic,.heif"
        aide="Tous formats (JPEG, PNG, WebP, HEIC…), 3 Mo au maximum."
        className="h-auto py-2"
        erreur={
          tropLourde ? "Photo trop lourde : 3 Mo au maximum. Choisissez-en une autre." : erreur
        }
        onChange={(evenement) => choisir(evenement.currentTarget.files?.[0])}
      />
      {image ? (
        <div className="flex flex-wrap items-center gap-3">
          {apercu && illisible ? (
            <span className="flex size-28 items-center justify-center rounded-xl bg-surface-relief text-texte-doux">
              <ImageOff className="size-8" aria-hidden />
            </span>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- aperçu local ou image du stockage
            <img
              src={image}
              alt={apercu ? "Aperçu de la photo choisie" : "Photo actuelle"}
              onError={() => {
                if (apercu) setIllisible(true);
              }}
              className="size-28 rounded-xl border border-bordure bg-surface-relief object-cover"
            />
          )}
          {apercu ? (
            <div className="flex min-w-0 flex-1 basis-32 flex-col items-start gap-1">
              <p role="status" className="text-sm text-texte-doux">
                {illisible
                  ? "Votre navigateur ne peut pas afficher ce format. Vous pouvez quand même enregistrer la photo."
                  : "Photo choisie, pas encore enregistrée."}
              </p>
              <Bouton
                variante="fantome"
                onClick={() => {
                  if (champ.current) champ.current.value = "";
                  setApercu(null);
                }}
              >
                Annuler ce choix
              </Bouton>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
