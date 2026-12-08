"use client";

import { useActionState } from "react";
import { LIBELLES_DEMANDE_RGPD, TYPES_DEMANDE_RGPD } from "@restoeat/shared";
import { Alerte, Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import {
  deposerDemandeRgpd,
  purgerDonnees,
  supprimerMonCompte,
  traiterDemandeRgpd,
} from "../actions";

const OPTIONS_TYPES = TYPES_DEMANDE_RGPD.map((type) => ({
  valeur: type,
  libelle: LIBELLES_DEMANDE_RGPD[type],
}));

function ZoneTexte({
  nom,
  libelle,
  etat,
  defaut,
  requis,
}: {
  nom: string;
  libelle: string;
  etat: EtatFormulaire;
  defaut?: string;
  requis?: boolean;
}) {
  const erreur = erreurChamp(etat, nom);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`champ-${nom}`} className="text-sm font-medium">
        {libelle}
      </label>
      <textarea
        id={`champ-${nom}`}
        name={nom}
        rows={4}
        maxLength={2000}
        required={requis}
        defaultValue={etat?.valeurs?.[nom] ?? defaut}
        aria-invalid={erreur ? true : undefined}
        aria-describedby={erreur ? `erreur-${nom}` : undefined}
        className="rounded-xl border border-bordure bg-surface px-3.5 py-2 text-base"
      />
      {erreur ? (
        <p id={`erreur-${nom}`} className="text-sm text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}

/** Demande liée aux données personnelles ; l'e-mail n'est demandé qu'aux visiteurs. */
export function FormulaireDemandeRgpd({ connecte }: { connecte: boolean }) {
  const [etat, action, enCours] = useActionState(deposerDemandeRgpd, null);
  if (etat?.ok) return <Alerte ton="succes">{etat.message}</Alerte>;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <Selection
        libelle="Type de demande"
        name="type"
        options={OPTIONS_TYPES}
        defaultValue={etat?.valeurs?.type ?? "acces"}
        erreur={erreurChamp(etat, "type")}
      />
      {connecte ? null : (
        <Champ
          libelle="Votre e-mail"
          name="email"
          type="email"
          autoComplete="email"
          required
          aide="Pour vous répondre et vérifier qu'il s'agit bien de vous."
          defaultValue={etat?.valeurs?.email}
          erreur={erreurChamp(etat, "email")}
        />
      )}
      <ZoneTexte nom="message" libelle="Précisez votre demande" etat={etat} requis />
      <Bouton type="submit" enCours={enCours} className="self-start">
        Envoyer ma demande
      </Bouton>
    </form>
  );
}

/** Suppression de son compte, confirmée en recopiant SUPPRIMER. */
export function FormulaireSuppressionCompte() {
  const [etat, action, enCours] = useActionState(supprimerMonCompte, null);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <Champ
        libelle="Pour confirmer, écrivez SUPPRIMER"
        name="confirmation"
        autoComplete="off"
        erreur={erreurChamp(etat, "confirmation")}
      />
      <Bouton type="submit" variante="danger" enCours={enCours} className="self-start">
        Supprimer définitivement mon compte
      </Bouton>
    </form>
  );
}

/** Traitement d'une demande par le Super Admin. */
export function FormulaireTraitementDemande({
  demandeId,
  statut,
  reponse,
}: {
  demandeId: string;
  statut: string;
  reponse: string | null;
}) {
  const [etat, action, enCours] = useActionState(traiterDemandeRgpd.bind(null, demandeId), null);
  return (
    <form action={action} className="flex flex-col gap-3" noValidate>
      <RetourFormulaire etat={etat} />
      <Selection
        libelle="Statut"
        name="statut"
        options={[
          { valeur: "en_cours", libelle: "En cours" },
          { valeur: "traitee", libelle: "Traitée" },
          { valeur: "refusee", libelle: "Refusée" },
        ]}
        defaultValue={etat?.valeurs?.statut ?? (statut === "recue" ? "en_cours" : statut)}
        erreur={erreurChamp(etat, "statut")}
      />
      <ZoneTexte
        nom="reponse"
        libelle="Réponse envoyée (obligatoire en cas de refus)"
        etat={etat}
        defaut={reponse ?? ""}
      />
      <Bouton type="submit" taille="petite" enCours={enCours} className="self-start">
        Enregistrer
      </Bouton>
    </form>
  );
}

/** Purge des données dont la durée de conservation est dépassée. */
export function FormulairePurge() {
  const [etat, action, enCours] = useActionState(purgerDonnees, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <RetourFormulaire etat={etat} />
      <Bouton type="submit" variante="secondaire" enCours={enCours} className="self-start">
        Lancer la purge
      </Bouton>
    </form>
  );
}
