import type { Metadata } from "next";
import { LIBELLES_DEMANDE_RGPD, type TypeDemandeRgpd } from "@restoeat/shared";
import { Badge, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import {
  FormulairePurge,
  FormulaireTraitementDemande,
} from "@/modules/legal/composants/formulaires";
import { demandesRgpd } from "@/modules/legal/requetes";

export const metadata: Metadata = { title: "Données personnelles" };

const STATUTS = {
  recue: { libelle: "Reçue", ton: "alerte" },
  en_cours: { libelle: "En cours", ton: "info" },
  traitee: { libelle: "Traitée", ton: "succes" },
  refusee: { libelle: "Refusée", ton: "neutre" },
} as const;

export default async function PageAdminDonneesPersonnelles() {
  const demandes = await demandesRgpd();
  const ouvertes = demandes.filter((d) => d.statut === "recue" || d.statut === "en_cours");
  const closes = demandes.filter((d) => d.statut === "traitee" || d.statut === "refusee");
  return (
    <>
      <h1 className="text-2xl font-bold">Données personnelles</h1>
      <Carte>
        <TitreCarte>Demandes à traiter ({ouvertes.length})</TitreCarte>
        <DescriptionCarte>
          Répondez dans un délai d&apos;un mois. Répondez par e-mail à la personne, puis notez ici
          la réponse : elle la voit dans son compte.
        </DescriptionCarte>
        {ouvertes.length === 0 ? (
          <p className="mt-4 text-sm text-texte-doux">Aucune demande en attente.</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-4" aria-label="Demandes à traiter">
            {ouvertes.map((demande) => (
              <li
                key={demande.id}
                className="flex flex-col gap-3 rounded-xl border border-bordure p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{LIBELLES_DEMANDE_RGPD[demande.type as TypeDemandeRgpd]}</strong>
                  <Badge ton={STATUTS[demande.statut].ton}>{STATUTS[demande.statut].libelle}</Badge>
                </div>
                <p className="text-sm text-texte-doux">
                  {demande.email} · reçue le {formaterDateHeure(demande.creeLe)}
                </p>
                <p className="whitespace-pre-line text-sm">{demande.message}</p>
                <FormulaireTraitementDemande
                  demandeId={demande.id}
                  statut={demande.statut}
                  reponse={demande.reponse}
                />
              </li>
            ))}
          </ul>
        )}
      </Carte>
      {closes.length > 0 ? (
        <Carte>
          <TitreCarte>Demandes clôturées</TitreCarte>
          <ul className="mt-4 flex flex-col gap-2 text-sm" aria-label="Demandes clôturées">
            {closes.map((demande) => (
              <li
                key={demande.id}
                className="flex flex-wrap justify-between gap-2 border-b border-bordure pb-2"
              >
                <span>
                  {LIBELLES_DEMANDE_RGPD[demande.type as TypeDemandeRgpd]} · {demande.email}
                </span>
                <span className="text-texte-doux">
                  {STATUTS[demande.statut].libelle}
                  {demande.traiteeLe ? ` le ${formaterDateHeure(demande.traiteeLe)}` : null}
                </span>
              </li>
            ))}
          </ul>
        </Carte>
      ) : null}
      <Carte>
        <TitreCarte>Durées de conservation</TitreCarte>
        <DescriptionCarte>
          Supprime les tentatives de connexion de plus de 90 jours et les codes d&apos;appairage
          expirés, anonymise les fiches clients sans commande depuis 3 ans et les coordonnées des
          commandes de plus de 3 ans, et supprime les demandes clôturées depuis plus de 3 ans. À
          lancer une fois par mois. Chaque purge est journalisée.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulairePurge />
        </div>
      </Carte>
    </>
  );
}
