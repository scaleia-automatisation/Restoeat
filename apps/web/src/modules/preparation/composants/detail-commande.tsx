"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Check } from "lucide-react";
import { Bouton, Modale } from "@/components/ui";
import { formaterDateHeure, formaterHeure } from "@/lib/dates";
import { LigneDeChoix } from "@/modules/commandes/composants/liste-choix";
import {
  lignesDeChoix,
  LIBELLES_MODE_ECRAN,
  libelleHeurePrevue,
  libelleEcoule,
  type CommandeAffichee,
  type ContenuCommande,
  type FluxEcran,
} from "../flux";

/** Contenu d'une commande ouverte depuis l'écran comptoir (R11.12), relu à chaque mise à jour du flux. */
export function DetailCommande({
  commande,
  flux,
  maintenant,
  supabase,
  onFermer,
  children,
}: {
  commande:
    | (Pick<CommandeAffichee, "id" | "numero" | "mode" | "emplacement" | "prenom"> &
        Partial<Pick<CommandeAffichee, "heure_prevue" | "adresse_livraison">>)
    | null;
  flux: FluxEcran;
  maintenant: number;
  supabase: SupabaseClient;
  onFermer: () => void;
  /** En petit, en haut à droite : le paiement. */
  children?: ReactNode;
}) {
  const [contenu, setContenu] = useState<ContenuCommande | null>(null);
  const [erreurPour, setErreurPour] = useState<string | null>(null);
  const [essai, setEssai] = useState(0);
  const commandeId = commande?.id ?? null;
  const ecranId = flux.ecran.id;

  useEffect(() => {
    if (!commandeId) return;
    let annule = false;
    void (async () => {
      let { data, error } = await supabase.rpc("contenu_commande_comptoir", {
        commande: commandeId,
        ecran: ecranId,
      });
      if (error?.code === "PGRST202") {
        ({ data, error } = await lireSansFonction(supabase, commandeId));
      }
      if (annule) return;
      if (error || !data) {
        setErreurPour(commandeId);
        return;
      }
      setContenu(data as ContenuCommande);
      setErreurPour(null);
    })();
    return () => {
      annule = true;
    };
  }, [supabase, commandeId, ecranId, flux, essai]);

  const heurePrevue = commande
    ? libelleHeurePrevue(
        commande.mode,
        commande.heure_prevue ?? null,
        flux.restaurant.fuseau,
        maintenant,
      )
    : null;
  // Un contenu déjà lu reste affiché si une relecture échoue (coupure réseau).
  const affiche = contenu && contenu.id === commandeId ? contenu : null;

  return (
    <Modale
      ouverte={commande !== null}
      titre={commande ? `Commande n° ${commande.numero}` : "Commande"}
      onFermer={onFermer}
      actions={
        <Bouton type="button" variante="secondaire" onClick={onFermer}>
          Fermer
        </Bouton>
      }
    >
      {commande ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="text-texte-doux">
              {LIBELLES_MODE_ECRAN[commande.mode]}
              {commande.emplacement ? ` · ${commande.emplacement}` : ""}
              {commande.prenom ? ` · ${commande.prenom}` : ""}
              {affiche ? (
                <span className="block text-sm">
                  Reçue à {formaterHeure(affiche.recue_le, affiche.fuseau)} ·{" "}
                  {libelleEcoule(affiche.recue_le, maintenant)}
                </span>
              ) : null}
              {heurePrevue ? (
                <span className="block text-lg font-bold text-texte">{heurePrevue}</span>
              ) : null}
              {commande.adresse_livraison ? (
                <span className="block break-words text-texte">{commande.adresse_livraison}</span>
              ) : null}
              {affiche?.programmee_pour && !heurePrevue ? (
                <span className="block text-sm">
                  Programmée pour {formaterDateHeure(affiche.programmee_pour, affiche.fuseau)}
                </span>
              ) : null}
            </p>
            {children}
          </div>
          {affiche ? (
            <Contenu contenu={affiche} />
          ) : erreurPour === commandeId ? (
            <div role="alert" className="flex flex-col items-start gap-3">
              <p className="text-danger">Le contenu de la commande n&apos;a pas pu être chargé.</p>
              <Bouton
                type="button"
                variante="secondaire"
                onClick={() => {
                  setErreurPour(null);
                  setEssai((n) => n + 1);
                }}
              >
                Réessayer
              </Bouton>
            </div>
          ) : (
            <p role="status" className="text-texte-doux">
              Chargement…
            </p>
          )}
        </div>
      ) : null}
    </Modale>
  );
}

/**
 * APERÇU LOCAL SEULEMENT, à ne pas fusionner : tant que contenu_commande_ecran n'est pas dans
 * la base, l'employé connecté lit la commande avec ses propres droits (RLS).
 */
async function lireSansFonction(supabase: SupabaseClient, commandeId: string) {
  const { data, error } = await supabase
    .from("commandes")
    .select(
      "id, recue_le:validee_le, programmee_pour, instructions, restaurants(fuseau_horaire), lignes_commande(id, quantite, produit:nom_produit, variante:nom_variante, instructions, statut, position, options:options_lignes_commande(etape:etape_titre, nom:nom_choix, quantite))",
    )
    .eq("id", commandeId)
    .order("position", { referencedTable: "lignes_commande" })
    .order("ordre", { referencedTable: "lignes_commande.options" })
    .single();
  if (error) return { data: null, error };
  const { restaurants, lignes_commande, ...reste } = data;
  const restaurant = restaurants as unknown as { fuseau_horaire: string };
  return {
    data: {
      ...reste,
      fuseau: restaurant.fuseau_horaire,
      lignes: lignes_commande.filter((ligne) => ligne.statut !== "annulee"),
    },
    error: null,
  };
}

function Contenu({ contenu }: { contenu: ContenuCommande }) {
  return (
    <>
      {contenu.instructions ? (
        <p className="rounded-xl bg-alerte-doux p-3 text-sm">
          <span className="font-semibold">Note : </span>
          {contenu.instructions}
        </p>
      ) : null}
      <ul className="divide-y divide-bordure" aria-label="Produits de la commande">
        {contenu.lignes.map((ligne) => (
          <li key={ligne.id} className="flex items-start justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-2xl leading-tight font-bold">
                {ligne.quantite} × {ligne.produit}
                {ligne.variante ? ` (${ligne.variante})` : ""}
              </p>
              {lignesDeChoix(ligne.options).map((ligneDeChoix, rang) => (
                <p key={rang} className="font-bold">
                  <LigneDeChoix>{ligneDeChoix}</LigneDeChoix>
                </p>
              ))}
              {ligne.instructions ? (
                <p className="text-sm font-medium text-alerte">{ligne.instructions}</p>
              ) : null}
            </div>
            {ligne.statut === "prete" ? (
              <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-succes">
                <Check className="size-4" aria-hidden /> Prêt
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
