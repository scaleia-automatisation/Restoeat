import type { Devise } from "@restoeat/shared";
import { BandeauCarte, Carte, DescriptionCarte } from "@/components/ui";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import {
  ajouterMotifRemise,
  ajouterProfilRemise,
  enregistrerProfilRemise,
  supprimerMotifRemise,
  supprimerProfilRemise,
} from "../actions";
import { motifsRemise, profilsRemise } from "../requetes";
import { LigneProfilRemise } from "./ligne-profil-remise";
import { OngletsRemise } from "./onglets-remise";

/** Paramètres : remise de chaque profil, et motifs des remises rapides (R9.21). */
export async function SectionRemises({
  restaurantId,
  devise,
}: {
  restaurantId: string;
  devise: Devise;
}) {
  const [profils, motifs] = await Promise.all([
    profilsRemise(restaurantId),
    motifsRemise(restaurantId),
  ]);
  return (
    <Carte id="remises" className="scroll-mt-20">
      <BandeauCarte>Remise</BandeauCarte>
      <OngletsRemise
        profils={
          <>
            <DescriptionCarte>
              Choisissez la remise de chaque profil : elle apparaît alors à la caisse et au
              comptoir. Sur la fiche d&apos;un client, choisissez son profil : la caisse applique sa
              remise toute seule. Un choix s&apos;enregistre tout de suite.
            </DescriptionCarte>
            <ul
              className="mt-4 divide-y divide-bordure border-t border-bordure"
              aria-label="Profils de remise"
            >
              {profils.map((profil) => (
                <LigneProfilRemise
                  key={profil.id}
                  profil={profil}
                  devise={devise}
                  enregistrer={enregistrerProfilRemise.bind(null, restaurantId, profil.id)}
                  supprimer={supprimerProfilRemise.bind(null, restaurantId, profil.id)}
                />
              ))}
            </ul>
            <div className="border-t border-bordure pt-4">
              <FormulaireSimple
                action={ajouterProfilRemise.bind(null, restaurantId)}
                nom="Nouveau profil de remise"
                libelleBouton="Ajouter le profil"
                champs={[{ type: "texte", name: "nom", libelle: "Autre profil (ex. Étudiant)" }]}
              />
            </div>
          </>
        }
        motifs={
          <>
            <DescriptionCarte>
              Pour une remise de 5, 10, 15 ou 20 %, l&apos;employé choisit un de ces motifs. Le
              client ne le voit pas.
            </DescriptionCarte>
            {motifs.length > 0 ? (
              <ul
                className="mt-4 divide-y divide-bordure border-t border-bordure"
                aria-label="Motifs de remise"
              >
                {motifs.map((motif) => (
                  <li key={motif.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 break-words font-medium">{motif.libelle}</span>
                    <form action={supprimerMotifRemise.bind(null, restaurantId, motif.id)}>
                      <button
                        type="submit"
                        className="h-11 rounded-lg px-3 text-sm text-texte-doux hover:text-danger"
                        aria-label={`Supprimer le motif ${motif.libelle}`}
                      >
                        Supprimer
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-alerte">
                Sans motif, les remises de 5, 10, 15 et 20 % ne sont pas proposées.
              </p>
            )}
            <div className="border-t border-bordure pt-4">
              <FormulaireSimple
                action={ajouterMotifRemise.bind(null, restaurantId)}
                nom="Nouveau motif de remise"
                libelleBouton="Ajouter le motif"
                champs={[{ type: "texte", name: "libelle", libelle: "Autre motif" }]}
              />
            </div>
          </>
        }
      />
    </Carte>
  );
}
