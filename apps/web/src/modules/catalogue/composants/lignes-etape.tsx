"use client";

import { useEffect, useState, useTransition } from "react";
import { Copy, X } from "lucide-react";
import {
  completerMontant,
  formaterMontantDeuxDecimales,
  montantDeuxDecimales,
  prixChoix,
  schemaLigneEtape,
  type Devise,
} from "@restoeat/shared";
import { cn } from "@/lib/cn";
import { erreurSimple, type EtatFormulaire } from "@/lib/formulaire";
import { Modale } from "@/components/ui";
import type { SaisieLigne } from "../compositions";
import type { ChoixEtape } from "../requetes";
import { AjoutAUneEtape, type CatalogueEtapes } from "./ajout-a-une-etape";
import { VignetteArticle } from "./vignette-article";

/** Une autre partie de la page vient de changer les réglages d'une étape. */
const ETAPE_MODIFIEE = "restoeat:etape-modifiee";

const CHAMPS = [
  { cle: "prix", libelle: "Prix de base", mode: "decimal", aide: "Vide = inclus" },
  {
    cle: "prixSup",
    libelle: "Prix supplément",
    mode: "decimal",
    aide: "Prix de chaque unité en plus",
  },
  {
    cle: "nombreSup",
    libelle: "Nbre sup maxi",
    mode: "numeric",
    aide: "Maximum d'unités en plus",
  },
  {
    cle: "quantiteSup",
    libelle: "Qté ajout sup",
    mode: "numeric",
    aide: "Le supplément s'applique à partir de cette quantité",
  },
] as const;

type CleChamp = (typeof CHAMPS)[number]["cle"];

/** Prix à deux décimales ; une quantité vidée prend sa valeur de départ. */
function completer(cle: CleChamp, valeur: string, devise: Devise): string {
  if (cle === "prix" || cle === "prixSup") return completerMontant(valeur || "0", devise, true);
  if (cle === "nombreSup") return valeur.trim() || "0";
  return ["", "0"].includes(valeur.trim()) ? "1" : valeur.trim();
}

function saisieInitiale(choix: ChoixEtape, devise: Devise): SaisieLigne {
  return {
    id: choix.id,
    prix: montantDeuxDecimales(choix.prixSupplement, devise),
    quantite: String(choix.quantiteIncluse),
    nombreSup: String(choix.quantiteMax - choix.quantiteIncluse),
    // Un choix d'avant les prix par ligne coûte le même prix à chaque unité.
    prixSup: montantDeuxDecimales(choix.prixQuantiteSup ?? choix.prixSupplement, devise),
    quantiteSup: String(choix.seuilSupplement ?? choix.quantiteIncluse + 1),
  };
}

/** Ce que la ligne donnera pour le client, en une phrase. */
function resume(saisie: SaisieLigne, devise: Devise): string | null {
  const analyse = schemaLigneEtape(devise).safeParse(saisie);
  if (!analyse.success) return null;
  const { prix, quantite, nombreSup, prixSup, quantiteSup } = analyse.data;
  const maximum = quantite + nombreSup;
  const premier = prixChoix(
    {
      prixSupplement: prix,
      quantiteMax: maximum,
      quantiteIncluse: quantite,
      prixQuantiteSup: prixSup,
      seuilSupplement: quantiteSup,
    },
    quantite,
  );
  const tarif = premier === 0 ? "Inclus" : formaterMontantDeuxDecimales(premier, devise);
  const base = quantite === 1 ? tarif : `${tarif} (quantité servie : ${quantite})`;
  if (nombreSup === 0) return `${base}, 1 seul possible.`;
  if (prixSup === 0 || quantiteSup > maximum) {
    return `${base}, jusqu'à ${maximum} sans payer plus.`;
  }
  return `${base}, puis + ${formaterMontantDeuxDecimales(prixSup, devise)} par unité à partir de ${Math.max(quantiteSup, quantite + 1)}, ${maximum} au maximum.`;
}

/** Lignes d'une étape : un article par ligne, avec Prix de base, Prix supplément, Nbre sup maxi et Qté ajout sup. La quantité servie est de 1. */
export function LignesEtape({
  etapeId,
  titre,
  devise,
  choix,
  catalogue,
  enregistrer,
  supprimer,
  dupliquerGroupe,
}: {
  etapeId: string;
  titre: string;
  devise: Devise;
  choix: ChoixEtape[];
  /** Produits et étapes où copier un groupe. */
  catalogue: CatalogueEtapes;
  enregistrer: (lignes: SaisieLigne[]) => Promise<EtatFormulaire>;
  supprimer: (choixId: string) => Promise<void>;
  dupliquerGroupe: (
    source: { etapeId: string; groupeId: string },
    produitId: string,
    etape: string | { titre: string; choixMin: string },
  ) => Promise<EtatFormulaire>;
}) {
  // Ce qui a été tapé reste affiché ; un article ajouté entre-temps apparaît aussitôt.
  const [saisies, setSaisies] = useState<Record<string, SaisieLigne>>({});
  const [enregistrees, setEnregistrees] = useState<Record<string, SaisieLigne>>({});
  const [etat, setEtat] = useState<EtatFormulaire>(null);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [enCours, demarrer] = useTransition();
  // Réglages d'avant « Appliquer à tous », pour pouvoir revenir en arrière.
  const [avantCopie, setAvantCopie] = useState<SaisieLigne[] | null>(null);
  const [groupeACopier, setGroupeACopier] = useState<{ id: string; nom: string } | null>(null);

  // Un groupe copié ici depuis une autre étape : on oublie la saisie locale, devenue ancienne.
  useEffect(() => {
    function oublier(evenement: Event) {
      if ((evenement as CustomEvent<string>).detail !== etapeId) return;
      setSaisies({});
      setEnregistrees({});
      setErreurs({});
      setEtat(null);
      setAvantCopie(null);
    }
    window.addEventListener(ETAPE_MODIFIEE, oublier);
    return () => window.removeEventListener(ETAPE_MODIFIEE, oublier);
  }, [etapeId]);

  if (choix.length === 0) {
    return <p className="mt-3 text-sm text-texte-doux">Aucun article pour l&apos;instant.</p>;
  }

  const saisieDe = (ligne: ChoixEtape) => saisies[ligne.id] ?? saisieInitiale(ligne, devise);

  function changer(ligne: ChoixEtape, cle: CleChamp, valeur: string) {
    setSaisies((actuelles) => ({
      ...actuelles,
      [ligne.id]: { ...saisieDe(ligne), [cle]: valeur },
    }));
    setErreurs((actuelles) => ({ ...actuelles, [`${ligne.id}.${cle}`]: "" }));
    setEtat(null);
    setAvantCopie(null);
  }

  /** Enregistre plusieurs lignes d'un coup et montre leurs nouvelles valeurs. */
  function remplacer(lignes: SaisieLigne[], message: string, precedentes: SaisieLigne[] | null) {
    demarrer(async () => {
      const resultat = await enregistrer(lignes).catch(() => null);
      if (!resultat?.ok) {
        setEtat(
          resultat ??
            erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Vérifiez internet."),
        );
        return;
      }
      const parId = Object.fromEntries(lignes.map((ligne) => [ligne.id, ligne]));
      setSaisies((actuelles) => ({ ...actuelles, ...parId }));
      setEnregistrees((actuelles) => ({ ...actuelles, ...parId }));
      setErreurs((actuelles) =>
        Object.fromEntries(
          Object.entries(actuelles).filter(([chemin]) => !(chemin.split(".")[0]! in parId)),
        ),
      );
      setEtat({ ok: true, message });
      setAvantCopie(precedentes);
    });
  }

  /** Copie les quatre réglages d'un article sur les autres articles affichés avec lui. */
  function appliquerATous(modele: ChoixEtape, autres: ChoixEtape[]) {
    const saisie = saisieDe(modele);
    if (!schemaLigneEtape(devise).safeParse(saisie).success) {
      setEtat(
        erreurSimple("DONNEES_INVALIDES", `Corrigez d'abord les réglages de « ${modele.nom} ».`),
      );
      return;
    }
    remplacer(
      autres.map((ligne) => ({ ...saisie, id: ligne.id })),
      `Réglages de « ${modele.nom} » appliqués à ${autres.length} autre${autres.length > 1 ? "s" : ""} article${autres.length > 1 ? "s" : ""}.`,
      autres.map((ligne) => enregistrees[ligne.id] ?? saisieInitiale(ligne, devise)),
    );
  }

  /** En quittant un champ : la saisie est complétée, puis la ligne s'enregistre si elle a changé. */
  function quitter(ligne: ChoixEtape, cle: CleChamp) {
    const avant = saisieDe(ligne);
    const saisie = { ...avant, [cle]: completer(cle, avant[cle], devise) };
    if (saisie[cle] !== avant[cle]) {
      setSaisies((actuelles) => ({ ...actuelles, [ligne.id]: saisie }));
    }
    const reference = enregistrees[ligne.id] ?? saisieInitiale(ligne, devise);
    if (CHAMPS.every((champ) => saisie[champ.cle] === reference[champ.cle])) return;
    demarrer(async () => {
      const resultat = await enregistrer([saisie]).catch(() => null);
      setEtat(
        resultat ??
          erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Vérifiez internet."),
      );
      if (resultat?.ok) {
        setEnregistrees((actuelles) => ({ ...actuelles, [ligne.id]: saisie }));
      }
      // « 0.prix » désigne le prix de la ligne envoyée.
      const champs = Object.entries(resultat?.erreur?.champs ?? {});
      setErreurs((actuelles) => ({
        ...actuelles,
        ...Object.fromEntries(CHAMPS.map((champ) => [`${ligne.id}.${champ.cle}`, ""])),
        ...Object.fromEntries(
          champs.map(([chemin, message]) => [`${ligne.id}.${chemin.split(".")[1]}`, message]),
        ),
      }));
    });
  }

  const groupes = [...new Set(choix.map((ligne) => ligne.groupe))];
  const portee = (groupe: string | null) =>
    groupe
      ? "Appliquer à tous les articles du groupe"
      : groupes.length > 1
        ? "Appliquer à tous les articles hors groupe"
        : "Appliquer à tous les articles de l'étape";
  return (
    <div className="@container mt-3 flex flex-col gap-3">
      {groupes.map((groupe) => {
        const lignes = choix.filter((ligne) => ligne.groupe === groupe);
        const groupeId = lignes[0]?.groupeId;
        return (
          <div key={groupe ?? ""} className="flex flex-col gap-2">
            {groupe && groupeId ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="w-fit rounded-lg bg-marque-doux px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-texte">
                  Groupe {groupe}
                </p>
                <BoutonCopie
                  libelle={`Dupliquer le groupe ${groupe} vers une autre étape`}
                  onClick={() => setGroupeACopier({ id: groupeId, nom: groupe })}
                >
                  Dupliquer le groupe
                </BoutonCopie>
              </div>
            ) : null}
            <ul
              className="flex flex-col gap-2"
              aria-label={groupe ? `Articles de ${titre}, groupe ${groupe}` : `Choix de ${titre}`}
            >
              {lignes.map((ligne) => {
                const saisie = saisieDe(ligne);
                const messages = CHAMPS.map(({ cle }) => erreurs[`${ligne.id}.${cle}`]).filter(
                  Boolean,
                );
                return (
                  <li key={ligne.id} className="rounded-xl bg-surface-relief p-2">
                    <div className="grid grid-cols-4 gap-x-3 gap-y-2 @2xl:grid-cols-[minmax(8rem,1fr)_7rem_7rem_7rem_7rem_2rem] @2xl:gap-2">
                      <div className="col-span-3 flex min-w-0 items-center gap-2 @2xl:col-span-1 @2xl:self-center">
                        <VignetteArticle image={ligne.image} className="size-10 rounded-lg" />
                        <span className="min-w-0 break-words text-sm font-medium">{ligne.nom}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => demarrer(() => supprimer(ligne.id))}
                        aria-label={`Supprimer le choix ${ligne.nom}`}
                        title="Retirer de l'étape"
                        className="flex size-9 items-center justify-center justify-self-end rounded-lg text-texte-doux hover:bg-surface hover:text-danger @2xl:order-last @2xl:size-8 @2xl:self-center"
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                      {CHAMPS.map(({ cle, libelle, mode, aide }) => (
                        <label
                          key={cle}
                          className="col-span-2 flex min-w-0 flex-col gap-0.5 @2xl:col-span-1"
                        >
                          <span className="text-xs font-medium">{libelle}</span>
                          <input
                            value={saisie[cle]}
                            inputMode={mode}
                            aria-label={`${libelle} de ${ligne.nom}`}
                            aria-describedby={`aide-${cle}-${ligne.id}`}
                            aria-invalid={erreurs[`${ligne.id}.${cle}`] ? true : undefined}
                            onFocus={(evenement) => evenement.target.select()}
                            onChange={(evenement) => changer(ligne, cle, evenement.target.value)}
                            onBlur={() => quitter(ligne, cle)}
                            onKeyDown={(evenement) => {
                              if (evenement.key === "Enter") evenement.currentTarget.blur();
                            }}
                            className={cn(
                              "h-10 w-full min-w-0 rounded-lg border border-bordure bg-surface px-1.5 text-right text-sm tabular-nums",
                              "focus:border-marque focus:outline-none focus:ring-4 focus:ring-focus",
                              erreurs[`${ligne.id}.${cle}`] && "border-danger",
                            )}
                          />
                          <span
                            id={`aide-${cle}-${ligne.id}`}
                            className="text-[0.7rem] leading-tight text-texte-doux"
                          >
                            {aide}
                          </span>
                        </label>
                      ))}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      {messages.length > 0 ? (
                        <p className="text-sm text-danger">{messages.join(" ")}</p>
                      ) : (
                        <p className="text-xs text-texte-doux">{resume(saisie, devise)}</p>
                      )}
                      {lignes.length > 1 ? (
                        <BoutonCopie
                          libelle={`${portee(groupe)} les réglages de ${ligne.nom}`}
                          disabled={enCours}
                          onClick={() =>
                            appliquerATous(
                              ligne,
                              lignes.filter((autre) => autre.id !== ligne.id),
                            )
                          }
                        >
                          {portee(groupe)}
                        </BoutonCopie>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        <p
          role="status"
          className={cn("text-sm text-texte-doux", !enCours && etat?.ok === false && "text-danger")}
        >
          {enCours
            ? "Enregistrement…"
            : etat?.ok
              ? etat.message
              : (etat?.erreur?.message ?? "Vos changements s'enregistrent tout seuls.")}
        </p>
        {avantCopie && !enCours ? (
          <button
            type="button"
            onClick={() => remplacer(avantCopie, "Réglages précédents remis.", null)}
            className="rounded text-sm font-medium text-marque underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
          >
            Annuler
          </button>
        ) : null}
      </div>
      {groupeACopier ? (
        <Modale
          ouverte
          titre={`Dupliquer le groupe « ${groupeACopier.nom} »`}
          onFermer={() => setGroupeACopier(null)}
        >
          <AjoutAUneEtape
            catalogue={{
              ...catalogue,
              // Le groupe est déjà dans cette étape.
              produits: catalogue.produits.map((produit) => ({
                ...produit,
                etapes: produit.etapes.filter((etape) => etape.valeur !== etapeId),
              })),
            }}
            ajouter={async (produitId, etape) => {
              const resultat = await dupliquerGroupe(
                { etapeId, groupeId: groupeACopier.id },
                produitId,
                etape,
              );
              if (resultat?.ok && typeof etape === "string") {
                window.dispatchEvent(new CustomEvent(ETAPE_MODIFIEE, { detail: etape }));
              }
              return resultat;
            }}
            libelle="Les articles du groupe sont copiés avec leurs réglages. Un article déjà dans l'étape prend ces réglages."
            bouton="Dupliquer le groupe"
            suite="Les prix et les quantités ont été copiés aussi."
            lien="Voir le produit"
            onFermer={() => setGroupeACopier(null)}
          />
        </Modale>
      ) : null}
    </div>
  );
}

/** Petit bouton « copier » à côté d'un article ou d'un groupe. */
function BoutonCopie({
  libelle,
  children,
  ...props
}: {
  libelle: string;
  children: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={libelle}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-left text-xs font-medium text-marque hover:bg-surface focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus disabled:opacity-50"
      {...props}
    >
      <Copy className="size-3.5 shrink-0" aria-hidden />
      {children}
    </button>
  );
}
