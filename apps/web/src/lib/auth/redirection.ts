/**
 * Où envoyer une session dont le code de double authentification n'a pas été saisi.
 * Seule l'administration (Super Admin) exige le code : ailleurs (espace restaurant, compte…),
 * une connexion inachevée ne compte pas, on affiche simplement la page de connexion.
 */
export function redirectionConnexionInachevee(cheminRetour: string): string {
  const suivant = encodeURIComponent(cheminRetour);
  const administration = cheminRetour === "/admin" || cheminRetour.startsWith("/admin/");
  return administration
    ? `/connexion/double-authentification?suivant=${suivant}`
    : `/connexion?suivant=${suivant}`;
}
