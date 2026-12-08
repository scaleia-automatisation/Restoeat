import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formaterMontant, montantPourSaisie } from "@restoeat/shared";
import { Badge, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { formaterHeure } from "@/lib/dates";
import { encaisserRegroupement } from "@/modules/caisse/actions";
import { moyensActifs, regroupementParId } from "@/modules/caisse/requetes";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import { LIBELLES_PAIEMENTS, type StatutPaiement } from "@/modules/commandes/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Paiement groupé" };

export default async function PageRegroupement({
  params,
}: {
  params: Promise<{ restaurant: string; regroupement: string }>;
}) {
  const { restaurant: slug, regroupement: regroupementId } = await params;
  const contexte = await exigerContexte(slug, "encaissements.enregistrer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [groupe, moyens] = await Promise.all([
    /^[0-9a-f-]{36}$/.test(regroupementId)
      ? regroupementParId(restaurant.id, regroupementId)
      : null,
    moyensActifs(restaurant.id),
  ]);
  if (!groupe) notFound();
  const devise = restaurant.devise;

  return (
    <>
      <Link
        href={`/app/${slug}/caisse`}
        className="text-sm font-medium text-marque hover:underline"
      >
        ← Caisse
      </Link>
      <h1 className="text-2xl font-bold">Paiement groupé</h1>
      <Carte>
        <TitreCarte>Commandes regroupées</TitreCarte>
        <DescriptionCarte>
          Les commandes restent séparées : chacune garde son numéro, ses produits et son historique.
        </DescriptionCarte>
        <ul className="mt-3 divide-y divide-bordure" aria-label="Commandes regroupées">
          {groupe.commandes.map((commande) => (
            <li
              key={commande.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <Link
                href={`/app/${slug}/commandes/${commande.id}`}
                className="font-semibold text-marque hover:underline"
              >
                Commande n° {commande.numero}
              </Link>
              <span className="flex items-center gap-2 text-sm">
                <Badge>{LIBELLES_PAIEMENTS[commande.statutPaiement as StatutPaiement]}</Badge>
                total {formaterMontant(commande.total, devise)} · reste{" "}
                {formaterMontant(commande.reste, devise)}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between border-t border-bordure pt-3 text-lg font-bold">
          <span>Reste à payer</span>
          <span data-testid="reste-groupe">{formaterMontant(groupe.reste, devise)}</span>
        </p>
      </Carte>
      {groupe.encaissements.length > 0 ? (
        <Carte>
          <TitreCarte>Encaissements du groupe</TitreCarte>
          <ul className="mt-2 text-sm" aria-label="Encaissements du groupe">
            {groupe.encaissements.map((ligne) => (
              <li key={ligne.id}>
                {formaterHeure(ligne.le, restaurant.fuseauHoraire)} · {ligne.moyen} ·{" "}
                {formaterMontant(ligne.montant, devise)}
                {ligne.rendu ? ` · rendu ${formaterMontant(ligne.rendu, devise)}` : ""}
              </li>
            ))}
          </ul>
        </Carte>
      ) : null}
      {groupe.statut === "ouvert" && groupe.reste > 0 ? (
        <Carte>
          <TitreCarte>Encaisser</TitreCarte>
          <div className="mt-3">
            <FormulaireSimple
              action={encaisserRegroupement.bind(null, restaurant.id, groupe.id)}
              nom="Encaissement groupé"
              libelleBouton="Encaisser"
              champs={[
                { type: "cache", name: "cle", valeur: randomUUID() },
                {
                  type: "liste",
                  name: "moyen",
                  libelle: "Moyen",
                  options: moyens.map((moyen) => ({ valeur: moyen.id, libelle: moyen.libelle })),
                },
                {
                  type: "texte",
                  name: "montant",
                  libelle: "Montant reçu",
                  inputMode: "decimal",
                  defaut: montantPourSaisie(groupe.reste, devise),
                },
                { type: "texte", name: "payeur", libelle: "Payeur (facultatif)" },
                { type: "texte", name: "reference", libelle: "Référence (facultatif)" },
              ]}
            />
          </div>
        </Carte>
      ) : (
        <Carte>
          <p className="font-semibold text-succes">Toutes les commandes du groupe sont payées.</p>
        </Carte>
      )}
    </>
  );
}
