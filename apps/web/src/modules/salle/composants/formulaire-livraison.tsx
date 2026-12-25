"use client";

import { useActionState, useRef } from "react";
import { DEVISES, montantPourSaisie, type Devise } from "@restoeat/shared";
import { Bouton, Champ, ChampMontant, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { CaseACocher } from "@/modules/catalogue/composants/case-a-cocher";
import type { QuartierReglage } from "@/modules/lieux/requetes";
import type { ReglageModeCommande } from "../requetes";
import { ChampQuartiers } from "./champ-quartiers";
import { optionsDelai, optionsNombre, suite } from "@/lib/options-nombre";

const RAYONS_KM = [...suite(1, 10), 12, 15, 20, 25, 30];

/** Réglages du mode « Livraison » : délai, minimum, quartiers livrés et leur prix, remise. */
export function FormulaireLivraison({
  action: actionServeur,
  reglage,
  devise,
  ville,
  quartiers,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  reglage: ReglageModeCommande;
  devise: Devise;
  /** Ville de la liste ; `null` : ville absente ou saisie à la main, sans quartiers. */
  ville: string | null;
  quartiers: QuartierReglage[];
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const refFrais = useRef<HTMLDivElement>(null);
  const saisies = etat && !etat.ok ? etat.valeurs : undefined;
  const symbole = DEVISES[devise].symbole;
  const saisieMontant = (montant: number) =>
    montant === 0 ? "" : montantPourSaisie(montant, devise);
  const texte = (name: string, defaut: string) => ({
    name,
    defaultValue: saisies?.[name] ?? defaut,
    erreur: erreurChamp(etat, name),
  });

  return (
    <form
      action={action}
      className="flex flex-col gap-4"
      noValidate
      aria-label="Réglages Livraison"
      key={etat ? JSON.stringify(etat) : "initial"}
    >
      <RetourFormulaire etat={etat} />
      <CaseACocher
        libelle="Actif"
        name="actif"
        defaultChecked={saisies ? saisies.actif === "on" : reglage.actif}
      />
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-3">
        <Selection
          libelle="Délai minimum"
          options={optionsDelai(reglage.delaiMinimum)}
          {...texte("delaiMinimum", String(reglage.delaiMinimum))}
        />
        <ChampMontant
          libelle={`Minimum (${symbole})`}
          devise={devise}
          {...texte("minimumCommande", saisieMontant(reglage.minimumCommande))}
        />
        <div ref={refFrais}>
          <ChampMontant
            libelle={`Frais (${symbole})`}
            devise={devise}
            aide={ville ? "Prix proposé quand vous cochez un quartier." : undefined}
            {...texte("fraisLivraison", saisieMontant(reglage.fraisLivraison))}
          />
        </div>
      </div>
      {ville ? (
        <ChampQuartiers
          quartiers={quartiers}
          devise={devise}
          ville={ville}
          saisie={saisies?.quartiers}
          erreur={erreurChamp(etat, "quartiers")}
          prixPropose={() => refFrais.current?.querySelector("input")?.value ?? ""}
          ancienneZone={reglage.zoneLivraison}
        />
      ) : (
        <p className="text-sm text-texte-doux">
          Pour choisir les quartiers livrés, indiquez d&apos;abord la ville du restaurant dans «
          Informations du restaurant ».
        </p>
      )}
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
        <Selection
          libelle="Rayon de livraison"
          options={[
            { valeur: "", libelle: "Sans limite" },
            ...optionsNombre(
              RAYONS_KM,
              (km) => `${String(km).replace(".", ",")} km`,
              reglage.rayonKm,
            ),
          ]}
          aide="Refuse les adresses plus éloignées quand le client partage sa position."
          {...texte(
            "rayonKm",
            reglage.rayonKm === null ? "" : String(reglage.rayonKm).replace(".", ","),
          )}
        />
        <Champ
          libelle="Modalités de remise"
          aide="Par exemple : le livreur vous appelle à l'arrivée, paiement à la livraison."
          {...texte("modalitesRemise", reglage.modalitesRemise)}
        />
      </div>
      <Bouton type="submit" variante="secondaire" enCours={enCours} className="self-start">
        Enregistrer
      </Bouton>
    </form>
  );
}
