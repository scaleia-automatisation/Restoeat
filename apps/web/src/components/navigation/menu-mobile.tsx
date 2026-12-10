"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/cn";

export interface LienMenuMobile {
  href: string;
  libelle: string;
  /** Action mise en avant : bouton plein aux couleurs de la marque. */
  principal?: boolean;
}

/**
 * Menu repliable des en-têtes sur téléphone (bouton hamburger) : les liens s'affichent dans un
 * panneau sous le bouton au lieu de déborder de l'écran. Se ferme au changement de page, avec
 * Échap ou en touchant à côté. `children` : actions ajoutées en bas (ex. déconnexion).
 */
export function MenuMobile({
  liens,
  entete,
  children,
}: {
  liens: LienMenuMobile[];
  /** Petite ligne au-dessus des liens (ex. nom de la personne connectée). */
  entete?: string;
  children?: React.ReactNode;
}) {
  const [ouvert, setOuvert] = useState(false);
  const chemin = usePathname();
  const idPanneau = useId();
  const racine = useRef<HTMLDivElement>(null);

  const [cheminPrecedent, setCheminPrecedent] = useState(chemin);
  if (chemin !== cheminPrecedent) {
    setCheminPrecedent(chemin);
    setOuvert(false);
  }

  useEffect(() => {
    if (!ouvert) return;
    const surTouche = (evenement: KeyboardEvent) => {
      if (evenement.key === "Escape") setOuvert(false);
    };
    const surClic = (evenement: PointerEvent) => {
      if (!racine.current?.contains(evenement.target as Node)) setOuvert(false);
    };
    document.addEventListener("keydown", surTouche);
    document.addEventListener("pointerdown", surClic);
    return () => {
      document.removeEventListener("keydown", surTouche);
      document.removeEventListener("pointerdown", surClic);
    };
  }, [ouvert]);

  return (
    <div ref={racine} className="relative md:hidden">
      <button
        type="button"
        onClick={() => setOuvert((valeur) => !valeur)}
        aria-expanded={ouvert}
        aria-controls={idPanneau}
        className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-surface-relief focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
      >
        {ouvert ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        <span className="sr-only">{ouvert ? "Fermer le menu" : "Ouvrir le menu"}</span>
      </button>
      <div
        id={idPanneau}
        hidden={!ouvert}
        className="absolute right-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-bordure bg-surface shadow-lg"
      >
        {entete ? <p className="truncate px-4 pt-3 text-xs text-texte-doux">{entete}</p> : null}
        <ul className="flex flex-col gap-0.5 p-2">
          {liens.map((lien) => {
            const actif = chemin === lien.href || chemin.startsWith(`${lien.href}/`);
            return (
              <li key={lien.href}>
                <Link
                  href={lien.href}
                  aria-current={actif ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center rounded-xl px-3 text-base font-semibold transition-colors",
                    lien.principal
                      ? "mt-1 justify-center bg-marque text-sur-marque hover:bg-marque-survol"
                      : actif
                        ? "bg-surface-relief text-marque"
                        : "hover:bg-surface-relief hover:text-marque",
                  )}
                >
                  {lien.libelle}
                </Link>
              </li>
            );
          })}
          {children ? <li className="mt-1 border-t border-bordure pt-1">{children}</li> : null}
        </ul>
      </div>
    </div>
  );
}
