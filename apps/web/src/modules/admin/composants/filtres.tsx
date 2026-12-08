import { Bouton, Champ, Selection } from "@/components/ui";

/** Formulaire de recherche en GET : l'adresse garde les filtres (partageable, retour arrière). */
export function Filtres({
  recherche,
  libelleRecherche,
  statut,
  optionsStatut,
}: {
  recherche?: string;
  libelleRecherche: string;
  statut?: string;
  optionsStatut?: readonly { valeur: string; libelle: string }[];
}) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-3" role="search">
      <div className="min-w-56 flex-1">
        <Champ libelle={libelleRecherche} name="q" type="search" defaultValue={recherche ?? ""} />
      </div>
      {optionsStatut ? (
        <div className="min-w-48">
          <Selection
            libelle="Statut"
            name="statut"
            options={optionsStatut}
            defaultValue={statut ?? ""}
          />
        </div>
      ) : null}
      <Bouton type="submit" variante="secondaire">
        Rechercher
      </Bouton>
    </form>
  );
}
