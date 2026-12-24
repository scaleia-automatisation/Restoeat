/** Nombre de restaurants par page dans la liste de la marketplace (4 rangées de 4 sur ordinateur). */
export const RESTAURANTS_PAR_PAGE = 16;

/** Paramètres de la liste conservés d'un lien à l'autre (filtres et page). */
export interface ParametresListe {
  q?: string;
  /** Code du pays (SN, CI…). */
  pays?: string;
  ville?: string;
  cuisine?: string;
  ouvert?: boolean;
  /** Code de la ville autour de laquelle trier (sn-dakar…), sans filtrer. */
  pres?: string;
  /** Position exacte du visiteur : elle passe avant la ville. */
  lat?: number;
  lng?: number;
  page?: number;
}

/** Lien vers /restaurants avec ces paramètres ; la page 1 et les valeurs vides sont omises. */
export function lienListe(parametres: ParametresListe): string {
  const recherche = new URLSearchParams();
  if (parametres.q) recherche.set("q", parametres.q);
  if (parametres.pays) recherche.set("pays", parametres.pays);
  if (parametres.ville) recherche.set("ville", parametres.ville);
  if (parametres.cuisine) recherche.set("cuisine", parametres.cuisine);
  if (parametres.ouvert) recherche.set("ouvert", "1");
  if (parametres.lat !== undefined && parametres.lng !== undefined) {
    recherche.set("lat", String(parametres.lat));
    recherche.set("lng", String(parametres.lng));
  } else if (parametres.pres) {
    recherche.set("pres", parametres.pres);
  }
  if (parametres.page && parametres.page > 1) recherche.set("page", String(parametres.page));
  const chaine = recherche.toString();
  return chaine ? `/restaurants?${chaine}` : "/restaurants";
}

/** Numéro de page demandé, ramené entre 1 et le nombre de pages. */
export function pageCourante(brute: string, total: number, parPage = RESTAURANTS_PAR_PAGE): number {
  const pages = nombreDePages(total, parPage);
  const numero = Number.parseInt(brute, 10);
  if (!Number.isFinite(numero) || numero < 1) return 1;
  return Math.min(numero, pages);
}

export function nombreDePages(total: number, parPage = RESTAURANTS_PAR_PAGE): number {
  return Math.max(1, Math.ceil(total / parPage));
}

/**
 * Numéros à afficher dans la pagination : toujours la première et la dernière page, la page
 * courante et ses voisines ; `null` marque un saut (« … »).
 */
export function numerosDePages(courante: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const gardes = new Set([1, pages, courante - 1, courante, courante + 1]);
  if (courante <= 3) [2, 3, 4].forEach((n) => gardes.add(n));
  if (courante >= pages - 2) [pages - 3, pages - 2, pages - 1].forEach((n) => gardes.add(n));
  const tries = [...gardes].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const resultat: (number | null)[] = [];
  tries.forEach((n, i) => {
    if (i > 0 && n - tries[i - 1]! > 1) resultat.push(null);
    resultat.push(n);
  });
  return resultat;
}
