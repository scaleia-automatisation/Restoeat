import { Badge } from "@/components/ui";
import type { StatutRestaurant } from "@/modules/restaurants/requetes";

export const LIBELLES_STATUTS: Record<StatutRestaurant, string> = {
  actif: "Actif",
  paiement_en_retard: "Paiement en retard",
  suspendu: "Suspendu",
  resilie: "Résilié",
};

const TONS = {
  actif: "succes",
  paiement_en_retard: "alerte",
  suspendu: "danger",
  resilie: "neutre",
} as const;

export function BadgeStatut({ statut }: { statut: StatutRestaurant }) {
  return <Badge ton={TONS[statut]}>{LIBELLES_STATUTS[statut]}</Badge>;
}
