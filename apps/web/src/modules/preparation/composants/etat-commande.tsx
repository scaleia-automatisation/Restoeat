import { Badge, type TonBadge } from "@/components/ui";

type Etat = "en_attente" | "nouvelle" | "en_preparation" | "prete" | "remise";

/** Au comptoir, une commande envoyée en cuisine est « En préparation » dès son arrivée (R11.23). */
const ETATS: Record<Etat, { libelle: string; ton: TonBadge }> = {
  en_attente: { libelle: "En attente", ton: "neutre" },
  nouvelle: { libelle: "En préparation", ton: "alerte" },
  en_preparation: { libelle: "En préparation", ton: "alerte" },
  prete: { libelle: "Prête", ton: "succes" },
  remise: { libelle: "Remise", ton: "neutre" },
};

export function EtatCommande({ etat }: { etat: Etat }) {
  return (
    // Le contour garde le badge « Prête » lisible sur une carte verte.
    <Badge ton={ETATS[etat].ton} className="border border-current">
      {ETATS[etat].libelle}
    </Badge>
  );
}
