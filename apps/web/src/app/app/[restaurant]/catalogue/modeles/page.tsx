import type { Metadata } from "next";
import Link from "next/link";
import { Alerte, Carte, DescriptionCarte } from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { ActionsModele } from "@/modules/catalogue/composants/actions-modele";
import { EnTeteCatalogue } from "@/modules/catalogue/composants/en-tete-catalogue";
import { TitreBloc } from "@/modules/catalogue/composants/titre-bloc";
import { modelesProduit } from "@/modules/catalogue/requetes";
import { resumeConfiguration } from "@/modules/catalogue/resume-modele";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Mes modèles" };

/** Modèles de produit du restaurant : les voir, les renommer, les supprimer (R5.21). */
export default async function PageModeles({ params }: { params: Promise<{ restaurant: string }> }) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "catalogue.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [modeles, fonctionnalites] = await Promise.all([
    modelesProduit(restaurant.id),
    fonctionnalitesRestaurant(restaurant.id),
  ]);
  const actifs = fonctionnalites.some(
    ({ code, active }) => code === "duplication_avancee" && active,
  );
  return (
    <>
      <EnTeteCatalogue slug={slug} actif="modeles" />
      {actifs ? null : (
        <Alerte>Enregistrer et importer des modèles est réservé à la formule Premium.</Alerte>
      )}
      <Carte role="region" aria-label="Mes modèles">
        <TitreBloc>Mes modèles</TitreBloc>
        <DescriptionCarte>
          {modeles.length === 0
            ? "Aucun modèle pour le moment. Ouvrez un produit déjà configuré et appuyez sur « Enregistrer comme modèle »."
            : "Pour utiliser un modèle, ouvrez un produit et appuyez sur « Importer un modèle »."}
        </DescriptionCarte>
        {modeles.length > 0 ? (
          <ul aria-label="Mes modèles" className="mt-4 flex flex-col gap-2">
            {modeles.map((modele) => (
              <li
                key={modele.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-bordure p-3"
              >
                <div className="min-w-0 flex-1 basis-60">
                  <h3 className="break-words font-semibold">{modele.nom}</h3>
                  <p className="text-sm">{resumeConfiguration(modele.contenu)}</p>
                  {modele.etapes.length > 0 ? (
                    <p className="break-words text-sm text-texte-doux">
                      Étapes : {modele.etapes.join(", ")}
                    </p>
                  ) : null}
                  <p className="break-words text-sm text-texte-doux">
                    Enregistré le {formaterDateHeure(modele.majLe, restaurant.fuseauHoraire)}
                    {modele.origine ? (
                      <>
                        {" "}
                        depuis{" "}
                        <Link
                          href={`/app/${slug}/catalogue/produits/${modele.origine.id}`}
                          className="font-medium text-marque hover:underline"
                        >
                          {modele.origine.nom}
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
                <ActionsModele
                  restaurantId={restaurant.id}
                  modele={{ id: modele.id, nom: modele.nom }}
                />
              </li>
            ))}
          </ul>
        ) : null}
      </Carte>
    </>
  );
}
