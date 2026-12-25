import "server-only";
import { creerClientServeur } from "@/lib/supabase/serveur";

export type CibleRupture = "produit" | "variante" | "choix" | "ingredient";

export interface RuptureActive {
  id: string;
  cibleType: CibleRupture;
  cibleId: string;
  nom: string;
  motif: string;
  fin: string | null;
}

export interface ElementIndisponible {
  cibleType: CibleRupture;
  cibleId: string;
  motif: string;
  fin: string | null;
}

export interface GroupeCibles {
  libelle: string;
  options: { valeur: string; libelle: string }[];
}

/** Noms lisibles de tout ce qui peut être mis en rupture. */
async function nomsCibles(restaurantId: string) {
  const supabase = await creerClientServeur();
  const [{ data: produits }, { data: variantes }, { data: choix }, { data: ingredients }] =
    await Promise.all([
      supabase
        .from("produits")
        .select("id, nom")
        .eq("restaurant_id", restaurantId)
        .is("archive_le", null)
        .order("nom"),
      supabase
        .from("variantes_produits")
        .select("id, nom, produits(nom)")
        .eq("restaurant_id", restaurantId)
        .order("nom"),
      supabase
        .from("choix_composition")
        .select("id, nom, ingredient_id, etapes_composition(titre, produits(nom))")
        .eq("restaurant_id", restaurantId)
        .order("nom"),
      supabase
        .from("ingredients")
        .select("id, nom")
        .eq("restaurant_id", restaurantId)
        .is("archive_le", null)
        .order("nom"),
    ]);
  const noms = new Map<string, string>();
  const groupes: Record<CibleRupture, { valeur: string; libelle: string }[]> = {
    produit: [],
    variante: [],
    choix: [],
    ingredient: [],
  };
  for (const produit of produits ?? []) {
    noms.set(produit.id, produit.nom);
    groupes.produit.push({ valeur: `produit:${produit.id}`, libelle: produit.nom });
  }
  for (const variante of variantes ?? []) {
    const parent = (variante.produits as unknown as { nom: string } | null)?.nom ?? "";
    const libelle = `${parent} · ${variante.nom}`;
    noms.set(variante.id, libelle);
    groupes.variante.push({ valeur: `variante:${variante.id}`, libelle });
  }
  for (const ligne of choix ?? []) {
    const etape = ligne.etapes_composition as unknown as {
      titre: string;
      produits: { nom: string } | null;
    } | null;
    const libelle = `${etape?.produits?.nom ?? ""} · ${etape?.titre ?? ""} · ${ligne.nom}`;
    noms.set(ligne.id, libelle);
    // La rupture d'un article se déclare une fois, sur l'article, pour tous les produits.
    if (!ligne.ingredient_id) groupes.choix.push({ valeur: `choix:${ligne.id}`, libelle });
  }
  for (const ingredient of ingredients ?? []) {
    noms.set(ingredient.id, ingredient.nom);
    groupes.ingredient.push({ valeur: `ingredient:${ingredient.id}`, libelle: ingredient.nom });
  }
  return { noms, groupes };
}

export async function etatRuptures(restaurantId: string, avance: boolean) {
  const supabase = await creerClientServeur();
  const maintenant = new Date().toISOString();
  const [{ noms, groupes }, { data: ruptures }, { data: indisponibles }] = await Promise.all([
    nomsCibles(restaurantId),
    supabase
      .from("ruptures_stock")
      .select("id, cible_type, cible_id, motif, fin")
      .eq("restaurant_id", restaurantId)
      .is("levee_le", null)
      .or(`fin.is.null,fin.gt.${maintenant}`)
      .order("debut", { ascending: false }),
    supabase.rpc("elements_indisponibles", { restaurant: restaurantId }),
  ]);
  const actives: RuptureActive[] = (ruptures ?? []).map((rupture) => ({
    id: rupture.id,
    cibleType: rupture.cible_type,
    cibleId: rupture.cible_id,
    nom: noms.get(rupture.cible_id) ?? "Élément supprimé",
    motif: rupture.motif,
    fin: rupture.fin,
  }));
  const directes = new Set(actives.map((rupture) => rupture.cibleId));
  // Ce qui est indisponible par effet de bord (ingrédient, menu, horaires de vente).
  const consequences = (
    (indisponibles ?? []) as {
      cible_type: CibleRupture;
      cible_id: string;
      motif: string;
      fin: string | null;
    }[]
  )
    .filter((element) => !directes.has(element.cible_id))
    .map((element) => ({
      cibleType: element.cible_type,
      cibleId: element.cible_id,
      nom: noms.get(element.cible_id) ?? "",
      motif: element.motif,
      fin: element.fin,
    }));
  const options: GroupeCibles[] = [
    { libelle: "Produits", options: groupes.produit },
    ...(avance
      ? [
          { libelle: "Variantes", options: groupes.variante },
          { libelle: "Choix de composition", options: groupes.choix },
          { libelle: "Articles", options: groupes.ingredient },
        ]
      : []),
  ].filter((groupe) => groupe.options.length > 0);
  return { actives, consequences, options };
}

export interface PlageHoraire {
  id: string;
  mode: string;
  jour: number;
  ouverture: string;
  fermeture: string;
}

export async function horairesRestaurant(restaurantId: string) {
  const supabase = await creerClientServeur();
  const maintenant = new Date().toISOString();
  const [{ data: plages }, { data: fermetures }, { data: parametres }, ...ouverts] =
    await Promise.all([
      supabase
        .from("horaires_restaurants")
        .select("id, mode, jour_semaine, heure_ouverture, heure_fermeture")
        .eq("restaurant_id", restaurantId)
        .order("jour_semaine")
        .order("heure_ouverture"),
      supabase
        .from("fermetures_exceptionnelles")
        .select("id, type, debut, fin, motif")
        .eq("restaurant_id", restaurantId)
        .gt("fin", maintenant)
        .order("debut"),
      supabase
        .from("parametres_restaurants")
        .select("commandes_en_ligne_fermees_jusqu_a")
        .eq("restaurant_id", restaurantId)
        .maybeSingle(),
      ...(["sur_place", "emporter", "click_collect", "livraison"] as const).map((mode) =>
        supabase.rpc("restaurant_ouvert", { restaurant: restaurantId, mode_service: mode }),
      ),
    ]);
  const fermeesJusquA = parametres?.commandes_en_ligne_fermees_jusqu_a as string | null;
  return {
    // « À emporter » : la même plage en caisse et en ligne ne s'affiche qu'une fois (R8.2).
    plages: (plages ?? [])
      .map((plage): PlageHoraire => ({
        id: plage.id,
        mode: plage.mode === "click_collect" ? "emporter" : plage.mode,
        jour: plage.jour_semaine,
        ouverture: (plage.heure_ouverture as string).slice(0, 5),
        fermeture: (plage.heure_fermeture as string).slice(0, 5),
      }))
      .filter(
        (plage, rang, toutes) =>
          toutes.findIndex(
            (autre) =>
              autre.mode === plage.mode &&
              autre.jour === plage.jour &&
              autre.ouverture === plage.ouverture &&
              autre.fermeture === plage.fermeture,
          ) === rang,
      ),
    fermetures: (fermetures ?? []).map((fermeture) => ({
      id: fermeture.id as string,
      type: fermeture.type as "exceptionnelle" | "ferie" | "vacances",
      debut: fermeture.debut as string,
      fin: fermeture.fin as string,
      motif: fermeture.motif as string | null,
    })),
    commandesEnLigneFermeesJusquA:
      fermeesJusquA && new Date(fermeesJusquA) > new Date() ? fermeesJusquA : null,
    ouvert: {
      sur_place: ouverts[0]?.data === true,
      emporter: ouverts[1]?.data === true || ouverts[2]?.data === true,
      livraison: ouverts[3]?.data === true,
    } as Record<string, boolean>,
  };
}

export async function plagesVenteProduit(produitId: string) {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("disponibilites_produits")
    .select("id, jours_semaine, heure_debut, heure_fin")
    .eq("produit_id", produitId)
    .order("heure_debut");
  return (data ?? []).map((plage) => ({
    id: plage.id as string,
    jours: plage.jours_semaine as number[],
    debut: (plage.heure_debut as string).slice(0, 5),
    fin: (plage.heure_fin as string).slice(0, 5),
  }));
}

/** Créneaux d'ouverture des catégories qui en ont ; les autres sont toujours ouvertes. */
export async function horairesCategories(restaurantId: string) {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("disponibilites_produits")
    .select("categorie_id, jours_semaine, heure_debut, heure_fin")
    .eq("restaurant_id", restaurantId)
    .not("categorie_id", "is", null)
    .order("heure_debut")
    .order("jours_semaine");
  const parCategorie = new Map<string, { jours: number[]; debut: string; fin: string }[]>();
  for (const plage of data ?? []) {
    const id = plage.categorie_id as string;
    parCategorie.set(id, [
      ...(parCategorie.get(id) ?? []),
      {
        jours: plage.jours_semaine as number[],
        debut: (plage.heure_debut as string).slice(0, 5),
        fin: (plage.heure_fin as string).slice(0, 5).replace("24:00", "00:00"),
      },
    ]);
  }
  return parCategorie;
}

/** Catégories fermées maintenant, et secondes avant que la carte change toute seule. */
export async function etatCarte(restaurantId: string) {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("etat_carte", { restaurant: restaurantId });
  const etat = data as { categories_fermees: string[]; changement_dans: number | null } | null;
  return {
    categoriesFermees: new Set(etat?.categories_fermees ?? []),
    changementDans: etat?.changement_dans ?? null,
  };
}
