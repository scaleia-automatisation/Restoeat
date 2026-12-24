"use client";

import { useRef, useState, useTransition } from "react";
import { ImagePlus, LoaderCircle, X } from "lucide-react";
import { IMAGES_ACCEPTEES, TAILLE_MAX_IMAGE } from "@restoeat/shared";
import type { EtatFormulaire } from "@/lib/formulaire";
import { reduireImage } from "../reduire-image";

/** Image d'une catégorie : toucher la vignette choisit une photo, enregistrée aussitôt. */
export function ImageCategorie({
  nom,
  image,
  modifier,
}: {
  nom: string;
  image: string | null;
  modifier: (formData: FormData) => Promise<EtatFormulaire>;
}) {
  const champ = useRef<HTMLInputElement>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  /** Sans fichier, l'image est retirée. */
  function enregistrer(fichier: File | null) {
    setErreur(null);
    demarrer(async () => {
      try {
        const donnees = new FormData();
        if (fichier) {
          const reduite = await reduireImage(fichier).catch(() => null);
          if (!reduite) return setErreur("Image illisible : choisissez une autre photo.");
          if (reduite.size > TAILLE_MAX_IMAGE) {
            return setErreur("Image trop lourde : 2 Mo au maximum.");
          }
          donnees.set("image", reduite);
        }
        const resultat = await modifier(donnees);
        if (resultat && !resultat.ok) {
          setErreur(resultat.erreur?.message ?? "Enregistrement impossible. Réessayez.");
        }
      } catch {
        setErreur("Image non enregistrée : la connexion a été perdue. Réessayez.");
      }
    });
  }

  return (
    <>
      <div className="relative">
        <button
          type="button"
          disabled={enCours}
          aria-busy={enCours || undefined}
          onClick={() => champ.current?.click()}
          aria-label={image ? `Changer l'image de ${nom}` : `Ajouter une image à ${nom}`}
          title={image ? "Changer l'image" : "Ajouter une image"}
          className="flex size-14 items-center justify-center overflow-hidden rounded-xl border border-bordure bg-surface-relief text-texte-doux hover:border-marque focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
        >
          {enCours ? (
            <LoaderCircle className="size-5 animate-spin" aria-hidden />
          ) : image ? (
            // eslint-disable-next-line @next/next/no-img-element -- image publique du stockage Supabase
            <img src={image} alt="" className="size-full object-cover" />
          ) : (
            <ImagePlus className="size-5" aria-hidden />
          )}
        </button>
        {image && !enCours ? (
          <button
            type="button"
            onClick={() => enregistrer(null)}
            aria-label={`Retirer l'image de ${nom}`}
            title="Retirer l'image"
            className="absolute -right-2 -top-2 rounded-full border border-bordure bg-surface p-1 text-texte-doux shadow-sm hover:text-danger focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        ) : null}
        <input
          ref={champ}
          type="file"
          hidden
          accept={IMAGES_ACCEPTEES.join(",")}
          aria-label={`Fichier image de ${nom}`}
          onChange={(evenement) => {
            const fichier = evenement.target.files?.[0];
            // Vidé pour pouvoir rechoisir le même fichier après une erreur.
            evenement.target.value = "";
            if (fichier) enregistrer(fichier);
          }}
        />
      </div>
      {erreur ? (
        <p role="alert" className="order-last w-full text-sm text-danger">
          {erreur}
        </p>
      ) : null}
    </>
  );
}
