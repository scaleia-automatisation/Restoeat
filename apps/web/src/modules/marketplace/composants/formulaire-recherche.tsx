import { Search } from "lucide-react";
import { Bouton } from "@/components/ui";

/** Recherche par nom ou cuisine et par ville : formulaire GET, partageable par lien. */
export function FormulaireRecherche({
  recherche = "",
  ville = "",
  cuisine = "",
  ouverts = false,
  villes = [],
}: {
  recherche?: string;
  ville?: string;
  cuisine?: string;
  ouverts?: boolean;
  villes?: string[];
}) {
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
          defaultValue={recherche}
          placeholder="Thiéboudienne, pizza, grillades…"
          className="h-11 rounded-xl border border-bordure bg-surface px-3.5 text-base font-normal"
        />
      </label>
      <label className="flex min-w-40 flex-1 flex-col gap-1.5 text-sm font-medium sm:flex-none">
        Ville
        <input
          name="ville"
          defaultValue={ville}
          list="villes-marketplace"
          placeholder="Dakar, Abidjan…"
          className="h-11 rounded-xl border border-bordure bg-surface px-3.5 text-base font-normal"
        />
        <datalist id="villes-marketplace">
          {villes.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      </label>
      {cuisine ? <input type="hidden" name="cuisine" value={cuisine} /> : null}
      <label className="flex h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="ouvert"
          value="1"
          defaultChecked={ouverts}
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
