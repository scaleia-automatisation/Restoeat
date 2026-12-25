"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import {
  hexVersTsl,
  normaliserCouleur,
  pointVersTeinte,
  teinteVersPoint,
  tslVersHex,
  type Tsl,
} from "@/lib/couleur";
import { cn } from "@/lib/cn";
import { Champ } from "./champ";

export interface ChampCouleurProps {
  libelle: string;
  name: string;
  aide?: string;
  erreur?: string;
  defaultValue?: string;
  /** Prévient à chaque changement : le cercle ne déclenche aucun événement du navigateur. */
  onChanger?: () => void;
}

/** En dessous, le cercle serait presque noir : il est montré, et choisi, en pleine lumière. */
const LUMIERE_MINIMALE = 0.2;

/** Les 360 teintes, puis le blanc au centre : exactement la couleur obtenue en touchant le point. */
const FOND_CERCLE =
  "radial-gradient(closest-side, #fff, rgb(255 255 255 / 0)), conic-gradient(#f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)";

/**
 * Choix d'une couleur : un cercle à toucher et un champ pour le code, toujours synchronisés.
 * La valeur envoyée est toujours au format #rrggbb, même saisie sans dièse ou en court (#f00).
 */
export function ChampCouleur({
  libelle,
  name,
  aide = "Touchez le cercle ou saisissez le code.",
  erreur,
  defaultValue = "",
  onChanger,
}: ChampCouleurProps) {
  const idLumiere = useId();
  const [code, setCode] = useState(defaultValue);
  const [tsl, setTsl] = useState<Tsl>(() => {
    const initiale = normaliserCouleur(defaultValue);
    return initiale ? hexVersTsl(initiale) : { t: 0, s: 0, l: 1 };
  });
  const couleur = normaliserCouleur(code);
  const lumiereCercle = tsl.l < LUMIERE_MINIMALE ? 1 : tsl.l;
  const repere = teinteVersPoint(tsl);

  function choisir(nouvelle: Tsl) {
    setTsl(nouvelle);
    setCode(tslVersHex(nouvelle));
    onChanger?.();
  }

  function saisir(valeur: string) {
    setCode(valeur);
    const saisie = normaliserCouleur(valeur);
    if (saisie) setTsl(hexVersTsl(saisie));
  }

  function toucher(evenement: PointerEvent<HTMLDivElement>) {
    const cadre = evenement.currentTarget.getBoundingClientRect();
    const x = ((evenement.clientX - cadre.left) / cadre.width) * 2 - 1;
    const y = ((evenement.clientY - cadre.top) / cadre.height) * 2 - 1;
    choisir({ ...pointVersTeinte(x, y), l: lumiereCercle });
  }

  function auClavier(evenement: KeyboardEvent) {
    const pas = {
      ArrowRight: { t: 5, s: 0 },
      ArrowLeft: { t: -5, s: 0 },
      ArrowUp: { t: 0, s: 0.05 },
      ArrowDown: { t: 0, s: -0.05 },
    }[evenement.key];
    if (!pas) return;
    evenement.preventDefault();
    choisir({
      t: (tsl.t + pas.t + 360) % 360,
      s: Math.min(1, Math.max(0, tsl.s + pas.s)),
      l: lumiereCercle,
    });
  }

  return (
    <div className="flex items-center gap-4">
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${libelle} : cercle des teintes`}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(tsl.t)}
        aria-valuetext={couleur ?? "Aucune couleur"}
        onPointerDown={(evenement) => {
          if (evenement.button !== 0) return;
          evenement.currentTarget.setPointerCapture(evenement.pointerId);
          toucher(evenement);
        }}
        onPointerMove={(evenement) => {
          if (evenement.currentTarget.hasPointerCapture(evenement.pointerId)) toucher(evenement);
        }}
        onKeyDown={auClavier}
        className="relative size-36 shrink-0 cursor-crosshair touch-none rounded-full border border-bordure focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus sm:size-44"
        style={{ background: FOND_CERCLE }}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full bg-black"
          style={{ opacity: (1 - lumiereCercle).toFixed(3) }}
        />
        {couleur ? (
          <span
            aria-hidden
            className="pointer-events-none absolute size-6 -translate-1/2 rounded-full border-3 border-white shadow-md ring-1 ring-black/40"
            style={{
              // Arrondi : même texte au rendu serveur et dans tous les navigateurs.
              left: `${(50 + repere.x * 50).toFixed(2)}%`,
              top: `${(50 + repere.y * 50).toFixed(2)}%`,
              backgroundColor: couleur,
            }}
          />
        ) : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:max-w-56">
        <Champ
          libelle={libelle}
          value={code}
          onChange={(evenement) => saisir(evenement.target.value)}
          onBlur={() => setCode(couleur ?? code)}
          placeholder="#rrggbb"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aide={aide}
          erreur={erreur}
          suffixe={
            <span
              aria-hidden
              data-apercu-couleur
              className={cn(
                "size-8 rounded-full border border-bordure",
                !couleur && "border-dashed",
              )}
              style={{ backgroundColor: couleur ?? undefined }}
            />
          }
        />
        <input type="hidden" name={name} value={couleur ?? code} />
        <div className="flex flex-col gap-1">
          <label htmlFor={idLumiere} className="text-sm font-medium text-texte">
            Luminosité
          </label>
          <input
            id={idLumiere}
            type="range"
            min={0}
            max={100}
            value={Math.round(tsl.l * 100)}
            onChange={(evenement) => choisir({ ...tsl, l: Number(evenement.target.value) / 100 })}
            className="h-8 w-full cursor-pointer accent-marque"
          />
        </div>
      </div>
    </div>
  );
}
