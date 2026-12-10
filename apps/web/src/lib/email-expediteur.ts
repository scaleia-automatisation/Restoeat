/**
 * Règle unique pour l'expéditeur des e-mails (codes, liens, rapports…) : tous partent par
 * Resend depuis le domaine vérifié eatresto.com. L'adresse de test de Resend (resend.dev)
 * n'écrit qu'au propriétaire du compte : avec elle, les codes n'arrivent jamais.
 */
export const DOMAINE_EXPEDITEUR = "eatresto.com";

/** Adresse contenue dans « Nom <adresse> » ou donnée seule, en minuscules. */
export function adresseExpediteur(valeur: string): string {
  const nettoyee = valeur.trim().replace(/^["']|["']$/g, "");
  const entreChevrons = /<([^<>]+)>\s*$/.exec(nettoyee);
  return (entreChevrons?.[1] ?? nettoyee).trim().toLowerCase();
}

/** null si l'expéditeur est valable, sinon la raison (sans jamais citer de clé). */
export function verifierExpediteur(valeur: string | undefined): string | null {
  if (!valeur?.trim()) return "EMAIL_FROM est absente.";
  const adresse = adresseExpediteur(valeur);
  if (!/^[^@\s]+@[^@\s]+$/.test(adresse)) return "EMAIL_FROM n'est pas une adresse e-mail.";
  const domaine = adresse.split("@")[1];
  if (domaine !== DOMAINE_EXPEDITEUR) {
    return `EMAIL_FROM doit être une adresse @${DOMAINE_EXPEDITEUR} (domaine vérifié dans Resend), pas @${domaine}.`;
  }
  return null;
}
