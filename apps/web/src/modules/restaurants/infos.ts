import "server-only";
import { revalidatePath } from "next/cache";
import { deviseDuRestaurant, schemaInfosRestaurant } from "@restoeat/shared";
import {
  donneesFormulaire,
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { journaliser, type EntreeJournal } from "@/lib/journal";
import { adresseIp } from "@/lib/requete";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { restaurantParId, type RestaurantDetail } from "./requetes";

const CHAMPS = [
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
  "fuseauHoraire",
  "heureDebutJournee",
] as const;

export interface ActeurModification {
  acteurId: string;
  acteurType: EntreeJournal["acteurType"];
  accesSupportId: string | null;
}

/**
 * Enregistre les informations d'un restaurant, depuis l'espace restaurant ou l'administration.
 * `autoriser` renvoie l'auteur de la modification, ou null s'il n'en a pas le droit.
 * La base applique de toute façon ses propres règles (RLS et droits par colonne).
 */
export async function enregistrerInfosRestaurant({
  restaurantId,
  formData,
  autoriser,
  cheminsARevalider,
}: {
  restaurantId: string;
  formData: FormData;
  autoriser: (restaurant: RestaurantDetail) => Promise<ActeurModification | null>;
  cheminsARevalider: (restaurant: RestaurantDetail) => string[];
}): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, CHAMPS);
  const analyse = schemaInfosRestaurant.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);

  const restaurant = await restaurantParId(restaurantId);
  const acteur = restaurant ? await autoriser(restaurant) : null;
  if (!restaurant || !acteur) {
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
      fuseau_horaire: infos.fuseauHoraire,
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
    ...acteur,
    restaurantId,
    organisationId: restaurant.organisationId,
    cibleTable: "restaurants",
    cibleId: restaurantId,
    details: {
      champs_modifies: CHAMPS.filter((champ) =>
        champ === "monnaie" ? restaurant.devise !== devise : restaurant[champ] !== infos[champ],
      ),
      ...(restaurant.devise !== devise
        ? { devise: { avant: restaurant.devise, apres: devise } }
        : {}),
    },
    adresseIp: await adresseIp(),
  });

  for (const chemin of cheminsARevalider(restaurant)) revalidatePath(chemin, "layout");
  return { ok: true, message: "Informations enregistrées.", valeurs };
}
