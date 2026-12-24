"use client";

import { useRef, useState } from "react";
import { Crop } from "lucide-react";
import { IMAGES_ACCEPTEES } from "@restoeat/shared";
import { Bouton, Champ } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  chargerImage,
  exporterRecadrage,
  type ImageChargee,
} from "@/modules/marketplace/image-navigateur";
import { cadreInitial, type Cadre, type Format } from "@/modules/marketplace/recadrage";
import { FenetreRecadrage } from "./fenetre-recadrage";

/** Au-delà, l'ouverture de la photo risque de bloquer un téléphone modeste. */
const TAILLE_MAX_SOURCE = 20 * 1024 * 1024;

/** Image d'origine et cadrage choisi : permet de recadrer à nouveau sans perte. */
export interface SourceRecadree {
  source: File;
  cadre: Cadre;
}

/** Image recadrée, prête à être envoyée avec le formulaire. */
export interface ImageEnAttente extends SourceRecadree {
  fichier: File;
  apercu: string;
}

/**
 * Choix d'une image avec recadrage : la fenêtre s'ouvre dès le choix du fichier, et le bouton
 * « Recadrer » la rouvre ensuite, y compris sur l'image déjà enregistrée.
 */
export function ChampImage({
  name,
  libelle,
  titreRecadrage,
  aide,
  format,
  repereGrandEcran,
  urlEnregistree,
  sourceEnregistree,
  enAttente,
  onChange,
}: {
  name: string;
  libelle: string;
  titreRecadrage: string;
  aide: string;
  format: Format;
  repereGrandEcran?: boolean;
  urlEnregistree: string | null;
  /** Origine de l'image enregistrée, connue tant que la page reste ouverte. */
  sourceEnregistree: SourceRecadree | null;
  enAttente: ImageEnAttente | null;
  onChange: (image: ImageEnAttente | null) => void;
}) {
  const refFichier = useRef<HTMLInputElement>(null);
  const [recadrage, setRecadrage] = useState<(SourceRecadree & { image: ImageChargee }) | null>(
    null,
  );
  const [ouverture, setOuverture] = useState(false);
  const [erreur, setErreur] = useState<string>();
  const apercu = enAttente?.apercu ?? urlEnregistree;

  /** Remet dans le champ le fichier qui sera envoyé (ou rien). */
  function synchroniserChamp(fichier: File | null) {
    if (!refFichier.current) return;
    const transfert = new DataTransfer();
    if (fichier) transfert.items.add(fichier);
    refFichier.current.files = transfert.files;
  }

  async function ouvrir(source: File, cadre?: Cadre) {
    const image = await chargerImage(source);
    setRecadrage({ source, image, cadre: cadre ?? cadreInitial(image, format) });
  }

  async function choisir(source: File | undefined) {
    setErreur(undefined);
    if (!source) return synchroniserChamp(enAttente?.fichier ?? null);
    try {
      if (!(IMAGES_ACCEPTEES as readonly string[]).includes(source.type)) {
        throw new Error("Image refusée : choisissez une photo JPEG, PNG ou WebP.");
      }
      if (source.size > TAILLE_MAX_SOURCE) throw new Error("Image trop lourde : 20 Mo au maximum.");
      await ouvrir(source).catch(() => {
        throw new Error("Cette image est illisible. Choisissez-en une autre.");
      });
    } catch (e) {
      setErreur((e as Error).message);
      synchroniserChamp(enAttente?.fichier ?? null);
    }
  }

  async function recadrer() {
    setErreur(undefined);
    setOuverture(true);
    try {
      const connue = enAttente ?? sourceEnregistree;
      if (connue) {
        await ouvrir(connue.source, connue.cadre);
      } else if (urlEnregistree) {
        const reponse = await fetch(urlEnregistree);
        if (!reponse.ok) throw new Error(`Image : ${reponse.status}`);
        const blob = await reponse.blob();
        await ouvrir(new File([blob], name, { type: blob.type }));
      }
    } catch {
      setErreur("L'image n'a pas pu être ouverte. Vérifiez votre connexion et réessayez.");
    } finally {
      setOuverture(false);
    }
  }

  function fermer() {
    if (recadrage) URL.revokeObjectURL(recadrage.image.url);
    setRecadrage(null);
    synchroniserChamp(enAttente?.fichier ?? null);
  }

  async function valider(cadre: Cadre) {
    if (!recadrage) return;
    const { source, image } = recadrage;
    const fichier = await exporterRecadrage(image, source, format, cadre);
    URL.revokeObjectURL(image.url);
    if (enAttente) URL.revokeObjectURL(enAttente.apercu);
    onChange({ source, cadre, fichier, apercu: URL.createObjectURL(fichier) });
    synchroniserChamp(fichier);
    setRecadrage(null);
  }

  function annulerChangement() {
    if (enAttente) URL.revokeObjectURL(enAttente.apercu);
    onChange(null);
    synchroniserChamp(null);
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Champ
        ref={refFichier}
        libelle={libelle}
        name={name}
        type="file"
        accept={IMAGES_ACCEPTEES.join(",")}
        aide={aide}
        erreur={erreur}
        className="h-auto py-2"
        onChange={(e) => void choisir(e.target.files?.[0])}
      />
      {apercu ? (
        <div className="flex flex-wrap items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local ou image du stockage */}
          <img
            src={apercu}
            alt={`Aperçu : ${titreRecadrage}`}
            style={{ aspectRatio: format.proportions }}
            className={cn(
              "h-20 rounded-xl border border-bordure",
              format.marges ? "bg-white object-contain" : "bg-surface-relief object-cover",
            )}
          />
          <div className="flex flex-col items-start gap-2">
            <div className="flex flex-wrap gap-2">
              <Bouton
                variante="secondaire"
                enCours={ouverture}
                aria-label={titreRecadrage}
                onClick={recadrer}
              >
                {ouverture ? null : <Crop className="size-4" aria-hidden />}
                Recadrer
              </Bouton>
              {enAttente ? (
                <Bouton variante="fantome" onClick={annulerChangement}>
                  Annuler
                </Bouton>
              ) : null}
            </div>
            {enAttente ? (
              <p role="status" className="text-sm text-texte-doux">
                Prête : enregistrez la vitrine pour la publier.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      {recadrage ? (
        <FenetreRecadrage
          titre={titreRecadrage}
          image={recadrage.image}
          format={format}
          depart={recadrage.cadre}
          repereGrandEcran={repereGrandEcran}
          onValider={valider}
          onFermer={fermer}
        />
      ) : null}
    </div>
  );
}
