"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { deviseDuRestaurant, paysParCode, schemaCreationRestaurant } from "@restoeat/shared";
import { estSuperAdmin, obtenirUtilisateur } from "@/lib/auth/utilisateur";
import {
  donneesFormulaire,
  erreurChamps,
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { erreursLieu } from "@/modules/lieux/requetes";
import { enregistrerInfosRestaurant } from "./infos";
import { mesPermissions, monAccesSupport } from "./requetes";

export async function creerRestaurant(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom", "ville", "pays", "monnaie", "formule"]);
  const analyse = schemaCreationRestaurant.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);

  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect("/connexion?suivant=/app");

  const erreurs = await erreursLieu(analyse.data);
  if (Object.keys(erreurs).length > 0) return erreurChamps(erreurs, valeurs);

  // Le fuseau découle du pays ; la devise de la monnaie choisie (le franc CFA exact selon le pays).
  const pays = paysParCode(analyse.data.pays)!;
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("creer_restaurant", {
    nom_restaurant: analyse.data.nom,
    ville_restaurant: analyse.data.ville,
    pays_restaurant: pays.code,
    devise_restaurant: deviseDuRestaurant(pays.code, analyse.data.monnaie),
    fuseau_restaurant: pays.fuseau,
    code_formule: analyse.data.formule,
  });

  const cree = (data as { id_restaurant: string; slug_restaurant: string }[] | null)?.[0];
  if (error || !cree) {
    if (error?.message.includes("Nombre maximal")) {
      return erreurSimple(
        "LIMITE_ATTEINTE",
        "Vous avez atteint le nombre maximal de restaurants. Contactez le support Eatresto.",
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
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect("/connexion?suivant=/app");

  return enregistrerInfosRestaurant({
    restaurantId,
    formData,
    autoriser: async () => {
      const permissions = await mesPermissions(restaurantId);
      if (!permissions.includes("parametres.modifier")) return null;
      // Un Super Admin en accès support est journalisé comme tel, avec la référence de l'accès.
      const support = estSuperAdmin(utilisateur) ? await monAccesSupport(restaurantId) : null;
      return {
        acteurId: utilisateur.id,
        acteurType: support ? "support" : "utilisateur",
        accesSupportId: support?.id ?? null,
      };
    },
    cheminsARevalider: (restaurant) => [`/app/${restaurant.slug}`],
  });
}
