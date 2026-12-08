"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { formaterMontant, type CommandeEnLigne, type Devise } from "@restoeat/shared";
import { Alerte, Bouton, Carte, Champ, Selection, TitreCarte } from "@/components/ui";
import {
  ecrirePanier,
  totalPanier,
  usePanier,
  type LignePanier,
} from "@/modules/marketplace/panier";

export type ResultatCommandeEnLigne = { ok: true; code: string } | { ok: false; message: string };

/** Panier et validation : retrait (click & collect), créneau, coordonnées. */
export function PanierEnLigne({
  slug,
  devise,
  creneaux,
  desQuePossible,
  delaiMinutes,
  passer,
}: {
  slug: string;
  devise: Devise;
  creneaux: { valeur: string; libelle: string }[];
  desQuePossible: boolean;
  delaiMinutes: number;
  passer: (saisie: CommandeEnLigne) => Promise<ResultatCommandeEnLigne>;
}) {
  const router = useRouter();
  const lignes = usePanier(slug);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const cle = useRef<string | null>(null);
  const montant = (valeur: number) => formaterMontant(valeur, devise);

  function changerQuantite(ligne: LignePanier, quantite: number) {
    ecrirePanier(
      slug,
      quantite <= 0
        ? lignes.filter((l) => l.cleLocale !== ligne.cleLocale)
        : lignes.map((l) =>
            l.cleLocale === ligne.cleLocale ? { ...l, quantite: Math.min(99, quantite) } : l,
          ),
    );
    cle.current = null;
  }

  function valider(formData: FormData) {
    setErreur(null);
    cle.current ??= crypto.randomUUID();
    const creneau = String(formData.get("creneau") ?? "");
    const saisie: CommandeEnLigne = {
      cle: cle.current,
      mode: "click_collect",
      programmeePour: creneau && creneau !== "asap" ? creneau : null,
      client: {
        prenom: String(formData.get("prenom") ?? ""),
        nom: String(formData.get("nom") ?? ""),
        telephone: String(formData.get("telephone") ?? ""),
      },
      instructions: String(formData.get("instructions") ?? ""),
      lignes: lignes.map((ligne) => ({
        produitId: ligne.produitId,
        varianteId: ligne.varianteId,
        quantite: ligne.quantite,
        instructions: ligne.instructions,
        options: ligne.options,
      })),
    };
    demarrer(async () => {
      const resultat = await passer(saisie);
      if (resultat.ok) {
        ecrirePanier(slug, []);
        router.push(`/suivi/${resultat.code}`);
      } else {
        setErreur(resultat.message);
      }
    });
  }

  if (lignes.length === 0) {
    return (
      <Carte>
        <p className="text-texte-doux">Votre panier est vide.</p>
        <Link
          href={`/restaurants/${slug}`}
          className="mt-3 inline-block font-medium text-marque hover:underline"
        >
          Voir la carte
        </Link>
      </Carte>
    );
  }

  const optionsCreneau = [
    ...(desQuePossible
      ? [
          {
            valeur: "asap",
            libelle: `Dès que possible${delaiMinutes > 0 ? ` (environ ${delaiMinutes} min)` : ""}`,
          },
        ]
      : []),
    ...creneaux,
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <Carte>
        <TitreCarte>Votre panier</TitreCarte>
        <ul className="mt-3 divide-y divide-bordure" aria-label="Panier">
          {lignes.map((ligne) => (
            <li
              key={ligne.cleLocale}
              className="flex flex-wrap items-start justify-between gap-3 py-3"
            >
              <span className="flex flex-col">
                <span className="font-medium">{ligne.nom}</span>
                {ligne.details.length > 0 ? (
                  <span className="text-sm text-texte-doux">{ligne.details.join(", ")}</span>
                ) : null}
                <span className="text-sm">{montant(ligne.prixUnitaire * ligne.quantite)}</span>
              </span>
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  className="size-9 rounded-lg border border-bordure"
                  aria-label={`Retirer un ${ligne.nom}`}
                  onClick={() => changerQuantite(ligne, ligne.quantite - 1)}
                >
                  −
                </button>
                <span
                  className="w-6 text-center font-semibold"
                  aria-label={`Quantité de ${ligne.nom}`}
                >
                  {ligne.quantite}
                </span>
                <button
                  type="button"
                  className="size-9 rounded-lg border border-bordure"
                  aria-label={`Ajouter un ${ligne.nom}`}
                  onClick={() => changerQuantite(ligne, ligne.quantite + 1)}
                >
                  +
                </button>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between text-lg font-bold">
          <span>Total</span>
          <span data-testid="total-panier">{montant(totalPanier(lignes))}</span>
        </p>
        <p className="mt-1 text-sm text-texte-doux">
          Paiement au restaurant, au moment du retrait. Aucun paiement en ligne.
        </p>
      </Carte>

      <Carte>
        <TitreCarte>Retrait au restaurant</TitreCarte>
        {optionsCreneau.length === 0 ? (
          <Alerte ton="alerte" className="mt-3">
            Le restaurant ne prend pas de commande à retirer pour le moment.
          </Alerte>
        ) : (
          <form
            action={valider}
            className="mt-3 flex flex-col gap-3"
            aria-label="Valider la commande"
            noValidate
          >
            <Selection libelle="Heure de retrait" name="creneau" options={optionsCreneau} />
            <Champ
              libelle="Prénom"
              name="prenom"
              autoComplete="given-name"
              required
              maxLength={60}
            />
            <Champ
              libelle="Nom (facultatif)"
              name="nom"
              autoComplete="family-name"
              maxLength={60}
            />
            <Champ
              libelle="Téléphone"
              name="telephone"
              type="tel"
              autoComplete="tel"
              required
              aide="Le restaurant vous appelle en cas de besoin."
            />
            <Champ libelle="Instructions (facultatif)" name="instructions" maxLength={500} />
            {erreur ? <Alerte ton="danger">{erreur}</Alerte> : null}
            <Bouton type="submit" taille="grande" enCours={enCours}>
              Valider la commande · {montant(totalPanier(lignes))}
            </Bouton>
          </form>
        )}
      </Carte>
    </div>
  );
}
