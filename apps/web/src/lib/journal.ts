import "server-only";
import { creerClientAdmin } from "@/lib/supabase/admin";

export interface EntreeJournal {
  action: `${string}.${string}`;
  acteurId: string | null;
  acteurType: "utilisateur" | "super_admin" | "support" | "appareil" | "systeme";
  restaurantId?: string | null;
  /** Accès support en cours quand l'action est faite par un administrateur dans un restaurant. */
  accesSupportId?: string | null;
  organisationId?: string | null;
  cibleTable?: string;
  cibleId?: string;
  details?: Record<string, unknown>;
  adresseIp?: string | null;
}

/**
 * Inscrit une action sensible dans le journal (ajout seul).
 * Un échec d'écriture est signalé dans les journaux serveur mais ne bloque pas l'utilisateur.
 */
export async function journaliser(entree: EntreeJournal): Promise<void> {
  const { error } = await creerClientAdmin()
    .from("journaux_activite")
    .insert({
      action: entree.action,
      acteur_id: entree.acteurId,
      acteur_type: entree.acteurType,
      restaurant_id: entree.restaurantId ?? null,
      organisation_id: entree.organisationId ?? null,
      acces_support_id: entree.accesSupportId ?? null,
      cible_table: entree.cibleTable ?? null,
      cible_id: entree.cibleId ?? null,
      details: entree.details ?? {},
      adresse_ip: entree.adresseIp ?? null,
    });
  if (error)
    console.error("Écriture du journal impossible", { action: entree.action, code: error.code });
}
