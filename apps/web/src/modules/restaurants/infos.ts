import "server-only";
import { revalidatePath } from "next/cache";
import { deviseDuRestaurant, schemaInfosRestaurant } from "@restoeat/shared";
import {
  donneesFormulaire,
  erreurChamps,
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { journaliser, type EntreeJournal } from "@/lib/journal";
import { adresseIp } from "@/lib/requete";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { erreursLieu } from "@/modules/lieux/requetes";
import { restaurantParId, type RestaurantDetail } from "./requetes";

const CHAMPS = [
  "nom",
  "raisonSociale",
  "numeroEntreprise",
  "numeroTva",
  "adresse",
  "codePostal",
  "pays",
  "ville",
  "latitude",
  "longitude",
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
  const erreurs = await erreursLieu(infos, restaurant);
  if (Object.keys(erreurs).length > 0) return erreurChamps(erreurs, valeurs);

  // Le franc CFA exact (XOF ou XAF) suit le pays choisi.
  const devise = deviseDuRestaurant(infos.pays, monnaie);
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
      pays: infos.pays,
      ville: infos.ville,
      latitude: infos.latitude,
      longitude: infos.longitude,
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
