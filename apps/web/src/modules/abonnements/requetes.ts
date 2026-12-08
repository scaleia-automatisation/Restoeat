import "server-only";
import { cache } from "react";
import type { Devise, MoyenReglement, StatutAbonnement } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";

export interface Formule {
  id: string;
  code: "essentielle" | "premium";
  nom: string;
  prix: { devise: Devise; montant: number; stripePriceId: string | null }[];
}

/** Formules et prix (publics). */
export const formules = cache(async (): Promise<Formule[]> => {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("plans_tarifaires")
    .select("id, code, nom, position, prix_plans(devise, montant_mensuel, stripe_price_id)")
    .order("position");
  if (error) throw new Error("Lecture des formules impossible");
  return (data ?? []).map((plan) => ({
    id: plan.id,
    code: plan.code,
    nom: plan.nom,
    prix: (
      plan.prix_plans as {
        devise: Devise;
        montant_mensuel: number;
        stripe_price_id: string | null;
      }[]
    ).map((prix) => ({
      devise: prix.devise,
      montant: prix.montant_mensuel,
      stripePriceId: prix.stripe_price_id,
    })),
  }));
});

/** Prix d'une formule dans la devise du restaurant, sinon en franc CFA (pas de prix en dirham). */
export function prixPour(formule: Formule, devise: Devise) {
  return (
    formule.prix.find((prix) => prix.devise === devise) ??
    formule.prix.find((prix) => prix.devise === "XOF") ??
    null
  );
}

export interface Abonnement {
  id: string;
  restaurantId: string;
  formule: { id: string; code: Formule["code"]; nom: string };
  statut: StatutAbonnement;
  modeFacturation: "manuel" | "stripe";
  periodeFin: string;
  delaiGraceJours: number | null;
}

export const abonnementRestaurant = cache(
  async (restaurantId: string): Promise<Abonnement | null> => {
    const supabase = await creerClientServeur();
    const { data } = await supabase
      .from("abonnements")
      .select(
        "id, restaurant_id, statut, mode_facturation, periode_fin, delai_grace_jours, plans_tarifaires(id, code, nom)",
      )
      .eq("restaurant_id", restaurantId)
      .maybeSingle();
    if (!data) return null;
    const plan = data.plans_tarifaires as unknown as Abonnement["formule"];
    return {
      id: data.id,
      restaurantId: data.restaurant_id,
      formule: plan,
      statut: data.statut,
      modeFacturation: data.mode_facturation,
      periodeFin: data.periode_fin,
      delaiGraceJours: data.delai_grace_jours,
    };
  },
);

export interface PaiementAbonnement {
  id: string;
  montant: number;
  devise: Devise;
  moyen: MoyenReglement;
  reference: string | null;
  mois: number;
  periodeFin: string;
  creeLe: string;
}

export async function paiementsRestaurant(restaurantId: string): Promise<PaiementAbonnement[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("paiements_abonnements")
    .select("id, montant, devise, moyen, reference, mois, periode_fin, cree_le")
    .eq("restaurant_id", restaurantId)
    .order("cree_le", { ascending: false })
    .limit(24);
  return (data ?? []).map((ligne) => ({
    id: ligne.id,
    montant: ligne.montant,
    devise: ligne.devise,
    moyen: ligne.moyen,
    reference: ligne.reference,
    mois: ligne.mois,
    periodeFin: ligne.periode_fin,
    creeLe: ligne.cree_le,
  }));
}

export interface FonctionnaliteRestaurant {
  code: string;
  libelle: string;
  active: boolean;
  limite: number | null;
  avecLimite: boolean;
  /** Dérogation du Super Admin : true (activée), false (désactivée), null (selon la formule). */
  derogation: boolean | null;
}

export async function fonctionnalitesRestaurant(
  restaurantId: string,
): Promise<FonctionnaliteRestaurant[]> {
  const supabase = await creerClientServeur();
  const [{ data: etats }, { data: catalogue }, { data: derogations }] = await Promise.all([
    supabase.rpc("mes_fonctionnalites", { restaurant: restaurantId }),
    supabase.from("fonctionnalites").select("code, libelle, avec_limite").order("module"),
    supabase
      .from("fonctionnalites_restaurants")
      .select("fonctionnalite_code, active")
      .eq("restaurant_id", restaurantId),
  ]);
  const parCode = new Map(
    ((etats ?? []) as { code: string; active: boolean; limite: number | null }[]).map((etat) => [
      etat.code,
      etat,
    ]),
  );
  const derogationsParCode = new Map(
    (derogations ?? []).map((ligne) => [
      ligne.fonctionnalite_code as string,
      ligne.active as boolean,
    ]),
  );
  return (catalogue ?? []).map((fonctionnalite) => ({
    code: fonctionnalite.code,
    libelle: fonctionnalite.libelle,
    avecLimite: fonctionnalite.avec_limite,
    active: parCode.get(fonctionnalite.code)?.active ?? false,
    limite: parCode.get(fonctionnalite.code)?.limite ?? null,
    derogation: derogationsParCode.get(fonctionnalite.code) ?? null,
  }));
}

export interface CoordonneesPaiement {
  orangeMoney: string | null;
  wave: string | null;
  virement: string | null;
}

export const coordonneesPaiement = cache(async (): Promise<CoordonneesPaiement> => {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("parametres_plateforme")
    .select("valeur")
    .eq("cle", "paiement_manuel")
    .maybeSingle();
  const valeur = (data?.valeur ?? {}) as Record<string, string | null>;
  return {
    orangeMoney: valeur.orange_money ?? null,
    wave: valeur.wave ?? null,
    virement: valeur.virement ?? null,
  };
});
