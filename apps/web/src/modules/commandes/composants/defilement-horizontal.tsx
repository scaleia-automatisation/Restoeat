"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const CLASSES_FLECHE =
  "flex size-11 shrink-0 items-center justify-center rounded-full border border-bordure bg-surface shadow-sm hover:bg-surface-relief focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus disabled:opacity-30";

/**
 * Rangée qui défile de gauche à droite. Quand tout ne tient pas dans la largeur, une barre et deux
 * flèches apparaissent dessous : la barre du navigateur est invisible sur tablette et téléphone.
 */
export function DefilementHorizontal({ nom, children }: { nom: string; children: ReactNode }) {
  const rangee = useRef<HTMLElement>(null);
  const contenu = useRef<HTMLDivElement>(null);
  const piste = useRef<HTMLDivElement>(null);
  // Écart entre le doigt et le bord gauche du curseur pendant un glissement.
  const prise = useRef<number | null>(null);
  const [mesure, setMesure] = useState({ position: 0, visible: 1, total: 1 });

  function mesurer() {
    const element = rangee.current;
    if (!element) return;
    setMesure({
      position: element.scrollLeft,
      visible: element.clientWidth,
      total: element.scrollWidth,
    });
  }

  useEffect(() => {
    const observateur = new ResizeObserver(mesurer);
    observateur.observe(rangee.current!);
    observateur.observe(contenu.current!);
    return () => observateur.disconnect();
  }, []);

  const { position, visible, total } = mesure;
  const reste = total - visible;

  function avancer(sens: 1 | -1) {
    rangee.current?.scrollBy({ left: sens * visible * 0.8, behavior: "smooth" });
  }

  function glisser(evenement: PointerEvent<HTMLDivElement>) {
    if (prise.current === null || !piste.current || !rangee.current) return;
    const zone = piste.current.getBoundingClientRect();
    rangee.current.scrollLeft =
      ((evenement.clientX - zone.left - prise.current) / zone.width) * total;
  }

  function saisir(evenement: PointerEvent<HTMLDivElement>) {
    const zone = evenement.currentTarget.getBoundingClientRect();
    const debut = (position / total) * zone.width;
    const largeur = (visible / total) * zone.width;
    const x = evenement.clientX - zone.left;
    // Hors du curseur, celui-ci vient se centrer sous le doigt.
    prise.current = x >= debut && x <= debut + largeur ? x - debut : largeur / 2;
    evenement.currentTarget.setPointerCapture(evenement.pointerId);
    glisser(evenement);
  }

  function lacher() {
    prise.current = null;
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <nav
        ref={rangee}
        aria-label={nom}
        onScroll={mesurer}
        className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div ref={contenu} className="flex w-max gap-2">
          {children}
        </div>
      </nav>
      {reste > 1 ? (
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label={`${nom} : vers la gauche`}
            disabled={position <= 1}
            onClick={() => avancer(-1)}
            className={CLASSES_FLECHE}
          >
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          {/* Zone tactile plus haute que la barre dessinée. */}
          <div
            ref={piste}
            aria-hidden
            data-testid="barre-defilement"
            onPointerDown={saisir}
            onPointerMove={glisser}
            onPointerUp={lacher}
            onPointerCancel={lacher}
            className="flex h-11 flex-1 cursor-pointer touch-none items-center"
          >
            <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-bordure">
              <div
                className="absolute inset-y-0 rounded-full bg-marque"
                style={{
                  left: `${(position / total) * 100}%`,
                  width: `${(visible / total) * 100}%`,
                }}
              />
            </div>
          </div>
          <button
            type="button"
            aria-label={`${nom} : vers la droite`}
            disabled={position >= reste - 1}
            onClick={() => avancer(1)}
            className={CLASSES_FLECHE}
          >
            <ChevronRight className="size-5" aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}
