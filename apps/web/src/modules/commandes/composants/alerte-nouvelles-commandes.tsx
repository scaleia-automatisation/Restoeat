"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { creerClientNavigateur } from "@/lib/supabase/navigateur";
import { detailCommandeSonnee, texteSonnerie, type CommandeSonnee } from "../son-alerte";
import { signalerDansOnglet, sonner } from "../sonnerie";
import { ReglageSon } from "./reglage-son";

const INTERVALLE_MS = 20_000;

/**
 * Prévient l'équipe d'une nouvelle commande en ligne ou par QR code (R24.1) :
 * bannière dans l'espace, bip ou voix (au choix sur chaque appareil, écrans compris) et notification du
 * navigateur si elle est autorisée.
 * Vérifie toutes les 20 secondes ; la lecture passe par la RLS (restaurants accessibles).
 */
export function AlerteNouvellesCommandes({
  restaurantId,
  slug,
}: {
  restaurantId: string;
  slug: string;
}) {
  const [nouvelles, setNouvelles] = useState<CommandeSonnee[]>([]);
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
        .select("id, numero:numero_affiche, origine, mode, emplacement, cree_le")
        .eq("restaurant_id", restaurantId)
        .neq("origine", "caisse")
        .eq("test", false)
        .gt("cree_le", depuis)
        .order("cree_le", { ascending: false })
        .limit(10);
      if (!actif || error || !data || data.length === 0) return;
      window.localStorage.setItem(cle, data[0]!.cree_le as string);
      const arrivees: CommandeSonnee[] = data.map((c) => ({
        id: c.id as string,
        numero: c.numero as string,
        origine: c.origine as CommandeSonnee["origine"],
        mode: c.mode as CommandeSonnee["mode"],
        emplacement: c.emplacement as string | null,
      }));
      setNouvelles((avant) => [...arrivees, ...avant].slice(0, 10));
      const sonnerie = { nature: "nouvelle" as const, commandes: arrivees };
      signalerDansOnglet(texteSonnerie(sonnerie));
      void sonner(restaurantId, sonnerie);
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification(texteSonnerie(sonnerie), {
          body: "Ouvrez Eatresto pour la prendre en charge.",
          tag: `restoeat-${restaurantId}`,
        });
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
      <div className="flex max-w-full flex-wrap items-center gap-x-4 gap-y-2 self-start text-sm">
        <ReglageSon restaurantId={restaurantId} />
        {permission === "default" && !demandee ? (
          <button
            type="button"
            className="font-medium text-marque hover:underline"
            onClick={() => void Notification.requestPermission().then(() => setDemandee(true))}
          >
            Activer les notifications
          </button>
        ) : null}
      </div>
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
            : {nouvelles.map(detailCommandeSonnee).join(", ")}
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
