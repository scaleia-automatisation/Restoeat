import type { CodeLangue } from "./langues";
import { TEXTES, type Textes } from "./textes";

type Refus = Textes["refus"];

/** Messages français de la base et des contrôles, reconnus pour être dits dans une autre langue. */
const REGLES: readonly [RegExp, (refus: Refus, trouve: RegExpMatchArray) => string][] = [
  [/^« (.+) » : faites un choix/, (r, [, nom]) => r.faitesUnChoix(nom!)],
  [/^« (.+) » : (\d+) (?:choix )?au minimum/, (r, [, nom, n]) => r.minimum(nom!, n!)],
  [/^« (.+) » : (\d+) (?:choix )?au maximum/, (r, [, nom, n]) => r.maximum(nom!, n!)],
  [/^« (.+) » n'est pas disponible/, (r, [, nom]) => r.indisponible(nom!)],
  [/^Connexion perdue/, (r) => r.connexion],
  [/^Commande non envoyée/, (r) => r.commandeNonEnvoyee],
  [/^La borne est momentanément fermée/, (r) => r.borneFermee],
  [/^Le restaurant est fermé/, (r) => r.restaurantFerme],
  [/^Trop de commandes en attente/, (r) => r.tropDeCommandes],
  [/^Le paiement par carte n'est pas disponible/, (r) => r.carteIndisponible],
  [/numéro de téléphone valide/, (r) => r.telephone],
  [/^La commande est vide/, (r) => r.commandeVide],
  [/^Code promo inconnu/, (r) => r.promoInconnu],
  [/^Ce code promo n'est plus valable/, (r) => r.promoExpire],
  [/^Ce code promo n'est pas encore valable/, (r) => r.promoFutur],
  [/^Trop de codes essayés/, (r) => r.promoTropEssais],
  [/^Le code promo a 4 chiffres/, (r) => r.promoChiffres],
  [/^Vérification impossible/, (r) => r.promoVerification],
  [
    /^(?:Produit|Choix|Variante|Article|Ingrédient)\S* .*(?:disponible|rupture)|plus à la carte|n'existe plus/i,
    (r) => r.produitIndisponible,
  ],
];

/** Dit un message dans la langue du client ; un message inconnu l'envoie au comptoir. */
export function traduireMessage(message: string, langue: CodeLangue): string {
  if (langue === "fr") return message;
  const { refus } = TEXTES[langue];
  for (const [motif, dire] of REGLES) {
    const trouve = message.match(motif);
    if (trouve) return dire(refus, trouve);
  }
  return refus.generique;
}
