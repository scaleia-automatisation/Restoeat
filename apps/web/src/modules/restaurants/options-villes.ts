/**
 * Options de la liste « Ville » pour un pays. Une ville déjà enregistrée mais absente de la liste
 * (saisie à la main autrefois) reste proposée : elle n'est jamais perdue.
 */
export function optionsVilles(
  villes: readonly string[] | undefined,
  pays: string,
  enregistree = "",
): { valeur: string; libelle: string }[] {
  const liste = villes ?? [];
  return [
    { valeur: "", libelle: pays ? "Choisissez une ville" : "Choisissez d'abord un pays" },
    ...(enregistree && !liste.includes(enregistree)
      ? [{ valeur: enregistree, libelle: enregistree }]
      : []),
    ...liste.map((ville) => ({ valeur: ville, libelle: ville })),
  ];
}
