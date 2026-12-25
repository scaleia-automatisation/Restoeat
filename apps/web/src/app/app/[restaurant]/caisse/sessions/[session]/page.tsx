import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formaterMontant } from "@restoeat/shared";
import {
  Badge,
  Carte,
  Cellule,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import { cloturerSession } from "@/modules/caisses/actions";
import { caissesRestaurant, etatSession, sessionParId } from "@/modules/caisses/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Session de caisse" };

export default async function PageSessionCaisse({
  params,
}: {
  params: Promise<{ restaurant: string; session: string }>;
}) {
  const { restaurant: slug, session: sessionId } = await params;
  const contexte = await exigerContexte(slug, "encaissements.enregistrer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const session = /^[0-9a-f-]{36}$/.test(sessionId)
    ? await sessionParId(restaurant.id, sessionId)
    : null;
  if (!session) notFound();
  const [caisses, etat] = await Promise.all([
    caissesRestaurant(restaurant.id),
    session.fermee_le ? Promise.resolve([]) : etatSession(session.id),
  ]);
  const caisse = caisses.find((c) => c.id === session.caisse_id);
  const devise = restaurant.devise;
  const montant = (valeur: number) => formaterMontant(valeur, devise);
  const lignes = session.etat
    ? Object.entries(session.etat).map(([moyen, ligne]) => ({ moyen, ...ligne }))
    : etat.map((ligne) => ({ moyen: ligne.moyen_id, ...ligne, compte: null, ecart: null }));

  const totalAttendu = lignes.reduce((somme, ligne) => somme + Number(ligne.attendu), 0);
  const totalCompte = lignes.reduce((somme, ligne) => somme + Number(ligne.compte ?? 0), 0);
  const ecartTotal = Number(session.ecart_total ?? 0);
  // Le fond est compté dans les espèces attendues : sans ligne « Espèces », il n'est pas dans le total.
  const fondInclus = session.fond_initial > 0 && lignes.some((ligne) => ligne.code === "especes");

  return (
    <>
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        {caisse?.nom ?? "Caisse"}
        {session.fermee_le ? <Badge>Clôturée</Badge> : <Badge ton="succes">Ouverte</Badge>}
      </h1>
      <Carte>
        <TitreCarte>État par moyen de paiement</TitreCarte>
        <DescriptionCarte>
          Ouverte le {formaterDateHeure(session.ouverte_le, restaurant.fuseauHoraire)} avec{" "}
          {montant(session.fond_initial)} de fond (compté dans les espèces attendues).
          {session.fermee_le
            ? ` Clôturée le ${formaterDateHeure(session.fermee_le, restaurant.fuseauHoraire)}.`
            : ""}
        </DescriptionCarte>
        <Tableau aria-label="État de la caisse" className="mt-4">
          <thead>
            <tr>
              <EnTete>Moyen</EnTete>
              <EnTete>Attendu</EnTete>
              {session.fermee_le ? (
                <>
                  <EnTete>Compté</EnTete>
                  <EnTete>Écart</EnTete>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {lignes.map((ligne) => (
              <tr key={ligne.moyen}>
                <Cellule>{ligne.libelle}</Cellule>
                <Cellule>{montant(Number(ligne.attendu))}</Cellule>
                {session.fermee_le && ligne.compte !== null && ligne.ecart !== null ? (
                  <>
                    <Cellule>{montant(Number(ligne.compte))}</Cellule>
                    <Cellule
                      className={
                        Number(ligne.ecart) === 0 ? "text-succes" : "font-semibold text-danger"
                      }
                    >
                      {Number(ligne.ecart) > 0 ? "+" : ""}
                      {montant(Number(ligne.ecart))}
                    </Cellule>
                  </>
                ) : null}
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-red-600 text-lg font-bold">
            <tr>
              <Cellule className="text-white">Total</Cellule>
              <Cellule data-testid="total-attendu" className="text-white">
                {montant(totalAttendu)}
                {fondInclus ? (
                  <span className="block text-sm font-medium">
                    dont {montant(session.fond_initial)} de fond de caisse
                  </span>
                ) : null}
              </Cellule>
              {session.fermee_le ? (
                <>
                  <Cellule className="text-white">{montant(totalCompte)}</Cellule>
                  <Cellule className="text-white">
                    {ecartTotal > 0 ? "+" : ""}
                    {montant(ecartTotal)}
                  </Cellule>
                </>
              ) : null}
            </tr>
          </tfoot>
        </Tableau>
        {session.fermee_le ? (
          <p className="mt-3 font-semibold" data-testid="ecart-total">
            Écart total : {ecartTotal > 0 ? "+" : ""}
            {montant(ecartTotal)}
            {session.commentaire ? ` · ${session.commentaire}` : ""}
          </p>
        ) : null}
      </Carte>
      {session.fermee_le ? null : (
        <Carte>
          <TitreCarte>Clôturer ma caisse</TitreCarte>
          <DescriptionCarte>
            Comptez ce que vous avez réellement pour chaque moyen de paiement. L&apos;écart avec
            l&apos;attendu est enregistré et ne peut plus être modifié. Une case vide compte pour 0.
          </DescriptionCarte>
          <div className="mt-4">
            <FormulaireSimple
              action={cloturerSession.bind(
                null,
                restaurant.id,
                session.id,
                etat.map((ligne) => ligne.moyen_id),
              )}
              nom="Clôturer ma caisse"
              libelleBouton="Clôturer"
              champs={[
                ...etat.map((ligne) => ({
                  type: "texte" as const,
                  name: `compte_${ligne.moyen_id}`,
                  libelle: `${ligne.libelle} compté`,
                  montant: devise,
                })),
                {
                  type: "texte" as const,
                  name: "prenom",
                  libelle: "Prénom",
                  autoComplete: "given-name",
                },
                {
                  type: "texte" as const,
                  name: "code",
                  libelle: "Code employé",
                  inputMode: "numeric" as const,
                  secret: true,
                },
              ]}
            />
          </div>
        </Carte>
      )}
    </>
  );
}
