import type { Metadata } from "next";
import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { FormulaireParametresPlateforme } from "@/modules/admin/composants/formulaire-parametres-plateforme";
import { parametresPlateforme } from "@/modules/admin/requetes";
import { FormulaireCoordonneesPaiement } from "@/modules/admin/composants/formulaire-coordonnees-paiement";
import { coordonneesPaiement } from "@/modules/abonnements/requetes";

export const metadata: Metadata = { title: "Paramètres de la plateforme" };

export default async function PageParametresAdmin() {
  const [parametres, paiement] = await Promise.all([parametresPlateforme(), coordonneesPaiement()]);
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
    </>
  );
}
