import type { Metadata } from "next";
import { Badge, BadgePremium, Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { dureeRestante, formaterDateHeure } from "@/lib/dates";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { leverRupture, mettreEnRupture } from "@/modules/disponibilites/actions";
import { FormulaireRupture } from "@/modules/disponibilites/composants/formulaire-rupture";
import { etatRuptures } from "@/modules/disponibilites/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Ruptures" };

const LIBELLES_CIBLES = {
  produit: "Produit",
  variante: "Variante",
  choix: "Choix",
  ingredient: "Ingrédient",
} as const;

export default async function PageRuptures({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "catalogue.rupture");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const fonctionnalites = await fonctionnalitesRestaurant(restaurant.id);
  const avance =
    fonctionnalites.find((fonctionnalite) => fonctionnalite.code === "ruptures_avancees")?.active ??
    false;
  const { actives, consequences, options } = await etatRuptures(restaurant.id, avance);

  return (
    <>
      <h1 className="text-2xl font-bold">Ruptures</h1>

      <Carte>
        <TitreCarte>Mettre en rupture</TitreCarte>
        <DescriptionCarte>
          Ce qui est en rupture ne peut plus être commandé, en caisse comme en ligne. Il revient
          tout seul à la fin de la durée choisie.
        </DescriptionCarte>
        {!avance ? (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-texte-doux">
            <BadgePremium /> Mettre en rupture une variante, un choix ou un ingrédient.
          </p>
        ) : null}
        <div className="mt-4">
          {options.length > 0 ? (
            <FormulaireRupture
              action={mettreEnRupture.bind(null, restaurant.id)}
              groupes={options}
            />
          ) : (
            <p className="text-sm text-texte-doux">
              Ajoutez d&apos;abord des produits au catalogue.
            </p>
          )}
        </div>
      </Carte>

      <Carte>
        <TitreCarte>En rupture maintenant</TitreCarte>
        {actives.length === 0 ? (
          <p className="mt-2 text-sm text-texte-doux">Rien n&apos;est en rupture.</p>
        ) : (
          <ul className="mt-4 divide-y divide-bordure" aria-label="Ruptures en cours">
            {actives.map((rupture) => (
              <li
                key={rupture.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="flex flex-col gap-1">
                  <span className="font-medium">{rupture.nom}</span>
                  <span className="flex flex-wrap items-center gap-2 text-sm text-texte-doux">
                    <Badge>{LIBELLES_CIBLES[rupture.cibleType]}</Badge>
                    {rupture.motif}
                    {" · "}
                    {rupture.fin
                      ? `encore ${dureeRestante(rupture.fin)} (jusqu'au ${formaterDateHeure(rupture.fin, restaurant.fuseauHoraire)})`
                      : "jusqu'à remise en vente"}
                  </span>
                </div>
                <form action={leverRupture.bind(null, restaurant.id, rupture.id)}>
                  <Bouton
                    type="submit"
                    variante="secondaire"
                    aria-label={`Remettre en vente ${rupture.nom}`}
                  >
                    Remettre en vente
                  </Bouton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Carte>

      {consequences.length > 0 ? (
        <Carte>
          <TitreCarte>Aussi indisponible</TitreCarte>
          <DescriptionCarte>
            Ces éléments ne peuvent pas être commandés à cause d&apos;une autre rupture ou de leurs
            horaires de vente.
          </DescriptionCarte>
          <ul
            className="mt-4 flex flex-col gap-2 text-sm"
            aria-label="Indisponibles par effet de bord"
          >
            {consequences.map((element) => (
              <li key={`${element.cibleType}-${element.cibleId}`} className="flex flex-wrap gap-2">
                <Badge>{LIBELLES_CIBLES[element.cibleType]}</Badge>
                <span className="font-medium">{element.nom}</span>
                <span className="text-texte-doux">{element.motif}</span>
              </li>
            ))}
          </ul>
        </Carte>
      ) : null}
    </>
  );
}
