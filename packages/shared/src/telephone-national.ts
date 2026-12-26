import { INDICATIFS_PAYS, PAYS_PAR_DEFAUT } from "./schemas/inscription";

/** Nombre de chiffres d'un numéro national, pour les pays dont il est fixe. */
const CHIFFRES_PAR_PAYS: Record<string, number> = {
  SN: 9,
  CI: 10,
  CM: 9,
  TG: 8,
  ML: 8,
  BF: 8,
  BJ: 10,
  NE: 8,
};

export interface FormatTelephone {
  indicatif: string;
  minimum: number;
  maximum: number;
}

/** Format du numéro saisi sans indicatif dans ce pays ; un pays inconnu suit le pays par défaut. */
export function formatTelephone(pays: string): FormatTelephone {
  const connu = INDICATIFS_PAYS.find((p) => p.code === pays);
  const { code, indicatif } = connu ?? INDICATIFS_PAYS.find((p) => p.code === PAYS_PAR_DEFAUT)!;
  const chiffres = CHIFFRES_PAR_PAYS[code];
  return { indicatif, minimum: chiffres ?? 6, maximum: chiffres ?? 14 };
}

/** « 772542425 » : « 77 254 24 25 ». Un nombre impair de chiffres a un groupe de trois en deuxième. */
export function grouperTelephone(chiffres: string, total = chiffres.length): string {
  const tailles = [2, total % 2 === 1 ? 3 : 2];
  const groupes: string[] = [];
  for (let debut = 0; debut < chiffres.length;) {
    const taille = tailles[groupes.length] ?? 2;
    groupes.push(chiffres.slice(debut, debut + taille));
    debut += taille;
  }
  return groupes.join(" ");
}
