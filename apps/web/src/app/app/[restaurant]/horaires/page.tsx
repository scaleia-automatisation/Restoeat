import type { Metadata } from "next";
import { JOURS_SEMAINE, MODES_HORAIRE } from "@restoeat/shared";
import { Alerte, Badge, Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import {
  ajouterFermeture,
  ajouterPlageHoraire,
  fermerCommandesEnLigne,
  supprimerFermeture,
  supprimerPlageHoraire,
} from "@/modules/disponibilites/actions";
import { FormulaireFermeture } from "@/modules/disponibilites/composants/formulaire-fermeture";
import { FormulairePlage } from "@/modules/disponibilites/composants/formulaire-plage";
import { horairesRestaurant } from "@/modules/disponibilites/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Horaires" };

const LIBELLES_FERMETURES = {
  exceptionnelle: "Fermeture exceptionnelle",
  ferie: "Jour férié",
  vacances: "Vacances",
} as const;

export default async function PageHoraires({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "horaires.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const { plages, fermetures, commandesEnLigneFermeesJusquA, ouvert } = await horairesRestaurant(
    restaurant.id,
  );
  const fuseau = restaurant.fuseauHoraire;

  return (
    <>
      <h1 className="text-2xl font-bold">Horaires</h1>

      <Carte>
        <TitreCarte>En ce moment</TitreCarte>
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Ouvert maintenant">
          {MODES_HORAIRE.map((mode) => (
            <li key={mode.valeur}>
              <Badge ton={ouvert[mode.valeur] ? "succes" : "neutre"}>
                {mode.libelle} : {ouvert[mode.valeur] ? "ouvert" : "fermé"}
              </Badge>
            </li>
          ))}
        </ul>
      </Carte>

      <Carte>
        <TitreCarte>Fermer les commandes en ligne</TitreCarte>
        <DescriptionCarte>
          En cas de rush ou d&apos;imprévu : les clients ne peuvent plus commander en ligne (click
          &amp; collect et livraison). La caisse continue de fonctionner.
        </DescriptionCarte>
        {commandesEnLigneFermeesJusquA ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Alerte ton="alerte">
              Commandes en ligne fermées jusqu&apos;au{" "}
              {formaterDateHeure(commandesEnLigneFermeesJusquA, fuseau)}.
            </Alerte>
            <form action={fermerCommandesEnLigne.bind(null, restaurant.id, "rouvrir")}>
              <Bouton type="submit">Rouvrir maintenant</Bouton>
            </form>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            <form action={fermerCommandesEnLigne.bind(null, restaurant.id, "1h")}>
              <Bouton type="submit" variante="secondaire">
                Fermer 1 heure
              </Bouton>
            </form>
            <form action={fermerCommandesEnLigne.bind(null, restaurant.id, "3h")}>
              <Bouton type="submit" variante="secondaire">
                Fermer 3 heures
              </Bouton>
            </form>
          </div>
        )}
      </Carte>

      <Carte>
        <TitreCarte>Horaires d&apos;ouverture</TitreCarte>
        <DescriptionCarte>
          Chaque mode a ses propres horaires. Une plage peut passer minuit (par exemple 18:00 à
          02:00). Un mode sans aucune plage est considéré comme fermé.
        </DescriptionCarte>
        <div className="mt-4 flex flex-col gap-5">
          {MODES_HORAIRE.map((mode) => {
            const duMode = plages.filter((plage) => plage.mode === mode.valeur);
            return (
              <section key={mode.valeur} aria-label={`Horaires ${mode.libelle}`}>
                <h3 className="font-semibold">{mode.libelle}</h3>
                {duMode.length === 0 ? (
                  <p className="text-sm text-texte-doux">Aucune plage : fermé.</p>
                ) : (
                  <ul className="mt-1 flex flex-col gap-1 text-sm">
                    {JOURS_SEMAINE.map((jour) => {
                      const duJour = duMode.filter((plage) => plage.jour === jour.valeur);
                      if (duJour.length === 0) return null;
                      return (
                        <li key={jour.valeur} className="flex flex-wrap items-center gap-2">
                          <span className="w-24 font-medium">{jour.libelle}</span>
                          {duJour.map((plage) => (
                            <form
                              key={plage.id}
                              action={supprimerPlageHoraire.bind(null, restaurant.id, plage.id)}
                              className="inline-flex items-center gap-1 rounded-full bg-surface-relief px-3 py-1"
                            >
                              {plage.ouverture} – {plage.fermeture}
                              <button
                                type="submit"
                                className="ml-1 text-texte-doux hover:text-danger"
                                aria-label={`Supprimer ${jour.libelle} ${plage.ouverture} – ${plage.fermeture} (${mode.libelle})`}
                              >
                                ×
                              </button>
                            </form>
                          ))}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
        <div className="mt-6 border-t border-bordure pt-4">
          <FormulairePlage
            action={ajouterPlageHoraire.bind(null, restaurant.id)}
            avecMode
            nom="Nouvelle plage horaire"
            libelleBouton="Ajouter la plage"
          />
        </div>
      </Carte>

      <Carte>
        <TitreCarte>Fermetures exceptionnelles</TitreCarte>
        <DescriptionCarte>
          Jours fériés, vacances, travaux : le restaurant est fermé pour tous les modes, du premier
          au dernier jour inclus.
        </DescriptionCarte>
        {fermetures.length > 0 ? (
          <ul className="mt-4 divide-y divide-bordure" aria-label="Fermetures prévues">
            {fermetures.map((fermeture) => (
              <li
                key={fermeture.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="flex flex-col text-sm">
                  <span className="font-medium">
                    {LIBELLES_FERMETURES[fermeture.type]}
                    {fermeture.motif ? ` · ${fermeture.motif}` : ""}
                  </span>
                  <span className="text-texte-doux">
                    Du {formaterDateHeure(fermeture.debut, fuseau)} au{" "}
                    {formaterDateHeure(fermeture.fin, fuseau)}
                  </span>
                </div>
                <form action={supprimerFermeture.bind(null, restaurant.id, fermeture.id)}>
                  <Bouton type="submit" variante="secondaire">
                    Supprimer
                  </Bouton>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-4">
          <FormulaireFermeture action={ajouterFermeture.bind(null, restaurant.id)} />
        </div>
      </Carte>
    </>
  );
}
