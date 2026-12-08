"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  deviseDuRestaurant,
  paysParCode,
  schemaCreationRestaurant,
  schemaInfosRestaurant,
} from "@restoeat/shared";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import {
  donneesFormulaire,
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { journaliser } from "@/lib/journal";
import { adresseIp } from "@/lib/requete";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { mesPermissions, restaurantParId } from "./requetes";

export async function creerRestaurant(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom", "ville", "pays", "monnaie"]);
  const analyse = schemaCreationRestaurant.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);

  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect("/connexion?suivant=/app");

  // Le fuseau découle du pays ; la devise de la monnaie choisie (le franc CFA exact selon le pays).
  const pays = paysParCode(analyse.data.pays)!;
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("creer_restaurant", {
    nom_restaurant: analyse.data.nom,
    ville_restaurant: analyse.data.ville,
    pays_restaurant: pays.code,
    devise_restaurant: deviseDuRestaurant(pays.code, analyse.data.monnaie),
    fuseau_restaurant: pays.fuseau,
  });

  const cree = (data as { id_restaurant: string; slug_restaurant: string }[] | null)?.[0];
  if (error || !cree) {
    if (error?.message.includes("Nombre maximal")) {
      return erreurSimple(
        "LIMITE_ATTEINTE",
        "Vous avez atteint le nombre maximal de restaurants. Contactez le support Restoeat.",
        valeurs,
      );
    }
    if (error?.message.includes("compte professionnel")) {
      return erreurSimple(
        "ACCES_REFUSE",
        "Ce type de compte ne peut pas créer de restaurant.",
        valeurs,
      );
    }
    return erreurSimple("SERVICE_INDISPONIBLE", "Création impossible. Réessayez.", valeurs);
  }

  revalidatePath("/app");
  redirect(`/app/${cree.slug_restaurant}`);
}

export async function modifierInfosRestaurant(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const champs = [
    "nom",
    "raisonSociale",
    "numeroEntreprise",
    "numeroTva",
    "adresse",
    "codePostal",
    "ville",
    "telephone",
    "emailContact",
    "monnaie",
    "heureDebutJournee",
  ] as const;
  const valeurs = valeursSaisies(formData, champs);
  const analyse = schemaInfosRestaurant.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);

  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect("/connexion?suivant=/app");

  // Contrôle d'interface ; la base applique la même règle (RLS + droits par colonne).
  const [restaurant, permissions] = await Promise.all([
    restaurantParId(restaurantId),
    mesPermissions(restaurantId),
  ]);
  if (!restaurant || !permissions.includes("parametres.modifier")) {
    return erreurSimple("ACCES_REFUSE", "Vous n'avez pas le droit de modifier ce restaurant.");
  }

  const { monnaie, ...infos } = analyse.data;
  const devise = deviseDuRestaurant(restaurant.pays, monnaie);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("restaurants")
    .update({
      nom: infos.nom,
      raison_sociale: infos.raisonSociale,
      numero_entreprise: infos.numeroEntreprise,
      numero_tva: infos.numeroTva,
      adresse: infos.adresse,
      code_postal: infos.codePostal,
      ville: infos.ville,
      telephone: infos.telephone,
      email_contact: infos.emailContact,
      heure_debut_journee: infos.heureDebutJournee,
      devise,
    })
    .eq("id", restaurantId)
    .select("id");
  if (error || !data?.length) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
  }

  await journaliser({
    action: "restaurant.informations_modifiees",
    acteurId: utilisateur.id,
    acteurType: "utilisateur",
    restaurantId,
    organisationId: restaurant.organisationId,
    cibleTable: "restaurants",
    cibleId: restaurantId,
    details: {
      champs_modifies: champs.filter((champ) =>
        champ === "monnaie" ? restaurant.devise !== devise : restaurant[champ] !== infos[champ],
      ),
      ...(restaurant.devise !== devise
        ? { devise: { avant: restaurant.devise, apres: devise } }
        : {}),
    },
    adresseIp: await adresseIp(),
  });

  revalidatePath(`/app/${restaurant.slug}`, "layout");
  return { ok: true, message: "Informations enregistrées.", valeurs };
}
