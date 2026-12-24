"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export interface LienMenu {
  href: string;
  libelle: string;
  /** Module pas encore construit : affiché avec la mention « Bientôt ». */
  bientot?: boolean;
  /** Lien actif seulement sur l'adresse exacte (page d'accueil d'un espace). */
  exact?: boolean;
}

export interface GroupeMenu {
  libelle: string;
  liens: LienMenu[];
}

/**
 * Menu des espaces connectés : colonne latérale sur grand écran ; sur téléphone et tablette,
 * un bouton « Menu » (avec la page en cours) déplie la liste en pleine largeur.
 */
export function MenuLateral({ libelle, groupes }: { libelle: string; groupes: GroupeMenu[] }) {
  const chemin = usePathname();
  const [ouvert, setOuvert] = useState(false);
  const [cheminPrecedent, setCheminPrecedent] = useState(chemin);
  if (chemin !== cheminPrecedent) {
    // Une page choisie dans le menu le referme.
    setCheminPrecedent(chemin);
    setOuvert(false);
  }
  const idListe = useId();
  const estActif = (lien: LienMenu) =>
    lien.exact ? chemin === lien.href : chemin === lien.href || chemin.startsWith(`${lien.href}/`);
  // « Commandes » et « Historique » (commandes/historique) : seul le lien le plus précis est actif.
  const pageEnCours = groupes
    .flatMap((groupe) => groupe.liens)
    .filter(estActif)
    .sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <nav aria-label={libelle} className="flex flex-col gap-2 lg:gap-4">
      <button
        type="button"
        onClick={() => setOuvert((valeur) => !valeur)}
        aria-expanded={ouvert}
        aria-controls={idListe}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-bordure bg-surface px-4 text-sm font-medium shadow-sm lg:hidden"
      >
        <span className="truncate">
          <span className="text-texte-doux">Menu</span>
          {pageEnCours ? <> · {pageEnCours.libelle}</> : null}
        </span>
        <ChevronDown
          className={cn("size-4 shrink-0 transition-transform", ouvert && "rotate-180")}
          aria-hidden
        />
      </button>
      <div
        id={idListe}
        className={cn(
          "flex-col gap-4 rounded-xl border border-bordure bg-surface p-2 lg:flex lg:border-0 lg:bg-transparent lg:p-0",
          ouvert ? "flex" : "hidden",
        )}
      >
        {groupes
          .filter((groupe) => groupe.liens.length > 0)
          .map((groupe) => (
            <div key={groupe.libelle} className="flex flex-col gap-1">
              <p className="mb-1 rounded-lg bg-black px-3 py-2 text-xs font-semibold uppercase tracking-wide text-white">
                {groupe.libelle}
              </p>
              {groupe.liens.map((lien) => {
                const actif = lien.href === pageEnCours?.href;
                return (
                  <Link
                    key={lien.href}
                    href={lien.href}
                    aria-current={actif ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium lg:min-h-0",
                      actif ? "bg-marque text-sur-marque" : "hover:bg-surface-relief",
                      lien.bientot && !actif && "text-texte-doux",
                    )}
                  >
                    {lien.libelle}
                    {lien.bientot ? (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[0.65rem] font-semibold",
                          actif ? "bg-sur-marque/20" : "bg-surface-relief",
                        )}
                      >
                        Bientôt
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          ))}
      </div>
    </nav>
  );
}
