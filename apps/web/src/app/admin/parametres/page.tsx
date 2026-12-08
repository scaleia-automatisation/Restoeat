import type { Metadata } from "next";
import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { FormulaireParametresPlateforme } from "@/modules/admin/composants/formulaire-parametres-plateforme";
import { parametresPlateforme } from "@/modules/admin/requetes";

export const metadata: Metadata = { title: "Paramètres de la plateforme" };

export default async function PageParametresAdmin() {
  const parametres = await parametresPlateforme();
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
    </>
  );
}
