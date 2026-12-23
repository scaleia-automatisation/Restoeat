/**
 * Composition d'une ligne de commande (R5.5, R5.6) : vérification des choix et calcul du prix.
 * Le même calcul sert à l'affichage ; le serveur le refait toujours avant d'enregistrer.
 */

export interface ChoixDisponible {
  id: string;
  nom: string;
  /** PRIX : prix ajouté quand l'article est choisi, pour la quantité incluse. */
  prixSupplement: number;
  quantiteMax: number;
  /** QTE : quantité servie dès que l'article est choisi (1 par défaut). */
  quantiteIncluse?: number;
  /** PRIX SUPPLÉMENT : prix de chaque unité facturée en plus ; null : prixSupplement × quantité. */
  prixQuantiteSup?: number | null;
  /** QTE AJOUT SUP : quantité totale à partir de laquelle PRIX SUPPLÉMENT s'ajoute. */
  seuilSupplement?: number | null;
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

/** Montant ajouté au prix du produit pour cette quantité (même calcul que prive.prix_choix en base). */
export function prixChoix(choix: Omit<ChoixDisponible, "id" | "nom" | "actif">, quantite: number) {
  if (choix.prixQuantiteSup === null || choix.prixQuantiteSup === undefined) {
    return choix.prixSupplement * quantite;
  }
  const seuil = choix.seuilSupplement ?? (choix.quantiteIncluse ?? 1) + 1;
  return choix.prixSupplement + choix.prixQuantiteSup * Math.max(0, quantite - seuil + 1);
}

/** Ce qu'un choix compte dans le minimum et le maximum de l'étape : ses suppléments ne comptent pas. */
export function quantiteComptee(choix: ChoixDisponible, quantite: number): number {
  return choix.prixQuantiteSup === null || choix.prixQuantiteSup === undefined ? quantite : 1;
}

/** Nombre d'articles à choisir au minimum dans une étape. */
export function minimumEtape(etape: Pick<EtapeDisponible, "choixMin" | "obligatoire">): number {
  return Math.max(etape.choixMin, etape.obligatoire ? 1 : 0);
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
    const incluse = trouve.choix.quantiteIncluse ?? 1;
    if (quantite < incluse && incluse > 1) {
      problemes.push({
        etapeId: trouve.etape.id,
        message: `« ${trouve.choix.nom} » : ${incluse} au minimum.`,
      });
    } else if (!Number.isInteger(quantite) || quantite < 1 || quantite > trouve.choix.quantiteMax) {
      problemes.push({
        etapeId: trouve.etape.id,
        message: `« ${trouve.choix.nom} » : ${trouve.choix.quantiteMax} au maximum.`,
      });
    }
    totalParEtape.set(
      trouve.etape.id,
      (totalParEtape.get(trouve.etape.id) ?? 0) +
        quantiteComptee(trouve.choix, Math.max(quantite, 0)),
    );
  }
  for (const etape of etapes) {
    const total = totalParEtape.get(etape.id) ?? 0;
    const minimum = minimumEtape(etape);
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

/** Prix unitaire = prix du produit (ou de la variante) + montant de chaque choix (R5.6, R5.11). */
export function prixUnitaire(
  prixBase: number,
  prixVariante: number | null,
  etapes: readonly EtapeDisponible[],
  selection: readonly ChoixSelectionne[],
): number {
  const parId = new Map(etapes.flatMap((etape) => etape.choix.map((choix) => [choix.id, choix])));
  let total = prixVariante ?? prixBase;
  for (const { choixId, quantite } of selection) {
    const choix = parId.get(choixId);
    if (choix) total += prixChoix(choix, quantite);
  }
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("Prix invalide");
  return total;
}
