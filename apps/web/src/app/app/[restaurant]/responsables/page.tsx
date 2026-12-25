import type { Metadata } from "next";
import { Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import { ajouterResponsable, supprimerResponsable } from "@/modules/caisses/actions";
import { responsablesRestaurant } from "@/modules/caisses/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Responsables" };

export default async function PageResponsables({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "parametres.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const responsables = await responsablesRestaurant(restaurant.id);
  return (
    <>
      <h1 className="text-2xl font-bold">Responsables</h1>
      <Carte>
        <TitreCarte>Qui reçoit le chiffre du jour ?</TitreCarte>
        <DescriptionCarte>
          Les responsables reçoivent le chiffre de la journée ou d&apos;une caisse, par e-mail ou
          par WhatsApp, depuis la page « Caisses et caisse globale ».
        </DescriptionCarte>
        {responsables.length > 0 ? (
          <ul className="mt-4 divide-y divide-bordure" aria-label="Responsables">
            {responsables.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span className="flex flex-col">
                  <span className="font-medium">
                    {r.prenom} {r.nom}
                  </span>
                  <span className="text-sm text-texte-doux">
                    {[r.email, r.whatsapp ? `WhatsApp ${r.whatsapp}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <form action={supprimerResponsable.bind(null, restaurant.id, r.id)}>
                  <Bouton type="submit" variante="secondaire" aria-label={`Retirer ${r.prenom}`}>
                    Retirer
                  </Bouton>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-texte-doux">Aucun responsable pour l&apos;instant.</p>
        )}
        <div className="mt-4">
          <FormulaireSimple
            action={ajouterResponsable.bind(null, restaurant.id)}
            nom="Nouveau responsable"
            libelleBouton="Ajouter"
            champs={[
              { type: "texte", name: "prenom", libelle: "Prénom" },
              { type: "texte", name: "nom", libelle: "Nom" },
              { type: "texte", name: "email", libelle: "E-mail" },
              {
                type: "texte",
                name: "whatsapp",
                libelle: "WhatsApp",
                aide: "Format international, ex. +221 77 123 45 67",
                aideACote: true,
              },
            ]}
          />
        </div>
      </Carte>
    </>
  );
}
