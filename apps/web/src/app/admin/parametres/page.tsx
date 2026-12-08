import type { Metadata } from "next";
import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { FormulaireParametresPlateforme } from "@/modules/admin/composants/formulaire-parametres-plateforme";
import { parametresPlateforme } from "@/modules/admin/requetes";
import { FormulaireCoordonneesPaiement } from "@/modules/admin/composants/formulaire-coordonnees-paiement";
import { coordonneesPaiement } from "@/modules/abonnements/requetes";
import { FormulaireInformationsLegales } from "@/modules/legal/composants/formulaire-informations-legales";
import { informationsLegales } from "@/modules/legal/requetes";

export const metadata: Metadata = { title: "Paramètres de la plateforme" };

export default async function PageParametresAdmin() {
  const [parametres, paiement, legal] = await Promise.all([
    parametresPlateforme(),
    coordonneesPaiement(),
    informationsLegales(),
  ]);
  return (
    <>
      <h1 className="text-2xl font-bold">Paramètres de la plateforme</h1>
      <Carte>
        <TitreCarte>Coordonnées du support et suspensions</TitreCarte>
        <DescriptionCarte>
          Affichées aux restaurants suspendus, avec le motif de la suspension.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireParametresPlateforme
            initial={{
              contactNom: parametres.contact.nom,
              contactEmail: parametres.contact.email ?? "",
              contactTelephone: parametres.contact.telephone ?? "",
              delaiGraceJours: String(parametres.delaiGraceJours),
            }}
          />
        </div>
      </Carte>
      <Carte>
        <TitreCarte>Coordonnées de paiement des abonnements</TitreCarte>
        <DescriptionCarte>
          Affichées aux restaurants sur leur page Abonnement pour payer par Mobile Money ou
          virement. Laissez vide ce que vous ne proposez pas.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireCoordonneesPaiement
            initial={{
              orangeMoney: paiement.orangeMoney ?? "",
              wave: paiement.wave ?? "",
              virement: paiement.virement ?? "",
            }}
          />
        </div>
      </Carte>
      <Carte>
        <TitreCarte>Informations légales</TitreCarte>
        <DescriptionCarte>
          Affichées dans les mentions légales, les conditions d&apos;utilisation et de vente et la
          politique de confidentialité. Un champ vide apparaît « à compléter ».
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireInformationsLegales
            initial={{
              raisonSociale: legal.raisonSociale,
              formeJuridique: legal.formeJuridique ?? "",
              capital: legal.capital ?? "",
              siege: legal.siege ?? "",
              registre: legal.registre ?? "",
              identifiantFiscal: legal.identifiantFiscal ?? "",
              directeurPublication: legal.directeurPublication ?? "",
              emailContact: legal.emailContact ?? "",
              emailDonnees: legal.emailDonnees ?? "",
              hebergeur: legal.hebergeur ?? "",
              hebergeurDonnees: legal.hebergeurDonnees ?? "",
            }}
          />
        </div>
      </Carte>
    </>
  );
}
