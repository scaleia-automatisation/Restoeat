import "server-only";
import { avecNumeroAffiche, type NumeroDeCommande } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";

export interface ClientListe {
  id: string;
  prenom: string | null;
  nom: string | null;
  telephone: string | null;
  email: string | null;
  consentement_marketing: boolean;
  anonymise: boolean;
  commandes: number;
  total: number;
  derniere_commande: string | null;
}

/** Fichier clients du restaurant (R16.2), avec recherche par nom ou téléphone. */
export async function fichierClients(restaurantId: string, recherche: string) {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("fichier_clients", {
    restaurant: restaurantId,
    recherche: recherche || null,
    limite: 200,
  });
  if (error) return [];
  return (data ?? []) as ClientListe[];
}

export interface FicheClient {
  id: string;
  restaurant_id: string;
  prenom: string | null;
  nom: string | null;
  telephone: string | null;
  email: string | null;
  preferences: string | null;
  consentement_marketing: boolean;
  consentement_le: string | null;
  cree_le: string;
  anonymise_le: string | null;
  compte_connecte: boolean;
  carte_fidelite: string | null;
  points: number;
  /** Profil de remise appliqué à la caisse (R9.21). */
  profil_remise_id: string | null;
  profil_remise: string | null;
  totaux: { commandes: number; total: number; premiere: string | null; derniere: string | null };
  commandes: {
    id: string;
    numero: string;
    cree_le: string;
    mode: string;
    origine: string;
    statut: string;
    statut_paiement: string;
    total: number;
  }[];
}

export async function ficheClient(clientId: string): Promise<FicheClient | null> {
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) return null;
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("fiche_client", { client: clientId });
  type Commande = FicheClient["commandes"][number];
  const fiche = data as
    | (Omit<FicheClient, "commandes"> & {
        commandes: (Omit<Commande, "numero"> & NumeroDeCommande)[];
      })
    | null;
  if (error || !fiche?.id) return null;
  return { ...fiche, commandes: fiche.commandes.map(avecNumeroAffiche<Commande>) };
}

/** Nom affiché d'un client (« Client anonymisé » après effacement). */
export function nomClient(client: {
  prenom: string | null;
  nom: string | null;
  anonymise?: boolean;
  anonymise_le?: string | null;
}): string {
  if (client.anonymise || client.anonymise_le) return "Client anonymisé";
  return [client.prenom, client.nom].filter(Boolean).join(" ") || "Sans nom";
}
