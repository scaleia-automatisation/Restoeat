import { formaterMontant, type Devise } from "@restoeat/shared";
import {
  fourchettePrix,
  libellePrixLivraison,
  trierQuartiers,
  type QuartierLivre,
} from "@/modules/lieux/quartiers";
import type { Vitrine } from "@/modules/marketplace/requetes";

/** Au-delà, la liste se déplie à la demande pour garder la fiche courte. */
const QUARTIERS_VISIBLES = 8;

function ListeQuartiers({ quartiers, devise }: { quartiers: QuartierLivre[]; devise: Devise }) {
  return (
    <ul className="mt-1 flex flex-col divide-y divide-bordure" aria-label="Quartiers livrés">
      {quartiers.map((quartier) => (
        <li key={quartier.id} className="flex justify-between gap-3 py-1.5">
          <span className="min-w-0 break-words">{quartier.nom}</span>
          <span className="shrink-0 text-texte-doux">
            {libellePrixLivraison(quartier.prix, devise)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Fiche du restaurant : frais, minimum et quartiers livrés (R17.21), ou l'ancienne zone en texte. */
export function DetailLivraison({
  mode,
  devise,
}: {
  mode: Vitrine["modes"][number];
  devise: Devise;
}) {
  const quartiers = trierQuartiers(mode.quartiers ?? []);
  const minimum = mode.minimum_commande
    ? `, minimum ${formaterMontant(mode.minimum_commande, devise)}`
    : "";
  if (quartiers.length === 0) {
    return ` · frais ${formaterMontant(mode.frais_livraison, devise)}${minimum}${mode.zone_livraison ? ` · ${mode.zone_livraison}` : ""}`;
  }
  return (
    <>
      {quartiers.every((quartier) => quartier.prix === 0)
        ? ` · gratuite${minimum}`
        : ` · frais ${fourchettePrix(quartiers, devise)}${minimum}`}
      {quartiers.length > QUARTIERS_VISIBLES ? (
        <details className="mt-1">
          <summary className="cursor-pointer py-1 font-medium text-marque">
            Voir les {quartiers.length} quartiers livrés
          </summary>
          <ListeQuartiers quartiers={quartiers} devise={devise} />
        </details>
      ) : (
        <ListeQuartiers quartiers={quartiers} devise={devise} />
      )}
    </>
  );
}
