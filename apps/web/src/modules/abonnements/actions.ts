"use server";

import { redirect } from "next/navigation";
import { lireEnvPublic } from "@/lib/env";
import { journaliser } from "@/lib/journal";
import { clientStripe, stripeConfigure } from "@/lib/stripe";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { mesPermissions, restaurantParId } from "@/modules/restaurants/requetes";
import { abonnementRestaurant, formules } from "./requetes";

/**
 * Paiement par carte (option de la décision D13) : ouvre une page de paiement Stripe en euros.
 * Le restaurant n'est prolongé qu'à la réception de la facture payée (webhook signé), jamais au retour.
 */
export async function payerParCarte(restaurantId: string, codeFormule: string): Promise<void> {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect("/connexion?suivant=/app");
  const [restaurant, permissions, abonnement, catalogue] = await Promise.all([
    restaurantParId(restaurantId),
    mesPermissions(restaurantId),
    abonnementRestaurant(restaurantId),
    formules(),
  ]);
  if (!restaurant || !permissions.includes("abonnement.gerer") || !abonnement) redirect("/app");
  const retour = `/app/${restaurant.slug}/abonnement`;
  const prix = catalogue
    .find((formule) => formule.code === codeFormule)
    ?.prix.find((ligne) => ligne.devise === "EUR" && ligne.stripePriceId);
  if (!stripeConfigure() || !prix?.stripePriceId) redirect(`${retour}?paiement=indisponible`);

  const { NEXT_PUBLIC_APP_URL } = lireEnvPublic();
  const session = await clientStripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: prix.stripePriceId, quantity: 1 }],
    client_reference_id: restaurantId,
    customer_email: utilisateur.email ?? undefined,
    locale: "fr",
    subscription_data: { metadata: { restaurant_id: restaurantId, formule: codeFormule } },
    metadata: { restaurant_id: restaurantId, formule: codeFormule },
    success_url: `${NEXT_PUBLIC_APP_URL}${retour}?paiement=en-cours`,
    cancel_url: `${NEXT_PUBLIC_APP_URL}${retour}?paiement=annule`,
  });
  await journaliser({
    action: "abonnement.paiement_carte_demande",
    acteurId: utilisateur.id,
    acteurType: "utilisateur",
    restaurantId,
    cibleTable: "abonnements",
    cibleId: abonnement.id,
    details: { formule: codeFormule },
  });
  if (!session.url) redirect(`${retour}?paiement=indisponible`);
  redirect(session.url);
}
