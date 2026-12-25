"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Eye } from "lucide-react";
import { Bouton, Modale } from "@/components/ui";

/** Taille de l'appareil imité : l'écran s'y affiche comme en vrai, puis il est réduit. */
const COTE_LONG = 1280;
const COTE_COURT = 800;

/** Vrai dans l'aperçu : l'écran se met à jour, mais il ne sonne pas une deuxième fois. */
export const EnApercu = createContext(false);

export interface CibleApercu {
  /** Page à montrer, en lecture seule. */
  adresse: string;
  nom: string;
  portrait?: boolean;
}

/** Écran dont le bandeau propose l'aperçu (rien sur un appareil appairé, ni dans l'aperçu). */
export const ApercuPropose = createContext<CibleApercu | null>(null);

export function BoutonApercuDuBandeau() {
  const cible = useContext(ApercuPropose);
  return cible ? <BoutonApercu {...cible} className="text-texte" /> : null;
}

/** « Aperçu » : montre dans une fenêtre ce que l'écran affiche en ce moment, sans rien pouvoir y toucher. */
export function BoutonApercu({
  adresse,
  nom,
  portrait = false,
  className,
}: CibleApercu & { className?: string }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <Bouton
        variante="secondaire"
        className={className}
        aria-haspopup="dialog"
        aria-label={`Aperçu de l'écran ${nom}`}
        onClick={() => setOuvert(true)}
      >
        <Eye className="size-5" aria-hidden />
        Aperçu
      </Bouton>
      <Modale
        ouverte={ouvert}
        titre={`Aperçu : ${nom}`}
        sousTitre={
          <p className="mt-1 text-sm text-texte-doux">
            Ce que l&apos;écran affiche en ce moment. Lecture seule : rien ne peut être modifié ici.
          </p>
        }
        onFermer={() => setOuvert(false)}
        taille="borne"
      >
        {ouvert ? <CadreApercu adresse={adresse} nom={nom} portrait={portrait} /> : null}
      </Modale>
    </>
  );
}

/** La page garde la taille d'un vrai écran ; seule son image est réduite à la place disponible. */
function CadreApercu({ adresse, nom, portrait }: Required<CibleApercu>) {
  const zone = useRef<HTMLDivElement>(null);
  const [echelle, setEchelle] = useState(0);
  const largeur = portrait ? COTE_COURT : COTE_LONG;
  const hauteur = portrait ? COTE_LONG : COTE_COURT;

  useEffect(() => {
    const element = zone.current;
    if (!element) return;
    const observateur = new ResizeObserver(([mesure]) => {
      const { width, height } = mesure!.contentRect;
      setEchelle(Math.min(1, width / largeur, height / hauteur));
    });
    observateur.observe(element);
    return () => observateur.disconnect();
  }, [largeur, hauteur]);

  return (
    <div ref={zone} className="flex h-full items-center justify-center overflow-hidden">
      <div
        className="shrink-0 overflow-hidden rounded-xl bg-surface-relief ring-1 ring-bordure"
        style={{ width: largeur * echelle, height: hauteur * echelle }}
      >
        <iframe
          src={adresse}
          title={`Aperçu de l'écran ${nom}`}
          tabIndex={-1}
          className="origin-top-left border-0"
          style={{ width: largeur, height: hauteur, transform: `scale(${echelle})` }}
        />
      </div>
    </div>
  );
}
