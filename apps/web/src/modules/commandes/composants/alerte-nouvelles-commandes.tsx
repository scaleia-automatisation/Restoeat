"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { creerClientNavigateur } from "@/lib/supabase/navigateur";

interface NouvelleCommande {
  id: string;
  numero: number;
  origine: "marketplace" | "qr_code";
}

const INTERVALLE_MS = 20_000;

/** Petit bip court, joué seulement si le navigateur l'autorise (après une interaction). */
function bip() {
  try {
    const contexte = new AudioContext();
    const oscillateur = contexte.createOscillator();
    const volume = contexte.createGain();
    oscillateur.frequency.value = 880;
    volume.gain.value = 0.15;
    oscillateur.connect(volume).connect(contexte.destination);
    oscillateur.start();
    oscillateur.stop(contexte.currentTime + 0.25);
    oscillateur.onended = () => void contexte.close();
  } catch {
    // Son indisponible : la bannière suffit.
  }
}

/**
 * Prévient l'équipe d'une nouvelle commande en ligne ou par QR code (R24.1) :
 * bannière dans l'espace, bip et notification du navigateur si elle est autorisée.
 * Vérifie toutes les 20 secondes ; la lecture passe par la RLS (restaurants accessibles).
 */
export function AlerteNouvellesCommandes({
  restaurantId,
  slug,
}: {
  restaurantId: string;
  slug: string;
}) {
  const [nouvelles, setNouvelles] = useState<NouvelleCommande[]>([]);
  // Autorisation des notifications du navigateur, lue côté client uniquement.
  const permission = useSyncExternalStore(
    () => () => {},
    () => (typeof Notification === "undefined" ? "indisponible" : Notification.permission),
    () => "indisponible",
  );
  const [demandee, setDemandee] = useState(false);

  useEffect(() => {
    const cle = `restoeat_vu_${restaurantId}`;
    if (!window.localStorage.getItem(cle)) {
      window.localStorage.setItem(cle, new Date().toISOString());
    }
    const supabase = creerClientNavigateur();
    let actif = true;

    async function verifier() {
      const depuis = window.localStorage.getItem(cle) ?? new Date().toISOString();
      const { data, error } = await supabase
        .from("commandes")
        .select("id, numero, origine, cree_le")
        .eq("restaurant_id", restaurantId)
        .neq("origine", "caisse")
        .eq("test", false)
        .gt("cree_le", depuis)
        .order("cree_le", { ascending: false })
        .limit(10);
      if (!actif || error || !data || data.length === 0) return;
      window.localStorage.setItem(cle, data[0]!.cree_le as string);
      const arrivees = data.map((c) => ({
        id: c.id as string,
        numero: c.numero as number,
        origine: c.origine as NouvelleCommande["origine"],
      }));
      setNouvelles((avant) => [...arrivees, ...avant].slice(0, 10));
      bip();
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification(
          arrivees.length === 1
            ? `Nouvelle commande n° ${arrivees[0]!.numero}`
            : `${arrivees.length} nouvelles commandes`,
          { body: "Ouvrez Restoeat pour la prendre en charge.", tag: `restoeat-${restaurantId}` },
        );
      }
    }

    const minuterie = window.setInterval(() => void verifier(), INTERVALLE_MS);
    void verifier();
    return () => {
      actif = false;
      window.clearInterval(minuterie);
    };
  }, [restaurantId]);

  return (
    <>
      {permission === "default" && !demandee ? (
        <button
          type="button"
          className="self-start text-sm font-medium text-marque hover:underline"
          onClick={() => void Notification.requestPermission().then(() => setDemandee(true))}
        >
          Activer les alertes de nouvelles commandes
        </button>
      ) : null}
      {nouvelles.length > 0 ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-marque bg-surface-relief px-4 py-3 text-sm"
        >
          <p>
            <strong>
              {nouvelles.length === 1
                ? "Nouvelle commande"
                : `${nouvelles.length} nouvelles commandes`}
            </strong>{" "}
            :{" "}
            {nouvelles
              .map((c) => `n° ${c.numero} (${c.origine === "qr_code" ? "QR code" : "en ligne"})`)
              .join(", ")}
          </p>
          <div className="flex items-center gap-3">
            <Link
              href={`/app/${slug}/commandes`}
              className="font-medium text-marque hover:underline"
            >
              Voir les commandes
            </Link>
            <button
              type="button"
              className="text-texte-doux hover:underline"
              onClick={() => setNouvelles([])}
            >
              Masquer
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
