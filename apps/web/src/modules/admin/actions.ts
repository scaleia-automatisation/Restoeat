"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { schemaAccesSupport, schemaParametresPlateforme } from "@restoeat/shared";
import { superAdminVerifie } from "@/lib/auth/super-admin";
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
import { enregistrerInfosRestaurant } from "@/modules/restaurants/infos";

const REFUS = "Accès réservé au Super Admin avec double authentification.";

/** Ouvre un accès support (motif obligatoire, durée limitée) puis entre dans le restaurant. */
export async function ouvrirAccesSupport(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["motif", "mode", "duree"]);
  const analyse = schemaAccesSupport.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  if (!(await superAdminVerifie())) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);

  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("ouvrir_acces_support", {
    restaurant: restaurantId,
    motif_acces: analyse.data.motif,
    mode_acces: analyse.data.mode,
    duree_minutes: analyse.data.duree,
  });
  const { data: restaurant } = await supabase
    .from("restaurants")
    .select("slug")
    .eq("id", restaurantId)
    .maybeSingle();
  if (error || !restaurant) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Ouverture de l'accès impossible.", valeurs);
  }
  redirect(`/app/${restaurant.slug}`);
}

/** Met fin à un accès support (depuis l'administration ou le bandeau de l'espace restaurant). */
export async function fermerAccesSupport(accesId: string, retour: string): Promise<void> {
  if (await superAdminVerifie()) {
    const supabase = await creerClientServeur();
    await supabase.rpc("fermer_acces_support", { acces: accesId });
  }
  revalidatePath("/admin", "layout");
  redirect(retour.startsWith("/admin") ? retour : "/admin/restaurants");
}

/** Le Super Admin modifie les informations d'un restaurant (journalisé). */
export async function modifierRestaurantAdmin(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const administrateur = await superAdminVerifie();
  if (!administrateur) return erreurSimple("ACCES_REFUSE", REFUS);
  return enregistrerInfosRestaurant({
    restaurantId,
    formData,
    autoriser: async () => ({
      acteurId: administrateur.id,
      acteurType: "super_admin",
      accesSupportId: null,
    }),
    cheminsARevalider: (restaurant) => [
      `/admin/restaurants/${restaurant.id}`,
      `/app/${restaurant.slug}`,
    ],
  });
}

export async function enregistrerParametresPlateforme(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, [
    "contactNom",
    "contactEmail",
    "contactTelephone",
    "delaiGraceJours",
  ]);
  const analyse = schemaParametresPlateforme.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const administrateur = await superAdminVerifie();
  if (!administrateur) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);

  const supabase = await creerClientServeur();
  const mises = [
    {
      cle: "contact_support",
      valeur: {
        nom: analyse.data.contactNom,
        email: analyse.data.contactEmail,
        telephone: analyse.data.contactTelephone,
      },
    },
    { cle: "delai_grace_jours", valeur: analyse.data.delaiGraceJours },
  ];
  for (const { cle, valeur } of mises) {
    const { data, error } = await supabase
      .from("parametres_plateforme")
      .update({ valeur, maj_par: administrateur.id })
      .eq("cle", cle)
      .select("cle");
    if (error || !data?.length) {
      return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
    }
  }

  await journaliser({
    action: "plateforme.parametres_modifies",
    acteurId: administrateur.id,
    acteurType: "super_admin",
    cibleTable: "parametres_plateforme",
    details: { cles: mises.map((mise) => mise.cle) },
    adresseIp: await adresseIp(),
  });
  revalidatePath("/admin/parametres");
  return { ok: true, message: "Paramètres enregistrés.", valeurs };
}
