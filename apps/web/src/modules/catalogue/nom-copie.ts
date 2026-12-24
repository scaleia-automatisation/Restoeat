const LONGUEUR_MAX = 80;

/** Nom libre pour une copie : « Viandes (copie) », puis « Viandes (copie 2) »… */
export function nomCopie(nom: string, existants: readonly string[]): string {
  const pris = new Set(existants.map((existant) => existant.trim().toLowerCase()));
  // Copier une copie ne cumule pas les « (copie) ».
  const base = nom.replace(/ \(copie(?: \d+)?\)$/, "");
  for (let rang = 1; ; rang += 1) {
    const suffixe = rang === 1 ? " (copie)" : ` (copie ${rang})`;
    const candidat = base.slice(0, LONGUEUR_MAX - suffixe.length).trimEnd() + suffixe;
    if (!pris.has(candidat.toLowerCase())) return candidat;
  }
}
