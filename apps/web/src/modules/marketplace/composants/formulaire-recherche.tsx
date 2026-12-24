import { Search } from "lucide-react";
import { Bouton } from "@/components/ui";
import type { PaysPresent } from "@/modules/marketplace/lieux";
import type { ParametresListe } from "@/modules/marketplace/pagination";
import { ChoixLieu } from "./choix-lieu";

/** Recherche par nom ou cuisine, par pays et par ville : formulaire GET, partageable par lien. */
export function FormulaireRecherche({
  filtres = {},
  pays,
}: {
  filtres?: ParametresListe;
  /** Pays présents sur la marketplace, avec leurs villes. */
  pays: PaysPresent[];
}) {
  // Déjà choisis ailleurs sur la page (puce de cuisine, proximité) : gardés à la recherche.
  const conserves = Object.entries({
    cuisine: filtres.cuisine,
    pres: filtres.pres,
    lat: filtres.lat,
    lng: filtres.lng,
  }).filter(([, valeur]) => valeur !== undefined && valeur !== "");
  return (
    <form
      action="/restaurants"
      method="get"
      role="search"
      aria-label="Rechercher un restaurant"
      className="flex flex-wrap items-end gap-3"
    >
      <label className="flex min-w-48 flex-1 flex-col gap-1.5 text-sm font-medium">
        Restaurant ou cuisine
        <input
          name="q"
          defaultValue={filtres.q}
          placeholder="Thiéboudienne, pizza, grillades…"
          className="h-11 rounded-xl border border-bordure bg-surface px-3.5 text-base font-normal"
        />
      </label>
      <ChoixLieu
        key={`${filtres.pays ?? ""}-${filtres.ville ?? ""}`}
        pays={pays}
        paysChoisi={filtres.pays}
        villeChoisie={filtres.ville}
      />
      {conserves.map(([nom, valeur]) => (
        <input key={nom} type="hidden" name={nom} value={valeur} />
      ))}
      <label className="flex h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="ouvert"
          value="1"
          defaultChecked={filtres.ouvert}
          className="size-4"
        />
        Ouvert maintenant
      </label>
      <Bouton type="submit" className="flex-1 sm:flex-none">
        <Search className="size-4" aria-hidden />
        Rechercher
      </Bouton>
    </form>
  );
}
