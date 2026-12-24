"use client";

import { useState, useTransition } from "react";
import { Clock, Plus, Trash2 } from "lucide-react";
import { JOURS_SEMAINE, libelleJours } from "@restoeat/shared";
import { Alerte, Badge, Bouton, ChampHeure, Modale } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { EtatFormulaire } from "@/lib/formulaire";

export interface Creneau {
  jours: number[];
  debut: string;
  fin: string;
}

const NOUVEAU: Creneau = { jours: [1, 2, 3, 4, 5, 6], debut: "12:00", fin: "14:00" };

/** Jours et heures d'ouverture d'une catégorie : résumé sur la ligne, réglage dans une fenêtre. */
export function HorairesCategorie({
  nom,
  creneaux,
  fermee,
  enregistrer,
}: {
  nom: string;
  creneaux: Creneau[];
  fermee: boolean;
  enregistrer: (creneaux: Creneau[]) => Promise<EtatFormulaire>;
}) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <Bouton
        variante="secondaire"
        taille="petite"
        onClick={() => setOuvert(true)}
        aria-label={`Horaires de ${nom}`}
      >
        <Clock className="size-4" aria-hidden />
        Horaires
      </Bouton>
      <span className="text-sm text-texte-doux">
        {creneaux.length === 0
          ? "Toujours ouverte"
          : creneaux
              .map(({ jours, debut, fin }) => `${libelleJours(jours)}, ${debut} – ${fin}`)
              .join(" · ")}
      </span>
      {creneaux.length === 0 ? null : fermee ? (
        <Badge ton="alerte">Fermée maintenant</Badge>
      ) : (
        <Badge ton="succes">Ouverte maintenant</Badge>
      )}
      {ouvert ? (
        <FenetreHoraires
          nom={nom}
          creneaux={creneaux}
          enregistrer={enregistrer}
          onFermer={() => setOuvert(false)}
        />
      ) : null}
    </div>
  );
}

function FenetreHoraires({
  nom,
  creneaux,
  enregistrer,
  onFermer,
}: {
  nom: string;
  creneaux: Creneau[];
  enregistrer: (creneaux: Creneau[]) => Promise<EtatFormulaire>;
  onFermer: () => void;
}) {
  const [lignes, setLignes] = useState(() =>
    (creneaux.length > 0 ? creneaux : [NOUVEAU]).map((creneau) => ({
      ...creneau,
      cle: crypto.randomUUID() as string,
    })),
  );
  const [etat, setEtat] = useState<EtatFormulaire>(null);
  const [enCours, demarrer] = useTransition();
  const erreur = (rang: number, champ: keyof Creneau) => etat?.erreur?.champs?.[`${rang}.${champ}`];

  const changer = (cle: string, valeurs: Partial<Creneau>) =>
    setLignes((actuelles) =>
      actuelles.map((ligne) => (ligne.cle === cle ? { ...ligne, ...valeurs } : ligne)),
    );

  function valider() {
    demarrer(async () => {
      try {
        const resultat = await enregistrer(
          lignes.map(({ jours, debut, fin }) => ({ jours, debut, fin })),
        );
        if (resultat?.ok) onFermer();
        else setEtat(resultat);
      } catch {
        setEtat({
          ok: false,
          erreur: {
            code: "SERVICE_INDISPONIBLE",
            message: "Horaires non enregistrés : la connexion a été perdue. Réessayez.",
          },
        });
      }
    });
  }

  return (
    <Modale
      ouverte
      titre={`Horaires : ${nom}`}
      onFermer={onFermer}
      actions={
        <Bouton taille="grande" className="w-full" onClick={valider} enCours={enCours}>
          Enregistrer les horaires
        </Bouton>
      }
    >
      <div className="flex max-h-[60dvh] flex-col gap-4 overflow-y-auto">
        {etat?.erreur ? <Alerte ton="danger">{etat.erreur.message}</Alerte> : null}
        <p className="text-sm text-texte-doux">
          La catégorie s&apos;ouvre et se ferme toute seule. Fermée, elle affiche « Bientôt de
          retour ».
        </p>
        {lignes.length === 0 ? (
          <p className="rounded-xl bg-surface-relief px-4 py-3 font-medium">
            Aucun horaire : la catégorie est toujours ouverte.
          </p>
        ) : null}
        {lignes.map((ligne, rang) => (
          <fieldset
            key={ligne.cle}
            aria-label={`Créneau ${rang + 1}`}
            className="flex min-w-0 flex-col gap-3 rounded-xl border border-bordure p-3"
          >
            <div className="grid grid-cols-7 gap-1">
              {JOURS_SEMAINE.map((jour) => {
                const choisi = ligne.jours.includes(jour.valeur);
                return (
                  <button
                    key={jour.valeur}
                    type="button"
                    aria-pressed={choisi}
                    aria-label={jour.libelle}
                    onClick={() =>
                      changer(ligne.cle, {
                        jours: choisi
                          ? ligne.jours.filter((valeur) => valeur !== jour.valeur)
                          : [...ligne.jours, jour.valeur],
                      })
                    }
                    className={cn(
                      "h-11 rounded-lg border text-sm font-semibold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
                      choisi
                        ? "border-marque bg-marque text-sur-marque"
                        : "border-bordure bg-surface text-texte-doux",
                    )}
                  >
                    {jour.libelle.slice(0, 3)}
                  </button>
                );
              })}
            </div>
            {erreur(rang, "jours") ? (
              <p className="text-sm text-danger">{erreur(rang, "jours")}</p>
            ) : null}
            <div className="flex items-end gap-3">
              <div className="min-w-0 flex-1">
                <ChampHeure
                  className="w-full"
                  libelle="Ouvre à"
                  value={ligne.debut}
                  erreur={erreur(rang, "debut")}
                  onChange={({ target }) => changer(ligne.cle, { debut: target.value })}
                />
              </div>
              <div className="min-w-0 flex-1">
                <ChampHeure
                  className="w-full"
                  libelle="Ferme à"
                  value={ligne.fin}
                  erreur={erreur(rang, "fin")}
                  onChange={({ target }) => changer(ligne.cle, { fin: target.value })}
                />
              </div>
              <button
                type="button"
                aria-label={`Supprimer le créneau ${rang + 1}`}
                title="Supprimer"
                onClick={() => {
                  setEtat(null);
                  setLignes((actuelles) => actuelles.filter(({ cle }) => cle !== ligne.cle));
                }}
                className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-bordure text-texte-doux hover:text-danger focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
              >
                <Trash2 className="size-5" aria-hidden />
              </button>
            </div>
          </fieldset>
        ))}
        {lignes.length < 14 ? (
          <Bouton
            variante="secondaire"
            onClick={() =>
              setLignes((actuelles) => [...actuelles, { ...NOUVEAU, cle: crypto.randomUUID() }])
            }
          >
            <Plus className="size-4" aria-hidden />
            Ajouter un créneau
          </Bouton>
        ) : null}
        <p className="text-xs text-texte-doux">
          Heures sur 24 h, à l&apos;heure du restaurant. De 00:00 à 00:00 : toute la journée.
        </p>
      </div>
    </Modale>
  );
}
