"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

/**
 * Contenu d'un bloc de taille fixe, qui défile de haut en bas (doigt, molette, clavier ou boutons).
 * Quand tout ne tient pas, deux boutons apparaissent sous le contenu, sans jamais le recouvrir :
 * celui qui est actif indique de quel côté il reste quelque chose à lire.
 */
export function ZoneDefilante({ libelle, children }: { libelle: string; children: ReactNode }) {
  const cadre = useRef<HTMLDivElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  const contenu = useRef<HTMLDivElement>(null);
  const [etat, setEtat] = useState({ deborde: false, haut: false, bas: false });

  useEffect(() => {
    const [boite, defilante, interieur] = [cadre.current, zone.current, contenu.current];
    if (!boite || !defilante || !interieur) return;
    const mesurer = () => {
      // Comparé au cadre entier : l'apparition des boutons ne change pas la réponse.
      const deborde = interieur.offsetHeight > boite.clientHeight + 1;
      const haut = deborde && defilante.scrollTop > 4;
      const bas =
        deborde && defilante.scrollHeight - defilante.clientHeight - defilante.scrollTop > 4;
      setEtat((avant) =>
        avant.deborde === deborde && avant.haut === haut && avant.bas === bas
          ? avant
          : { deborde, haut, bas },
      );
    };
    mesurer();
    defilante.addEventListener("scroll", mesurer, { passive: true });
    const observateur = new ResizeObserver(mesurer);
    for (const element of [boite, defilante, interieur]) observateur.observe(element);
    return () => {
      defilante.removeEventListener("scroll", mesurer);
      observateur.disconnect();
    };
  }, []);

  function defiler(sens: 1 | -1) {
    const element = zone.current;
    element?.scrollBy({ top: sens * element.clientHeight * 0.7, behavior: "smooth" });
  }

  return (
    <div ref={cadre} className="flex min-h-0 flex-1 flex-col">
      <div
        ref={zone}
        role="group"
        aria-label={libelle}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin] focus-visible:ring-4 focus-visible:ring-focus focus-visible:outline-none focus-visible:ring-inset"
      >
        <div ref={contenu} className="flow-root">
          {children}
        </div>
      </div>
      {etat.deborde ? (
        <div className="grid shrink-0 grid-cols-2 gap-px">
          <BoutonDefiler sens="haut" actif={etat.haut} onClick={() => defiler(-1)} />
          <BoutonDefiler sens="bas" actif={etat.bas} onClick={() => defiler(1)} />
        </div>
      ) : null}
    </div>
  );
}

function BoutonDefiler({
  sens,
  actif,
  onClick,
}: {
  sens: "haut" | "bas";
  actif: boolean;
  onClick: () => void;
}) {
  const Icone = sens === "haut" ? ChevronUp : ChevronDown;
  return (
    <button
      type="button"
      // Au clavier, la zone elle-même défile déjà avec les flèches.
      tabIndex={-1}
      disabled={!actif}
      onClick={onClick}
      aria-label={sens === "haut" ? "Remonter dans la commande" : "Voir la suite de la commande"}
      className="flex h-9 items-center justify-center bg-black text-white disabled:bg-surface-relief disabled:text-texte-doux"
    >
      <Icone className="size-7" aria-hidden />
    </button>
  );
}
