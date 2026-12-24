import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { ModeCommande } from "@/modules/salle/requetes";
import { LIBELLES_MODE_ECRAN, type OrigineCommandeEcran, type StatutPaiementEcran } from "../flux";

/** Grande icône dans un cercle noir, son nom dessous sur fond noir : lisible de loin et sans formation. */
function Pastille({
  libelle,
  couleurIcone = "text-white",
  couleurTexte = "text-white",
  children,
}: {
  libelle: string;
  couleurIcone?: string;
  couleurTexte?: string;
  children: ReactNode;
}) {
  return (
    <li className="flex min-w-0 flex-1 flex-col items-center gap-1">
      <span className="flex aspect-square w-full max-w-16 items-center justify-center rounded-full bg-black [@media(max-height:50rem)]:max-w-12">
        <svg
          viewBox="0 0 48 48"
          className={cn("size-5/8", couleurIcone)}
          aria-hidden
          focusable="false"
        >
          {children}
        </svg>
      </span>
      <span
        className={cn(
          "rounded-lg bg-black px-1 py-0.5 text-center text-xs font-bold leading-tight tracking-tight",
          couleurTexte,
        )}
      >
        {libelle}
      </span>
    </li>
  );
}

const TRAIT = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 3,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** Table ronde entre deux chaises. */
function TableDeuxChaises() {
  return (
    <g {...TRAIT}>
      <path d="M14 20h20M24 20v18M19 38h10" />
      <path d="M4 14v24M4 28h8v10" />
      <path d="M44 14v24M44 28h-8v10" />
    </g>
  );
}

/** Sachet en papier kraft. */
function SachetKraft() {
  return (
    <g stroke="#f0d3a8" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round">
      <path d="M18 13V9a6 6 0 0 1 12 0v4" fill="none" />
      <path d="M10 13h28l2 31H8z" fill="#cf9a5f" />
      <path d="M10 13h28l.5 7h-29z" fill="#b87f43" />
      <path d="M18 29h12M20 35h8" fill="none" />
    </g>
  );
}

/** Scooter de livraison avec son coffre. */
function Scooter() {
  return (
    <g {...TRAIT}>
      <rect x="4" y="11" width="14" height="12" rx="2" fill="currentColor" fillOpacity={0.25} />
      <path d="M6 28h17l4 7h6l3-11-4-13h-5" />
      <path d="M6 28c-2 2-3 4-3 7h3M16 35h11" />
      <circle cx="11" cy="36" r="5" />
      <circle cx="39" cy="36" r="5" />
    </g>
  );
}

/** Caddie marqué d'un M : commande de la marketplace. */
function CaddieM() {
  return (
    <g {...TRAIT}>
      <path d="M3 7h6l5 25h24l5-20H10" />
      <path d="M20 26v-8l5.5 5 5.5-5v8" />
      <circle cx="18" cy="40" r="2.5" fill="currentColor" />
      <circle cx="34" cy="40" r="2.5" fill="currentColor" />
    </g>
  );
}

function Billet({ barre }: { barre: boolean }) {
  return (
    <g {...TRAIT}>
      <rect x="4" y="12" width="40" height="24" rx="3" fill="currentColor" fillOpacity={0.25} />
      <circle cx="24" cy="24" r="5.5" />
      <path d="M11 24h.01M37 24h.01" />
      {barre ? <path d="M7 43 41 5" strokeWidth={5} /> : null}
    </g>
  );
}

const ICONES_MODE: Record<ModeCommande, () => ReactNode> = {
  sur_place: TableDeuxChaises,
  emporter: SachetKraft,
  click_collect: SachetKraft,
  livraison: Scooter,
};

/** Ce qu'il faut savoir d'un coup d'œil : origine marketplace, mode, paiement. */
export function IconesCommande({
  mode,
  origine,
  statutPaiement,
}: {
  mode: ModeCommande;
  origine: OrigineCommandeEcran;
  statutPaiement: StatutPaiementEcran;
}) {
  const IconeMode = ICONES_MODE[mode];
  const payee = statutPaiement === "payee";
  return (
    <ul aria-label="Repères" className="flex gap-1.5">
      {origine === "marketplace" ? (
        <Pastille
          libelle="Market place"
          couleurIcone="text-orange-400"
          couleurTexte="text-orange-400"
        >
          <CaddieM />
        </Pastille>
      ) : null}
      <Pastille libelle={LIBELLES_MODE_ECRAN[mode]}>
        <IconeMode />
      </Pastille>
      <Pastille
        libelle={
          payee ? "Payé" : statutPaiement === "partiellement_payee" ? "Payé en partie" : "Non payé"
        }
        couleurIcone={payee ? "text-green-500" : "text-red-500"}
        couleurTexte={payee ? "text-white" : "text-orange-400"}
      >
        <Billet barre={!payee} />
      </Pastille>
    </ul>
  );
}
