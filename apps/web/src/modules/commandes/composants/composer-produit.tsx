"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Pencil } from "lucide-react";
import {
  formaterMontant,
  formaterMontantDeuxDecimales,
  minimumEtape,
  prixChoix,
  prixUnitaire,
  quantiteComptee,
  verifierSelection,
  type ChoixSelectionne,
  type Devise,
} from "@restoeat/shared";
import { Bouton, Champ, Modale, VoileBientot } from "@/components/ui";
import { cn } from "@/lib/cn";
import { VignetteArticle } from "@/modules/catalogue/composants/vignette-article";
import type { EtapeCaisse, ProduitCaisse } from "../requetes";

export interface LignePanier {
  cleLocale: string;
  produitId: string;
  varianteId: string | null;
  quantite: number;
  instructions: string;
  options: ChoixSelectionne[];
  nom: string;
  details: string[];
  prixUnitaire: number;
}

type ChoixCaisse = EtapeCaisse["choix"][number];

const TITRE_VARIANTES = "Taille ou variante";

/**
 * Composition d'un produit comme sur une borne de commande : un écran par étape avec les photos
 * des articles, puis un récapitulatif. Un produit à une seule étape tient sur un seul écran.
 */
export function ComposerProduit({
  produit,
  devise,
  onAjouter,
  libelleAjout = "Ajouter au panier",
  initiale,
  epure = false,
  onFermer,
}: {
  produit: ProduitCaisse;
  devise: Devise;
  onAjouter: (ligne: Omit<LignePanier, "cleLocale">) => void;
  /** « Ajouter à ma commande » sur la borne. */
  libelleAjout?: string;
  /** Ligne du panier à modifier : on repart de ses choix, sur le récapitulatif. */
  initiale?: LignePanier;
  /** Borne du restaurant : présentation aérée, prix une seule fois à l'écran (R17.23). */
  epure?: boolean;
  onFermer: () => void;
}) {
  const [varianteId, setVarianteId] = useState<string | null>(
    initiale
      ? (produit.variantes.find((variante) => variante.id === initiale.varianteId)?.id ?? null)
      : (produit.variantes.find((variante) => variante.disponible)?.id ?? null),
  );
  const [selection, setSelection] = useState<ChoixSelectionne[]>(() => {
    // Un article retiré ou en rupture depuis l'ajout n'est pas repris.
    const possibles = new Set(
      produit.etapes.flatMap((etape) =>
        etape.choix.filter((choix) => choix.disponible).map((choix) => choix.id),
      ),
    );
    return (initiale?.options ?? []).filter((option) => possibles.has(option.choixId));
  });
  const [quantite, setQuantite] = useState(initiale?.quantite ?? 1);
  const [instructions, setInstructions] = useState(initiale?.instructions ?? "");
  // Les messages d'une étape n'apparaissent qu'après une tentative d'avancer.
  const [tentees, setTentees] = useState<readonly string[]>([]);
  // Fenêtre qui prévient qu'un choix manque avant de continuer.
  const [alerte, setAlerte] = useState<{ titre: string; message: string } | null>(null);
  const haut = useRef<HTMLDivElement>(null);

  // Une étape facultative sans aucun article n'a rien à montrer.
  const etapes = produit.etapes.filter(
    (etape) => etape.choix.length > 0 || minimumEtape(etape) > 0,
  );
  const titres = [
    ...(produit.variantes.length > 0 ? [TITRE_VARIANTES] : []),
    ...etapes.map((etape) => etape.titre),
  ];
  const parEtapes = titres.length > 1;
  const [ecran, setEcran] = useState(initiale && parEtapes ? titres.length : 0);
  const surRecapitulatif = !parEtapes || ecran === titres.length;
  const premiereEtape = produit.variantes.length > 0 ? 1 : 0;
  const etapeCourante = parEtapes && !surRecapitulatif ? etapes[ecran - premiereEtape] : undefined;

  const variante = produit.variantes.find((candidat) => candidat.id === varianteId) ?? null;
  const problemes = verifierSelection(etapes, selection);
  const prix = prixUnitaire(produit.prix, variante?.prix ?? null, etapes, selection);
  const montant = (valeur: number) =>
    epure ? formaterMontant(valeur, devise) : formaterMontantDeuxDecimales(valeur, devise);
  const parChoix = new Map(
    etapes.flatMap((etape) => etape.choix.map((choix) => [choix.id, choix] as const)),
  );

  // À chaque écran, on repart du haut et le lecteur d'écran annonce la nouvelle étape.
  useEffect(() => {
    if (!parEtapes) return;
    haut.current?.scrollIntoView({ block: "end" });
    haut.current?.focus({ preventScroll: true });
  }, [ecran, parEtapes]);

  function changer(etape: EtapeCaisse, choixId: string, nouvelle: number) {
    const idsEtape = new Set(etape.choix.map((choix) => choix.id));
    setSelection((actuelle) => {
      if (nouvelle > 0 && actuelle.some((choix) => choix.choixId === choixId)) {
        return actuelle.map((choix) =>
          choix.choixId === choixId ? { choixId, quantite: nouvelle } : choix,
        );
      }
      // Étape à choix unique : choisir un article remplace le précédent.
      const base = actuelle.filter((choix) =>
        etape.choixMax === 1 ? !idsEtape.has(choix.choixId) : choix.choixId !== choixId,
      );
      return nouvelle > 0 ? [...base, { choixId, quantite: nouvelle }] : base;
    });
  }

  /** Dit au client quoi faire quand une étape l'empêche de continuer. */
  function prevenir(etape: EtapeCaisse, message: string) {
    const minimum = minimumEtape(etape);
    const compte = nombreCompte(etape, selection);
    setAlerte(
      compte < minimum
        ? {
            titre: "Faites un choix",
            message:
              `Choisissez au moins ${minimum} article${minimum > 1 ? "s" : ""} dans ` +
              `«\u00a0${etape.titre}\u00a0» pour continuer.` +
              (compte > 0 ? ` Il en manque ${minimum - compte}.` : ""),
          }
        : { titre: "Vérifiez votre choix", message },
    );
  }

  function avancer() {
    if (etapeCourante) {
      setTentees((actuelles) => [...actuelles, etapeCourante.id]);
      const probleme = problemes.find((candidat) => candidat.etapeId === etapeCourante.id);
      if (probleme) {
        prevenir(etapeCourante, probleme.message);
        return;
      }
    }
    setEcran(ecran + 1);
  }

  function ajouter() {
    setTentees(etapes.map((etape) => etape.id));
    const premier = problemes[0];
    if (premier) {
      const rang = etapes.findIndex((etape) => etape.id === premier.etapeId);
      if (parEtapes && rang >= 0) setEcran(rang + premiereEtape);
      const etape = etapes[rang];
      if (etape) prevenir(etape, premier.message);
      return;
    }
    onAjouter({
      produitId: produit.id,
      varianteId,
      quantite,
      instructions: instructions.trim(),
      options: selection,
      nom: variante ? `${produit.nom} · ${variante.nom}` : produit.nom,
      details: [
        // Une ligne par étape, dans leur ordre, même si le client est revenu en arrière.
        ...etapes
          .map((etape) => choisisDe(etape, selection).map(libelleChoisi).join(", "))
          .filter(Boolean),
        ...(instructions.trim() ? [instructions.trim()] : []),
      ],
      prixUnitaire: prix,
    });
  }

  const erreurDe = (etape: EtapeCaisse) =>
    tentees.includes(etape.id)
      ? problemes.find((probleme) => probleme.etapeId === etape.id)?.message
      : undefined;

  const ecranVariantes = (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-3 text-xl font-bold">{TITRE_VARIANTES}</legend>
      <div className="grid gap-2 @min-[36rem]:grid-cols-2">
        {[
          { id: null, nom: "Classique", prix: produit.prix, disponible: true },
          ...produit.variantes,
        ].map((option) => (
          <label
            key={option.id ?? "classique"}
            className={cn(
              "relative flex min-h-14 cursor-pointer items-center justify-between gap-2 rounded-2xl border-2 px-4 py-2",
              varianteId === option.id ? "border-marque bg-marque/5" : "border-bordure",
              epure && "min-h-20 rounded-3xl px-6 text-xl",
              epure && varianteId !== option.id && "border-transparent bg-surface-relief",
              !option.disponible && "cursor-not-allowed",
            )}
          >
            <span className="flex items-center gap-3 font-medium">
              <input
                type="radio"
                name="variante"
                checked={varianteId === option.id}
                disabled={!option.disponible}
                onChange={() => setVarianteId(option.id)}
                className="size-5 accent-marque"
              />
              {option.nom}
            </span>
            <span
              className={cn(
                "shrink-0 whitespace-nowrap text-sm text-texte-doux",
                epure && "text-lg",
              )}
            >
              {montant(option.prix)}
            </span>
            {option.disponible ? null : <VoileBientot place="droite" />}
          </label>
        ))}
      </div>
    </fieldset>
  );

  const ecranEtape = (etape: EtapeCaisse) => (
    <EcranEtape
      key={etape.id}
      etape={etape}
      selection={selection}
      montant={montant}
      epure={epure}
      erreur={erreurDe(etape)}
      onChanger={(choixId, nouvelle) => changer(etape, choixId, nouvelle)}
    />
  );

  const finalisation = (
    <div className="flex flex-col gap-5">
      <Champ
        libelle="Instructions"
        placeholder="Sans oignon, bien cuit…"
        value={instructions}
        maxLength={200}
        onChange={(evenement) => setInstructions(evenement.target.value)}
      />
      <div className="flex items-center gap-3">
        <span className="font-semibold">Quantité</span>
        <BoutonQuantite
          epure={epure}
          libelle="Diminuer la quantité"
          onClick={() => setQuantite((actuelle) => Math.max(1, actuelle - 1))}
        >
          −
        </BoutonQuantite>
        <span className="w-8 text-center text-lg font-bold" aria-live="polite">
          {quantite}
        </span>
        <BoutonQuantite
          epure={epure}
          libelle="Augmenter la quantité"
          onClick={() => setQuantite((actuelle) => Math.min(99, actuelle + 1))}
        >
          +
        </BoutonQuantite>
      </div>
    </div>
  );

  // Le client voit à tout moment où en est son prix, une seule fois à l'écran.
  const prixEnCours = (
    <p
      data-testid="prix-en-cours"
      aria-live="polite"
      className={
        epure
          ? "mt-1 text-2xl font-semibold tabular-nums text-marque"
          : "shrink-0 whitespace-nowrap rounded-xl bg-marque px-3 py-1.5 text-xl font-bold tabular-nums text-sur-marque sm:px-4 sm:text-2xl"
      }
    >
      <span className="sr-only">Prix en cours : </span>
      {montant(prix * quantite)}
    </p>
  );

  return (
    <>
      <Modale
        ouverte
        titre={produit.nom}
        sousTitre={
          <>
            {epure ? prixEnCours : null}
            {produit.composition ? (
              <div
                role="group"
                aria-label="Composition"
                className="mt-2 max-h-28 overflow-y-auto rounded-xl bg-surface-relief px-3 py-2"
              >
                <p className="text-xs font-semibold">Composition</p>
                <p className="whitespace-pre-line break-words text-sm text-texte-doux">
                  {produit.composition}
                </p>
              </div>
            ) : null}
          </>
        }
        complement={epure ? null : prixEnCours}
        taille={parEtapes || epure ? "borne" : "normale"}
        epure={epure}
        onFermer={onFermer}
        actions={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            {titres.length > 0 ? (
              <Bouton
                variante="secondaire"
                taille={parEtapes ? "grande" : "normale"}
                // À la première étape, « Retour » ramène à la carte.
                onClick={() => (ecran > 0 ? setEcran(ecran - 1) : onFermer())}
                className={cn(
                  "px-4 sm:px-6",
                  !surRecapitulatif && "flex-1 sm:flex-none",
                  epure && [
                    CLASSE_EPUREE,
                    "flex-none border-0 bg-surface-relief px-6 sm:flex-none",
                  ],
                )}
              >
                <ArrowLeft className="size-5" aria-hidden />
                Retour
              </Bouton>
            ) : null}
            {surRecapitulatif ? (
              <Bouton
                taille={parEtapes ? "grande" : "normale"}
                onClick={ajouter}
                className={cn("flex-1", epure && CLASSE_EPUREE)}
              >
                <span>
                  {libelleAjout}
                  {epure ? null : (
                    <>
                      {" · "}
                      <span className="whitespace-nowrap">{montant(prix * quantite)}</span>
                    </>
                  )}
                </span>
              </Bouton>
            ) : (
              <Bouton
                taille="grande"
                onClick={avancer}
                className={cn("flex-1 sm:flex-none", epure && [CLASSE_EPUREE, "sm:flex-1"])}
              >
                Suivant
                <ArrowRight className="size-5" aria-hidden />
              </Bouton>
            )}
          </div>
        }
      >
        {parEtapes ? (
          <div className="flex flex-col gap-5">
            <div ref={haut} tabIndex={-1} className="scroll-mt-4 outline-none">
              <Progression titres={titres} ecran={ecran} epure={epure} onAller={setEcran} />
            </div>
            {surRecapitulatif ? (
              <section aria-label="Récapitulatif" className="flex flex-col gap-5">
                <div className="flex items-center gap-4">
                  <VignetteArticle image={produit.image} className="size-20 rounded-2xl" />
                  <div>
                    <h3 className="text-xl font-bold">Vos choix</h3>
                    <p className="text-texte-doux">
                      Vérifiez, puis appuyez sur « {libelleAjout} ».
                    </p>
                  </div>
                </div>
                <ul className="divide-y divide-bordure rounded-2xl border border-bordure">
                  {titres.map((titre, rang) => {
                    const etape = etapes[rang - premiereEtape];
                    const choisis = etape ? choisisDe(etape, selection) : [];
                    const texte = etape
                      ? choisis.map(libelleChoisi).join(", ")
                      : (variante?.nom ?? "Classique");
                    const ajout = choisis.reduce(
                      (total, choisi) =>
                        total + prixChoix(parChoix.get(choisi.id)!, choisi.quantite),
                      0,
                    );
                    return (
                      <li key={rang} className="flex items-center gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-texte-doux">{titre}</p>
                          <p className="break-words font-medium">{texte || "Aucun"}</p>
                        </div>
                        {ajout > 0 ? (
                          <span className="text-sm text-texte-doux">+ {montant(ajout)}</span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setEcran(rang)}
                          aria-label={`Modifier : ${titre}`}
                          className="flex size-11 items-center justify-center rounded-xl text-marque hover:bg-surface-relief"
                        >
                          <Pencil className="size-4" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {finalisation}
              </section>
            ) : etapeCourante ? (
              ecranEtape(etapeCourante)
            ) : (
              ecranVariantes
            )}
          </div>
        ) : (
          <div className="flex max-h-[60vh] flex-col gap-5 overflow-y-auto">
            {produit.variantes.length > 0 ? ecranVariantes : null}
            {etapes.map(ecranEtape)}
            {finalisation}
          </div>
        )}
      </Modale>
      {alerte ? (
        <Modale
          ouverte
          titre={alerte.titre}
          onFermer={() => setAlerte(null)}
          actions={
            <Bouton taille="grande" onClick={() => setAlerte(null)} className="w-full">
              J&apos;ai compris
            </Bouton>
          }
        >
          <p className="text-lg">{alerte.message}</p>
        </Modale>
      ) : null}
    </>
  );
}

/** Nombre d'articles qui comptent dans le minimum et le maximum de l'étape. */
function nombreCompte(etape: EtapeCaisse, selection: readonly ChoixSelectionne[]): number {
  return etape.choix.reduce((total, choix) => {
    const nombre = selection.find((candidat) => candidat.choixId === choix.id)?.quantite ?? 0;
    return nombre > 0 ? total + quantiteComptee(choix, nombre) : total;
  }, 0);
}

/** Articles choisis d'une étape, dans l'ordre où ils sont proposés. */
function choisisDe(etape: EtapeCaisse, selection: readonly ChoixSelectionne[]) {
  return etape.choix.flatMap((choix) => {
    const trouve = selection.find((candidat) => candidat.choixId === choix.id);
    return trouve ? [{ id: choix.id, nom: choix.nom, quantite: trouve.quantite }] : [];
  });
}

function libelleChoisi({ nom, quantite }: { nom: string; quantite: number }) {
  return quantite > 1 ? `${quantite} × ${nom}` : nom;
}

/** Où en est le client : « Étape 2 sur 4 », avec retour possible aux étapes déjà vues. */
function Progression({
  titres,
  ecran,
  epure,
  onAller,
}: {
  titres: string[];
  ecran: number;
  epure: boolean;
  onAller: (rang: number) => void;
}) {
  const fini = ecran === titres.length;
  return (
    <nav aria-label="Étapes de la composition" className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-marque" aria-live="polite">
        {fini ? "Récapitulatif" : `Étape ${ecran + 1} sur ${titres.length}`}
      </p>
      <ol className="flex gap-1.5">
        {titres.map((titre, rang) => (
          <li key={rang} className="min-w-0 flex-1">
            <button
              type="button"
              disabled={rang >= ecran}
              onClick={() => onAller(rang)}
              aria-label={`Revenir à : ${titre}`}
              aria-current={rang === ecran ? "step" : undefined}
              className="block w-full py-1 text-left enabled:cursor-pointer"
            >
              <span
                className={cn(
                  "block h-2 rounded-full",
                  rang <= ecran ? "bg-marque" : "bg-surface-relief",
                )}
              />
              <span
                className={cn(
                  "mt-1 hidden truncate text-xs sm:block",
                  rang === ecran ? "font-semibold" : "text-texte-doux",
                  epure && "sm:hidden",
                )}
              >
                {titre}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Une étape : les articles en grandes vignettes à toucher. */
function EcranEtape({
  etape,
  selection,
  montant,
  epure,
  erreur,
  onChanger,
}: {
  etape: EtapeCaisse;
  selection: readonly ChoixSelectionne[];
  montant: (valeur: number) => string;
  epure: boolean;
  erreur: string | undefined;
  onChanger: (choixId: string, quantite: number) => void;
}) {
  const minimum = minimumEtape(etape);
  const quantiteDe = (choix: ChoixCaisse) =>
    selection.find((candidat) => candidat.choixId === choix.id)?.quantite ?? 0;
  const compte = nombreCompte(etape, selection);
  const unique = etape.choixMax === 1;
  const complet = !unique && etape.choixMax !== null && compte >= etape.choixMax;
  const avecPhotos = etape.choix.some((choix) => choix.image);
  const consigne = [
    minimum === 0
      ? "Facultatif"
      : `Choisissez au moins ${minimum} article${minimum > 1 ? "s" : ""}`,
    ...(etape.choixMax !== null ? [`${etape.choixMax} au maximum`] : []),
  ].join(" · ");

  return (
    <fieldset className="flex flex-col" aria-label={etape.titre}>
      <legend className="text-xl font-bold">{etape.titre}</legend>
      <p className="mb-3 text-texte-doux">{consigne}</p>
      {erreur ? (
        <p role="alert" className="mb-3 rounded-xl bg-danger-doux px-3 py-2 text-sm text-danger">
          {erreur}
        </p>
      ) : null}
      <div
        className={cn(
          "grid gap-3",
          avecPhotos
            ? "grid-cols-2 @min-[40rem]:grid-cols-3 @min-[56rem]:grid-cols-4"
            : "@min-[28rem]:grid-cols-2",
        )}
      >
        {etape.choix.map((choix) => {
          const nombre = quantiteDe(choix);
          const incluse = choix.quantiteIncluse ?? 1;
          const bloque = !choix.disponible || (complet && nombre === 0);
          const auMaximum =
            nombre >= choix.quantiteMax ||
            (etape.choixMax !== null &&
              compte - quantiteComptee(choix, nombre) + quantiteComptee(choix, nombre + 1) >
                etape.choixMax);
          return (
            <div
              key={choix.id}
              className={cn(
                "relative flex flex-col overflow-hidden rounded-2xl border-2 bg-surface transition-colors",
                nombre > 0 ? "border-marque" : "border-bordure",
                epure && "rounded-3xl",
                epure && nombre === 0 && "border-transparent bg-surface-relief",
                bloque && choix.disponible && "opacity-50",
              )}
            >
              <label
                className={cn(
                  "relative flex flex-1 flex-col has-focus-visible:ring-4 has-focus-visible:ring-focus",
                  bloque ? "cursor-not-allowed" : "cursor-pointer",
                )}
              >
                <input
                  type={unique ? "radio" : "checkbox"}
                  name={`etape-${etape.id}`}
                  checked={nombre > 0}
                  disabled={bloque}
                  onChange={(evenement) =>
                    onChanger(choix.id, evenement.target.checked ? incluse : 0)
                  }
                  className="absolute inset-0 size-full cursor-[inherit] opacity-0"
                />
                {avecPhotos ? (
                  <VignetteArticle image={choix.image} className="aspect-[4/3] w-full" />
                ) : null}
                <span
                  className={cn(
                    "flex flex-1 flex-col gap-0.5 p-3 pr-10",
                    epure && "p-5 pr-12 text-lg",
                  )}
                >
                  <span className="break-words font-semibold leading-tight">
                    {incluse > 1 ? `${incluse} × ` : ""}
                    {choix.nom}
                  </span>
                  <span className="text-sm text-texte-doux">
                    {prixChoix(choix, incluse) > 0
                      ? `+ ${montant(prixChoix(choix, incluse))}`
                      : "Inclus"}
                  </span>
                </span>
                {choix.disponible ? null : (
                  <VoileBientot place={avecPhotos ? "centre" : "droite"} />
                )}
              </label>
              <span
                aria-hidden
                className={cn(
                  !choix.disponible && "hidden",
                  "pointer-events-none absolute right-2 flex size-7 items-center justify-center rounded-full border-2",
                  avecPhotos ? "top-2" : "top-3",
                  epure && (avecPhotos ? "right-3 top-3" : "right-4 top-6"),
                  nombre > 0
                    ? "border-marque bg-marque text-sur-marque"
                    : "border-bordure bg-surface",
                )}
              >
                {nombre > 0 ? <Check className="size-4" /> : null}
              </span>
              {choix.quantiteMax > incluse && nombre > 0 ? (
                <div
                  className={cn(
                    "flex flex-col gap-2 border-t border-bordure p-2",
                    epure && "border-t-0 p-3 pt-0",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <BoutonQuantite
                      epure={epure}
                      libelle={`Moins de ${choix.nom}`}
                      onClick={() => onChanger(choix.id, nombre > incluse ? nombre - 1 : 0)}
                    >
                      −
                    </BoutonQuantite>
                    <span className="text-lg font-bold" aria-live="polite">
                      {nombre}
                    </span>
                    <BoutonQuantite
                      epure={epure}
                      libelle={`Plus de ${choix.nom}`}
                      disabled={auMaximum}
                      onClick={() => onChanger(choix.id, nombre + 1)}
                    >
                      +
                    </BoutonQuantite>
                  </div>
                  {auMaximum ? (
                    <p className="py-1 text-center text-xs text-texte-doux">
                      {nombre >= choix.quantiteMax ? `${choix.quantiteMax} au maximum` : "Complet"}
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onChanger(choix.id, nombre + 1)}
                      className={cn(
                        "min-h-11 rounded-xl bg-marque/10 px-2 text-sm font-semibold text-marque-survol transition hover:bg-marque/15 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
                        epure && "rounded-full text-base",
                      )}
                    >
                      {texteSupplement(choix, nombre, montant)}
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Boutons de la borne : en pilule, tous à la même hauteur. */
const CLASSE_EPUREE = "h-16 rounded-full text-xl font-semibold shadow-none";

/** Ce que coûte l'unité suivante d'un article déjà choisi. */
function texteSupplement(
  choix: ChoixCaisse,
  nombre: number,
  montant: (valeur: number) => string,
): string {
  const suivant = prixChoix(choix, nombre + 1) - prixChoix(choix, nombre);
  return suivant > 0 ? `Un de plus : + ${montant(suivant)}` : "Un de plus : offert";
}

function BoutonQuantite({
  libelle,
  epure,
  children,
  ...props
}: {
  libelle: string;
  epure: boolean;
  children: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={libelle}
      className={cn(
        "size-11 rounded-xl border border-bordure bg-surface text-lg font-semibold hover:bg-surface-relief focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus disabled:opacity-30",
        epure && "size-12 rounded-full border-0 bg-surface-relief text-2xl font-medium",
      )}
      {...props}
    >
      {children}
    </button>
  );
}
