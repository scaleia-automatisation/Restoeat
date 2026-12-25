import { etatCodePromo, type EtatCodePromo } from "@restoeat/shared";
import {
  Badge,
  Bouton,
  BandeauCarte,
  Carte,
  DescriptionCarte,
  type TonBadge,
} from "@/components/ui";
import { decalerJour, jourLocal } from "@/lib/dates";
import { basculerCodePromo, creerCodePromo, supprimerCodePromo } from "../actions";
import { codesPromo } from "../requetes";
import { FormulaireCodePromo } from "./formulaire-code-promo";

const ETATS: Record<EtatCodePromo, { libelle: string; ton: TonBadge }> = {
  valable: { libelle: "Valable", ton: "succes" },
  a_venir: { libelle: "À venir", ton: "info" },
  expire: { libelle: "Expiré", ton: "neutre" },
  desactive: { libelle: "Désactivé", ton: "alerte" },
};

const date = (jour: string) =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${jour}T00:00:00Z`),
  );

/** Paramètres : le propriétaire crée, désactive et supprime ses codes promo (R9.19). */
export async function SectionCodesPromo({
  restaurantId,
  fuseau,
}: {
  restaurantId: string;
  fuseau: string;
}) {
  const promos = await codesPromo(restaurantId);
  const aujourdhui = jourLocal(fuseau);
  return (
    <Carte id="codes-promo">
      <BandeauCarte>Codes promo</BandeauCarte>
      <DescriptionCarte>
        Le client ou l&apos;employé saisit le code dans la commande : la réduction est déduite du
        prix des produits. Les frais de livraison ne sont pas réduits.
      </DescriptionCarte>
      <div className="mt-4">
        <FormulaireCodePromo
          action={creerCodePromo.bind(null, restaurantId)}
          existants={promos.map((promo) => promo.code)}
          debutParDefaut={aujourdhui}
          finParDefaut={decalerJour(aujourdhui, 30)}
        />
      </div>
      {promos.length > 0 ? (
        <ul
          className="mt-4 divide-y divide-bordure border-t border-bordure"
          aria-label="Codes promo"
        >
          {promos.map((promo) => {
            const etat = etatCodePromo(promo, aujourdhui);
            return (
              <li key={promo.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <span className="text-lg font-bold tracking-[0.2em]">{promo.code}</span>
                <span className="font-semibold">-{promo.pourcentage} %</span>
                <Badge ton={ETATS[etat].ton}>{ETATS[etat].libelle}</Badge>
                <span className="min-w-48 flex-1 text-sm text-texte-doux">
                  Du {date(promo.debut)} au {date(promo.fin)} ·{" "}
                  {promo.utilisations === 0
                    ? "jamais utilisé"
                    : `utilisé ${promo.utilisations} fois`}
                </span>
                <span className="flex gap-2">
                  {etat !== "expire" ? (
                    <form
                      action={basculerCodePromo.bind(null, restaurantId, promo.id, !promo.actif)}
                    >
                      <Bouton
                        type="submit"
                        variante="secondaire"
                        taille="petite"
                        aria-label={`${promo.actif ? "Désactiver" : "Activer"} le code ${promo.code}`}
                      >
                        {promo.actif ? "Désactiver" : "Activer"}
                      </Bouton>
                    </form>
                  ) : null}
                  <form action={supprimerCodePromo.bind(null, restaurantId, promo.id)}>
                    <Bouton
                      type="submit"
                      variante="secondaire"
                      taille="petite"
                      aria-label={`Supprimer le code ${promo.code}`}
                    >
                      Supprimer
                    </Bouton>
                  </form>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Carte>
  );
}
