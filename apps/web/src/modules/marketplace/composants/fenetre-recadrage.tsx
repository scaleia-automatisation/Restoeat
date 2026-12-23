"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Alerte, Bouton, Modale } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ImageChargee } from "@/modules/marketplace/image-navigateur";
import {
  deplacer,
  zoneVisible,
  ZOOM_MAX,
  zoomer,
  zoomMin,
  type Cadre,
  type Format,
} from "@/modules/marketplace/recadrage";

const PAS = 0.05;
const FLECHES: Record<string, [number, number]> = {
  ArrowLeft: [PAS, 0],
  ArrowRight: [-PAS, 0],
  ArrowUp: [0, PAS],
  ArrowDown: [0, -PAS],
};

/**
 * Fenêtre de recadrage : on glisse l'image dans un cadre aux proportions imposées et on zoome
 * (curseur, pincement à deux doigts, molette ou clavier). Le cadre montre le résultat exact.
 */
export function FenetreRecadrage({
  titre,
  image,
  format,
  depart,
  repereGrandEcran = false,
  onValider,
  onFermer,
}: {
  titre: string;
  image: ImageChargee;
  format: Format;
  depart: Cadre;
  /** Pointillés autour de la bande qui reste visible sur grand écran (couverture). */
  repereGrandEcran?: boolean;
  onValider: (cadre: Cadre) => Promise<void>;
  onFermer: () => void;
}) {
  const [cadre, setCadre] = useState(depart);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(false);
  const refCadre = useRef<HTMLDivElement>(null);
  const doigts = useRef(new Map<number, { x: number; y: number }>());

  // La molette doit bloquer le défilement de la fenêtre : écouteur non passif, impossible en JSX.
  useEffect(() => {
    const element = refCadre.current;
    if (!element) return;
    const surMolette = (evenement: WheelEvent) => {
      evenement.preventDefault();
      const boite = element.getBoundingClientRect();
      const ancre = {
        x: (evenement.clientX - boite.left) / boite.width,
        y: (evenement.clientY - boite.top) / boite.height,
      };
      const facteur = Math.exp(-evenement.deltaY / 500);
      setCadre((actuel) => zoomer(image, format, actuel, actuel.zoom * facteur, ancre));
    };
    element.addEventListener("wheel", surMolette, { passive: false });
    return () => element.removeEventListener("wheel", surMolette);
  }, [image, format]);

  function surAppui(evenement: PointerEvent<HTMLDivElement>) {
    evenement.currentTarget.setPointerCapture(evenement.pointerId);
    doigts.current.set(evenement.pointerId, { x: evenement.clientX, y: evenement.clientY });
  }

  function surMouvement(evenement: PointerEvent<HTMLDivElement>) {
    if (!doigts.current.has(evenement.pointerId)) return;
    const resumer = () => {
      const [a, b] = [...doigts.current.values()];
      if (!a) return { x: 0, y: 0, ecart: 0 };
      if (!b) return { ...a, ecart: 0 };
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, ecart: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    const avant = resumer();
    doigts.current.set(evenement.pointerId, { x: evenement.clientX, y: evenement.clientY });
    const apres = resumer();
    const boite = evenement.currentTarget.getBoundingClientRect();
    setCadre((actuel) => {
      const glisse = deplacer(
        image,
        format,
        actuel,
        (apres.x - avant.x) / boite.width,
        (apres.y - avant.y) / boite.height,
      );
      if (!avant.ecart || !apres.ecart) return glisse;
      return zoomer(image, format, glisse, (glisse.zoom * apres.ecart) / avant.ecart, {
        x: (apres.x - boite.left) / boite.width,
        y: (apres.y - boite.top) / boite.height,
      });
    });
  }

  function surRelache(evenement: PointerEvent<HTMLDivElement>) {
    doigts.current.delete(evenement.pointerId);
  }

  function surTouche(evenement: KeyboardEvent<HTMLDivElement>) {
    const fleche = FLECHES[evenement.key];
    if (fleche) {
      evenement.preventDefault();
      setCadre((actuel) => deplacer(image, format, actuel, ...fleche));
    } else if (evenement.key === "+" || evenement.key === "-") {
      evenement.preventDefault();
      changerZoom(evenement.key === "+" ? 1.1 : 1 / 1.1);
    }
  }

  function changerZoom(facteur: number) {
    setCadre((actuel) => zoomer(image, format, actuel, actuel.zoom * facteur));
  }

  async function valider() {
    setEnCours(true);
    setErreur(false);
    try {
      await onValider(cadre);
    } catch {
      setErreur(true);
      setEnCours(false);
    }
  }

  const zone = zoneVisible(image, format, cadre);
  const pourcent = (valeur: number) => `${valeur * 100}%`;

  return (
    <Modale
      ouverte
      titre={titre}
      onFermer={onFermer}
      actions={
        <>
          <Bouton variante="secondaire" onClick={onFermer}>
            Annuler
          </Bouton>
          <Bouton onClick={valider} enCours={enCours}>
            Valider le cadrage
          </Bouton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div
          ref={refCadre}
          role="group"
          tabIndex={0}
          aria-label="Image à recadrer : glissez pour la déplacer, ou utilisez les flèches du clavier"
          data-testid="cadre-recadrage"
          onPointerDown={surAppui}
          onPointerMove={surMouvement}
          onPointerUp={surRelache}
          onPointerCancel={surRelache}
          onKeyDown={surTouche}
          style={{ aspectRatio: format.proportions }}
          className={cn(
            "relative mx-auto w-full cursor-grab touch-none select-none overflow-hidden rounded-2xl border border-bordure active:cursor-grabbing",
            "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
            // Les marges d'un logo s'affichent sur blanc, comme dans la vitrine.
            format.marges ? "max-w-72 bg-white" : "bg-surface-relief",
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- image locale, pas encore envoyée */}
          <img
            src={image.url}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none"
            style={{
              left: pourcent(-zone.x / zone.largeur),
              top: pourcent(-zone.y / zone.hauteur),
              width: pourcent(image.largeur / zone.largeur),
              height: pourcent(image.hauteur / zone.hauteur),
            }}
          />
          {repereGrandEcran ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 inset-y-[30%] border-y-2 border-dashed border-white/80 mix-blend-difference"
            />
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <Bouton
            variante="fantome"
            className="w-11 px-0"
            aria-label="Dézoomer"
            onClick={() => changerZoom(1 / 1.2)}
          >
            <ZoomOut className="size-5" aria-hidden />
          </Bouton>
          <input
            type="range"
            aria-label="Zoom"
            min={zoomMin(image, format)}
            max={ZOOM_MAX}
            step="any"
            value={cadre.zoom}
            aria-valuetext={`${Math.round(cadre.zoom * 100)} %`}
            onChange={(e) =>
              setCadre((actuel) => zoomer(image, format, actuel, Number(e.target.value)))
            }
            className="h-11 min-w-0 flex-1 accent-marque"
          />
          <Bouton
            variante="fantome"
            className="w-11 px-0"
            aria-label="Zoomer"
            onClick={() => changerZoom(1.2)}
          >
            <ZoomIn className="size-5" aria-hidden />
          </Bouton>
        </div>
        <p className="text-sm text-texte-doux">
          Glissez l&apos;image pour la placer, pincez ou utilisez le curseur pour zoomer.
          {repereGrandEcran
            ? " Sur téléphone, presque toute la photo est visible ; sur grand écran, surtout la partie entre les pointillés."
            : ""}
        </p>
        {erreur ? (
          <Alerte ton="danger">Le recadrage n&apos;a pas pu être appliqué. Réessayez.</Alerte>
        ) : null}
      </div>
    </Modale>
  );
}
