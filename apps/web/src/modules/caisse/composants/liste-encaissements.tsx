import { randomUUID } from "node:crypto";
import Link from "next/link";
import { formaterMontant, montantPourSaisie, type Devise } from "@restoeat/shared";
import { Badge } from "@/components/ui";
import { formaterHeure } from "@/lib/dates";
import { annulerEncaissement, modifierEncaissement } from "@/modules/caisse/actions";
import type { EncaissementCommande } from "@/modules/caisse/requetes";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";

const MOTIF_HABITUEL = "Erreur de saisie";
const STYLE_ACTION =
  "inline-flex h-9 cursor-pointer select-none items-center rounded-xl border border-bordure px-3 font-medium hover:bg-surface-relief";

function Ligne({
  ligne,
  devise,
  fuseau,
}: {
  ligne: EncaissementCommande;
  devise: Devise;
  fuseau: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-texte-doux">{formaterHeure(ligne.le, fuseau)}</span>
      <span className="font-medium">{ligne.moyen}</span>
      <span className={ligne.montant < 0 ? "text-danger" : "font-semibold"}>
        {formaterMontant(ligne.montant, devise)}
      </span>
      {ligne.payeur ? <Badge>{ligne.payeur}</Badge> : null}
      {ligne.reference ? <span className="text-texte-doux">réf. {ligne.reference}</span> : null}
      {ligne.rendu ? (
        <span className="text-texte-doux">
          reçu {formaterMontant(ligne.recu ?? 0, devise)}, rendu{" "}
          {formaterMontant(ligne.rendu, devise)}
        </span>
      ) : null}
      {ligne.estAnnulation ? <Badge ton="danger">Annulation : {ligne.motif}</Badge> : null}
      {ligne.annule ? <Badge ton="neutre">Annulé</Badge> : null}
    </div>
  );
}

/**
 * Encaissements en vigueur, avec « Modifier » et « Supprimer » pour qui peut corriger.
 * Rien ne s'efface en base (R9.7) : les lignes corrigées restent consultables, repliées.
 */
export function ListeEncaissements({
  restaurantId,
  slug,
  encaissements,
  moyens,
  devise,
  fuseau,
  peutCorriger,
  nom,
  dansGroupe = false,
}: {
  restaurantId: string;
  slug: string;
  encaissements: EncaissementCommande[];
  moyens: { id: string; libelle: string }[];
  devise: Devise;
  fuseau: string;
  peutCorriger: boolean;
  /** Nom accessible de la liste. */
  nom: string;
  /** Vrai sur l'écran du paiement groupé lui-même. */
  dansGroupe?: boolean;
}) {
  const enVigueur = encaissements.filter((ligne) => !ligne.annule && !ligne.estAnnulation);
  const corriges = encaissements.filter((ligne) => ligne.annule || ligne.estAnnulation);
  const options = moyens.map((moyen) => ({ valeur: moyen.id, libelle: moyen.libelle }));
  return (
    <>
      {enVigueur.length > 0 ? (
        <ul className="mt-4 flex flex-col divide-y divide-bordure" aria-label={nom}>
          {enVigueur.map((ligne) => (
            <li key={ligne.id} className="flex flex-col gap-2 py-3 text-sm">
              <Ligne ligne={ligne} devise={devise} fuseau={fuseau} />
              {ligne.regroupementId && !dansGroupe ? (
                <p className="text-texte-doux">
                  Paiement groupé : ce montant couvre plusieurs commandes.{" "}
                  <Link
                    href={`/app/${slug}/caisse/regroupements/${ligne.regroupementId}`}
                    className="font-medium text-marque hover:underline"
                  >
                    {peutCorriger ? "Voir, modifier ou supprimer" : "Voir le groupe"}
                  </Link>
                </p>
              ) : peutCorriger ? (
                <div className="flex flex-wrap items-start gap-2">
                  <details className="open:w-full">
                    <summary className={STYLE_ACTION}>Modifier</summary>
                    <div className="mt-3">
                      <FormulaireSimple
                        action={modifierEncaissement.bind(null, restaurantId, ligne.id)}
                        nom={`Modifier l'encaissement ${ligne.moyen}`}
                        libelleBouton="Enregistrer la modification"
                        varianteBouton="principal"
                        champs={[
                          { type: "cache", name: "cle", valeur: randomUUID() },
                          {
                            type: "liste",
                            name: "moyen",
                            libelle: "Nouveau moyen",
                            options,
                            defaut: ligne.moyenId,
                          },
                          {
                            type: "texte",
                            name: "montant",
                            libelle: "Nouveau montant",
                            inputMode: "decimal",
                            defaut: montantPourSaisie(ligne.recu ?? ligne.montant, devise),
                          },
                          {
                            type: "texte",
                            name: "motif",
                            libelle: "Motif",
                            defaut: MOTIF_HABITUEL,
                          },
                        ]}
                      />
                    </div>
                  </details>
                  <details className="open:w-full">
                    <summary className={`${STYLE_ACTION} text-danger`}>Supprimer</summary>
                    <div className="mt-3">
                      <p className="mb-3 text-texte-doux">
                        {formaterMontant(ligne.montant, devise)} reviendront dans le reste à payer.
                      </p>
                      <FormulaireSimple
                        action={annulerEncaissement.bind(null, restaurantId, ligne.id)}
                        nom={`Supprimer l'encaissement ${ligne.moyen}`}
                        libelleBouton="Confirmer la suppression"
                        champs={[
                          {
                            type: "texte",
                            name: "motif",
                            libelle: "Motif",
                            defaut: MOTIF_HABITUEL,
                          },
                        ]}
                      />
                    </div>
                  </details>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {corriges.length > 0 ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-texte-doux">Voir les corrections</summary>
          <ul className="mt-2 flex flex-col gap-2" aria-label="Corrections">
            {corriges.map((ligne) => (
              <li key={ligne.id}>
                <Ligne ligne={ligne} devise={devise} fuseau={fuseau} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}
