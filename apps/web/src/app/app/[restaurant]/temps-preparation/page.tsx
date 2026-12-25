import type { Metadata } from "next";
import Link from "next/link";
import { BadgePremium, Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { FormulaireAuto } from "@/modules/catalogue/composants/formulaire-auto";
import { LIBELLES_MODE_ECRAN } from "@/modules/preparation/flux";
import {
  appliquerMoyenne,
  enregistrerTempsGlobal,
  enregistrerTempsModes,
  enregistrerTempsPoste,
} from "@/modules/preparation/actions";
import {
  moyennesPreparation,
  postesAvecTemps,
  reglagesTemps,
} from "@/modules/preparation/requetes";
import { OPTION_TEMPS_PAR_DEFAUT, optionsTemps } from "@/lib/options-nombre";
import type { ModeCommande } from "@/modules/salle/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Temps de préparation" };

export default async function PageTempsPreparation({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "parametres.modifier");
  if (!contexte) return null;
  const { restaurant, permissions } = contexte;
  const [reglages, fonctionnalites] = await Promise.all([
    reglagesTemps(restaurant.id),
    fonctionnalitesRestaurant(restaurant.id),
  ]);
  const avances =
    fonctionnalites.find((fonctionnalite) => fonctionnalite.code === "temps_avances")?.active ??
    false;
  const [postes, moyennes] = avances
    ? await Promise.all([postesAvecTemps(restaurant.id), moyennesPreparation(restaurant.id)])
    : [[], []];
  const actifs = reglages.modes.filter((mode) => mode.actif);
  // « À emporter » : une seule ligne pour la caisse et la commande en ligne (enregistrée pour les deux).
  const emporterActif = actifs.some((mode) => mode.mode === "emporter");
  const modesActifs = actifs.filter((mode) => mode.mode !== "click_collect" || !emporterActif);

  return (
    <>
      <h1 className="text-2xl font-bold">Temps de préparation</h1>

      <Carte>
        <TitreCarte>Temps global</TitreCarte>
        <DescriptionCarte>
          Utilisé quand aucun temps plus précis n&apos;est indiqué. Le temps estimé d&apos;une
          commande additionne le produit le plus long, l&apos;attente des postes occupés et le mode
          rush.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireAuto
            action={enregistrerTempsGlobal.bind(null, restaurant.id)}
            nom="Temps global"
            champs={[
              {
                type: "liste",
                name: "temps",
                libelle: "Temps global",
                options: optionsTemps(reglages.global),
                defaut: String(reglages.global),
              },
              {
                type: "case",
                name: "afficherEstime",
                libelle: "Montrer le temps estimé aux clients",
                defaut: reglages.afficherEstime,
              },
            ]}
          />
        </div>
      </Carte>

      {!avances ? (
        <Carte>
          <TitreCarte className="flex items-center gap-2">
            Temps avancés et mode rush <BadgePremium />
          </TitreCarte>
          <DescriptionCarte>
            Temps par produit, catégorie, poste et mode de commande, moyennes réelles et mode rush.
          </DescriptionCarte>
          {(permissions as string[]).includes("abonnement.gerer") ? (
            <Link
              href={`/app/${slug}/abonnement`}
              className="mt-4 inline-block font-medium text-marque hover:underline"
            >
              Voir les formules →
            </Link>
          ) : null}
        </Carte>
      ) : (
        <>
          <Carte>
            <TitreCarte>Par mode de commande</TitreCarte>
            <DescriptionCarte>
              Le plus précis l&apos;emporte : produit, puis catégorie, puis poste, puis mode de
              commande, puis temps global. Les temps des produits et des catégories se règlent dans
              le catalogue.
            </DescriptionCarte>
            <div className="mt-4">
              <FormulaireAuto
                action={enregistrerTempsModes.bind(null, restaurant.id)}
                nom="Temps par mode de commande"
                champs={modesActifs.map((mode) => ({
                  type: "liste" as const,
                  name: `temps_${mode.mode}`,
                  libelle: LIBELLES_MODE_ECRAN[mode.mode as ModeCommande],
                  options: [OPTION_TEMPS_PAR_DEFAUT, ...optionsTemps(mode.temps)],
                  defaut: mode.temps === null ? "" : String(mode.temps),
                }))}
              />
            </div>
          </Carte>

          {postes.length > 0 ? (
            <Carte>
              <TitreCarte>Par poste</TitreCarte>
              <ul className="mt-4 flex flex-col gap-4" aria-label="Temps par poste">
                {postes.map((poste) => (
                  <li key={poste.id}>
                    <FormulaireAuto
                      action={enregistrerTempsPoste.bind(null, restaurant.id, poste.id)}
                      nom={`Temps du poste ${poste.nom}`}
                      discret
                      champs={[
                        {
                          type: "liste",
                          name: "temps",
                          libelle: poste.nom,
                          options: [OPTION_TEMPS_PAR_DEFAUT, ...optionsTemps(poste.temps)],
                          defaut: poste.temps === null ? "" : String(poste.temps),
                        },
                      ]}
                    />
                  </li>
                ))}
              </ul>
            </Carte>
          ) : null}

          <Carte>
            <TitreCarte>Moyennes réelles (30 derniers jours)</TitreCarte>
            <DescriptionCarte>
              Calculées sur les produits terminés en cuisine. Appliquez une moyenne pour en faire le
              temps du produit, ou gardez votre valeur.
            </DescriptionCarte>
            {moyennes.length === 0 ? (
              <p className="mt-3 text-sm text-texte-doux">Pas encore assez de commandes.</p>
            ) : (
              <table className="mt-4 w-full text-sm" aria-label="Moyennes réelles">
                <thead>
                  <tr className="text-left text-texte-doux">
                    <th className="py-2 font-medium">Produit</th>
                    <th className="py-2 font-medium">Réglé</th>
                    <th className="py-2 font-medium">Moyenne</th>
                    <th className="py-2 font-medium">Préparations</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-bordure">
                  {moyennes.map((moyenne) => (
                    <tr key={moyenne.produitId}>
                      <td className="py-2 font-medium">{moyenne.nom}</td>
                      <td className="py-2">
                        {moyenne.tempsConfigure === null ? "—" : `${moyenne.tempsConfigure} min`}
                      </td>
                      <td className="py-2">{moyenne.moyenne} min</td>
                      <td className="py-2">{moyenne.nombre}</td>
                      <td className="py-2 text-right">
                        {moyenne.tempsConfigure !== moyenne.moyenne ? (
                          <form
                            action={appliquerMoyenne.bind(
                              null,
                              restaurant.id,
                              moyenne.produitId,
                              moyenne.moyenne,
                            )}
                          >
                            <Bouton
                              type="submit"
                              variante="secondaire"
                              taille="petite"
                              aria-label={`Appliquer ${moyenne.moyenne} min à ${moyenne.nom}`}
                            >
                              Appliquer
                            </Bouton>
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Carte>
        </>
      )}
    </>
  );
}
