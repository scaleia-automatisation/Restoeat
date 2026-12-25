import { Badge, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import { corrigerTache, reaffecterTache } from "../actions";
import type { Poste, TacheCommande } from "../requetes";
import { optionsNombre, suite } from "@/lib/options-nombre";

const LIBELLES_STATUT: Record<TacheCommande["statut"], string> = {
  en_attente: "À préparer",
  en_preparation: "En préparation",
  prete: "Prêt",
  annulee: "Annulé",
};

/** Avancement en cuisine d'une commande, avec correction et réaffectation (R11.6, R11.7). */
export function SectionPreparation({
  restaurantId,
  taches,
  postes,
  peutCorriger,
  terminee,
}: {
  restaurantId: string;
  taches: TacheCommande[];
  postes: Poste[];
  peutCorriger: boolean;
  terminee: boolean;
}) {
  if (taches.length === 0) return null;
  const postesActifs = postes.filter((poste) => poste.actif);
  return (
    <Carte>
      <TitreCarte>Préparation</TitreCarte>
      <DescriptionCarte>Avancement de chaque produit, poste par poste.</DescriptionCarte>
      <ul className="mt-4 divide-y divide-bordure" aria-label="Préparation">
        {taches.map((tache) => (
          <li key={tache.id} className="flex flex-col gap-3 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <span className="font-medium">
                  {tache.quantite} × {tache.produit}
                </span>
                {tache.poste ? (
                  <span
                    className="rounded-full px-2 py-0.5 text-xs font-medium text-white"
                    style={{ backgroundColor: tache.poste.couleur }}
                  >
                    {tache.poste.nom}
                  </span>
                ) : null}
              </span>
              <span className="flex items-center gap-2 text-sm">
                <span className="tabular-nums">
                  {tache.quantitePrete} / {tache.quantite}
                </span>
                <Badge>{LIBELLES_STATUT[tache.statut]}</Badge>
              </span>
            </div>
            {peutCorriger && !terminee && tache.statut !== "annulee" ? (
              <details className="text-sm">
                <summary className="cursor-pointer font-medium text-marque">
                  Corriger ou réaffecter
                </summary>
                <div className="mt-3 flex flex-col gap-4">
                  <FormulaireSimple
                    action={corrigerTache.bind(null, restaurantId, tache.id)}
                    nom={`Corriger ${tache.produit}`}
                    libelleBouton="Corriger"
                    champs={[
                      {
                        type: "liste",
                        name: "quantitePrete",
                        libelle: "Quantité prête",
                        options: optionsNombre(
                          suite(0, tache.quantite),
                          String,
                          tache.quantitePrete,
                        ),
                        defaut: String(tache.quantitePrete),
                      },
                      { type: "texte", name: "justification", libelle: "Raison" },
                    ]}
                  />
                  {postesActifs.length > 0 && tache.statut !== "prete" ? (
                    <FormulaireSimple
                      action={reaffecterTache.bind(null, restaurantId, tache.id)}
                      nom={`Réaffecter ${tache.produit}`}
                      libelleBouton="Réaffecter"
                      champs={[
                        {
                          type: "liste",
                          name: "poste",
                          libelle: "Vers le poste",
                          defaut: tache.poste?.id ?? postesActifs[0]!.id,
                          options: postesActifs.map((poste) => ({
                            valeur: poste.id,
                            libelle: poste.nom,
                          })),
                        },
                      ]}
                    />
                  ) : null}
                </div>
              </details>
            ) : null}
          </li>
        ))}
      </ul>
    </Carte>
  );
}
