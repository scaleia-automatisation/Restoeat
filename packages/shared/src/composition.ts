/**
 * Composition d'une ligne de commande (R5.5, R5.6) : vérification des choix et calcul du prix.
 * Le même calcul sert à l'affichage ; le serveur le refait toujours avant d'enregistrer.
 */

export interface ChoixDisponible {
  id: string;
  nom: string;
  prixSupplement: number;
  quantiteMax: number;
  actif: boolean;
}

export interface EtapeDisponible {
  id: string;
  titre: string;
  obligatoire: boolean;
  choixMin: number;
  /** null : sans limite. */
  choixMax: number | null;
  choix: ChoixDisponible[];
}

export interface ChoixSelectionne {
  choixId: string;
  quantite: number;
}

export interface ProblemeComposition {
  etapeId: string | null;
  message: string;
}

/** Vérifie une sélection : choix connus et actifs, quantités, minimum et maximum par étape. */
export function verifierSelection(
  etapes: readonly EtapeDisponible[],
  selection: readonly ChoixSelectionne[],
): ProblemeComposition[] {
  const problemes: ProblemeComposition[] = [];
  const parChoix = new Map<string, { etape: EtapeDisponible; choix: ChoixDisponible }>();
  for (const etape of etapes) {
    for (const choix of etape.choix) parChoix.set(choix.id, { etape, choix });
  }
  const totalParEtape = new Map<string, number>();
  const vus = new Set<string>();
  for (const { choixId, quantite } of selection) {
    const trouve = parChoix.get(choixId);
    if (!trouve) {
      problemes.push({ etapeId: null, message: "Un choix n'existe plus." });
      continue;
    }
    if (vus.has(choixId)) {
      problemes.push({
        etapeId: trouve.etape.id,
        message: `« ${trouve.choix.nom} » est en double.`,
      });
      continue;
    }
    vus.add(choixId);
    if (!trouve.choix.actif) {
      problemes.push({
        etapeId: trouve.etape.id,
        message: `« ${trouve.choix.nom} » n'est pas disponible.`,
      });
    }
    if (!Number.isInteger(quantite) || quantite < 1 || quantite > trouve.choix.quantiteMax) {
      problemes.push({
        etapeId: trouve.etape.id,
        message: `« ${trouve.choix.nom} » : ${trouve.choix.quantiteMax} au maximum.`,
      });
    }
    totalParEtape.set(
      trouve.etape.id,
      (totalParEtape.get(trouve.etape.id) ?? 0) + Math.max(quantite, 0),
    );
  }
  for (const etape of etapes) {
    const total = totalParEtape.get(etape.id) ?? 0;
    const minimum = Math.max(etape.choixMin, etape.obligatoire ? 1 : 0);
    if (total < minimum) {
      problemes.push({
        etapeId: etape.id,
        message:
          minimum === 1
            ? `« ${etape.titre} » : faites un choix.`
            : `« ${etape.titre} » : ${minimum} choix au minimum.`,
      });
    }
    if (etape.choixMax !== null && total > etape.choixMax) {
      problemes.push({
        etapeId: etape.id,
        message: `« ${etape.titre} » : ${etape.choixMax} choix au maximum.`,
      });
    }
  }
  return problemes;
}

/** Prix unitaire = prix du produit (ou de la variante) + suppléments × quantités (R5.6). */
export function prixUnitaire(
  prixBase: number,
  prixVariante: number | null,
  etapes: readonly EtapeDisponible[],
  selection: readonly ChoixSelectionne[],
): number {
  const prixChoix = new Map<string, number>();
  for (const etape of etapes) {
    for (const choix of etape.choix) prixChoix.set(choix.id, choix.prixSupplement);
  }
  let total = prixVariante ?? prixBase;
  for (const { choixId, quantite } of selection) {
    total += (prixChoix.get(choixId) ?? 0) * quantite;
  }
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("Prix invalide");
  return total;
}
