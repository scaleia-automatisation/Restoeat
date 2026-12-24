"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LocateFixed, X } from "lucide-react";
import { Bouton } from "@/components/ui";
import { localiser } from "@/lib/localisation";
import { lienListe, type ParametresListe } from "@/modules/marketplace/pagination";

export interface GroupeVilles {
  pays: string;
  villes: { code: string; nom: string }[];
}

/**
 * Trie les restaurants du plus proche au plus loin, depuis la position exacte du visiteur (avec
 * son autorisation) ou depuis une ville. Les autres filtres sont conservés. La position ne sert
 * qu'à la recherche : elle n'est pas enregistrée.
 */
export function PlusProches({
  filtres = {},
  groupes,
  depart = "",
}: {
  filtres?: ParametresListe;
  groupes: GroupeVilles[];
  /** Point de départ du tri en cours (« Dakar », « votre position »), s'il y en a un. */
  depart?: string;
}) {
  const router = useRouter();
  const [recherche, setRecherche] = useState(false);
  const [navigation, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const parPosition = filtres.lat !== undefined && filtres.lng !== undefined;
  const sansProximite = {
    ...filtres,
    page: undefined,
    pres: undefined,
    lat: undefined,
    lng: undefined,
  };

  const aller = (proximite: Pick<ParametresListe, "pres" | "lat" | "lng">) =>
    demarrer(() => router.push(lienListe({ ...sansProximite, ...proximite })));

  async function depuisMaPosition() {
    setRecherche(true);
    setErreur(null);
    const position = await localiser({ precise: true });
    setRecherche(false);
    if (!position.ok) {
      setErreur(`${position.message} Vous pouvez aussi choisir votre ville.`);
      return;
    }
    // Quatre décimales : une dizaine de mètres.
    aller({
      lat: Number(position.latitude.toFixed(4)),
      lng: Number(position.longitude.toFixed(4)),
    });
  }

  return (
    <div role="group" aria-label="Restaurants les plus proches" className="flex flex-col gap-2">
      <p className="text-sm font-medium">Les plus proches de…</p>
      <div className="flex flex-wrap items-center gap-2">
        <Bouton
          variante={parPosition ? "principal" : "secondaire"}
          aria-pressed={parPosition}
          onClick={depuisMaPosition}
          enCours={recherche || navigation}
          className="flex-1 sm:flex-none"
        >
          <LocateFixed className="size-4" aria-hidden />
          Ma position
        </Bouton>
        <select
          key={filtres.pres ?? ""}
          aria-label="Ville de départ"
          defaultValue={parPosition ? "" : (filtres.pres ?? "")}
          onChange={(evenement) => aller({ pres: evenement.target.value || undefined })}
          className="h-11 min-w-0 flex-1 rounded-xl border border-bordure bg-surface px-3 text-base text-texte focus:border-marque focus:outline-none focus:ring-4 focus:ring-focus sm:max-w-64"
        >
          <option value="">Ma ville</option>
          {groupes.map((groupe) => (
            <optgroup key={groupe.pays} label={groupe.pays}>
              {groupe.villes.map((ville) => (
                <option key={ville.code} value={ville.code}>
                  {ville.nom}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      {depart ? (
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-texte-doux">
          {`Triés du plus proche au plus loin de ${depart}.`}
          <Link
            href={lienListe(sansProximite)}
            className="inline-flex min-h-8 items-center gap-1 text-marque hover:underline"
          >
            <X className="size-4" aria-hidden />
            Ne plus trier par distance
          </Link>
        </p>
      ) : null}
      {erreur ? (
        <p role="alert" className="text-sm text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
