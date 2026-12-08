import {
  encoderEpos,
  encoderEscPos,
  rendreDocument,
  type ContenuImpression,
} from "@restoeat/shared";
import { envoyerEpos, envoyerPartageWindows, envoyerTcp, type ImprimantePont } from "./transports";

export interface TravailReserve {
  id: string;
  imprimante_id: string;
  document: string;
  contenu: ContenuImpression;
  duplicata: boolean;
}

export interface Transports {
  tcp: typeof envoyerTcp;
  usb: typeof envoyerPartageWindows;
  epos: typeof envoyerEpos;
}

const TRANSPORTS: Transports = { tcp: envoyerTcp, usb: envoyerPartageWindows, epos: envoyerEpos };

/** Imprime un travail réservé ; lève une erreur lisible si l'imprimante ne répond pas. */
export async function imprimer(
  travail: TravailReserve,
  imprimante: ImprimantePont,
  transports: Transports = TRANSPORTS,
): Promise<void> {
  if (imprimante.langage !== "escpos") {
    throw new Error("Langage d'imprimante pas encore pris en charge (étiquettes : bloc B16)");
  }
  const blocs = rendreDocument(travail.contenu, {
    largeurMm: imprimante.largeur_mm,
    duplicata: travail.duplicata,
  });
  if (imprimante.connexion === "epos") {
    if (!imprimante.adresse_ip) throw new Error("Adresse de l'imprimante manquante");
    await transports.epos(imprimante.adresse_ip, encoderEpos(blocs, imprimante.largeur_mm));
    return;
  }
  const octets = encoderEscPos(blocs, imprimante.largeur_mm);
  if (imprimante.connexion === "usb") {
    if (!imprimante.nom_systeme) throw new Error("Nom de partage de l'imprimante manquant");
    await transports.usb(imprimante.nom_systeme, octets);
    return;
  }
  if (!imprimante.adresse_ip) throw new Error("Adresse de l'imprimante manquante");
  await transports.tcp(imprimante.adresse_ip, imprimante.port, octets);
}

/** Accès à la base dont le pont a besoin (remplaçable dans les tests). */
export interface Base {
  travaux(): Promise<{
    imprimantes: ImprimantePont[];
    travaux: { id: string; imprimante_id: string }[];
  }>;
  reserver(id: string): Promise<TravailReserve | null>;
  terminer(id: string, succes: boolean, erreur?: string): Promise<void>;
}

/**
 * Un tour de traitement : liste les travaux, réserve chacun (un seul Bridge le prend),
 * imprime, puis confirme. Les imprimantes d'une même file sont servies dans l'ordre.
 */
export async function traiterFile(
  base: Base,
  journal: (message: string) => void = () => undefined,
  transports?: Transports,
): Promise<number> {
  const { imprimantes, travaux } = await base.travaux();
  const parId = new Map(imprimantes.map((imprimante) => [imprimante.id, imprimante]));
  let imprimes = 0;
  // Une imprimante en panne n'est plus sollicitée pendant ce tour : ses travaux attendent.
  const enPanne = new Set<string>();
  for (const { id, imprimante_id } of travaux) {
    const imprimante = parId.get(imprimante_id);
    if (!imprimante || enPanne.has(imprimante_id)) continue;
    const travail = await base.reserver(id);
    if (!travail) continue;
    try {
      await imprimer(travail, imprimante, transports);
      await base.terminer(id, true);
      imprimes += 1;
      journal(`Imprimé : ${travail.document} sur ${imprimante.nom}`);
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : "Erreur inconnue";
      enPanne.add(imprimante_id);
      await base.terminer(id, false, message.slice(0, 300));
      journal(`Échec sur ${imprimante.nom} : ${message}`);
    }
  }
  return imprimes;
}
