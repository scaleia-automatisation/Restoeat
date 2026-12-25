"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { ShoppingBag } from "lucide-react";
import {
  formaterMontant,
  libelleRemise,
  montantRemise,
  MONTANTS_FIDELITE,
  POINTS_REDUCTION,
  type Devise,
} from "@restoeat/shared";
import {
  Alerte,
  BIENTOT,
  Bouton,
  Champ,
  ChampDateHeure,
  Selection,
  VoileBientot,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { decalerJour, formaterHeure, jourLocal, libelleJour, quartsDuJour } from "@/lib/dates";
import { EncaisserPanier, type MoyenCaisse } from "@/modules/caisse/composants/encaisser-panier";
import type { ResultatEncaissementDirect } from "@/modules/commandes/actions";
import {
  ClientCaisse,
  useClientCaisse,
  type ChercherClients,
} from "@/modules/fidelite/composants/client-caisse";
import { pointsUtilisables } from "@/modules/fidelite/composants/reduction-points";
import {
  ChampCodePromo,
  useCodePromo,
  type VerifierCodePromo,
} from "@/modules/promos/composants/champ-code-promo";
import type { EmployeRemise } from "@/modules/remises/actions";
import { remiseDuProfil, type RemiseChoisie } from "@/modules/remises/composants/choix-remise";
import { RemisePanier } from "@/modules/remises/composants/remise-panier";
import type { ReglagesRemise } from "@/modules/remises/requetes";
import { ChoixQuartier } from "@/modules/lieux/composants/choix-quartier";
import { libellePrixLivraison, type QuartierLivre } from "@/modules/lieux/quartiers";
import { VignetteArticle } from "@/modules/catalogue/composants/vignette-article";
import type { NouvelleCommande } from "@restoeat/shared";
import type { ResultatValidation } from "../actions";
import type { CategorieCaisse, ModeCommande, ProduitCaisse } from "../requetes";
import { ChoixCategories } from "./choix-categories";
import { ComposerProduit, type LignePanier } from "./composer-produit";
import { ListeChoix } from "./liste-choix";

const LIBELLES_MODES: Record<ModeCommande, string> = {
  sur_place: "Sur place",
  emporter: "À emporter",
  click_collect: "À emporter",
  livraison: "Livraison",
};

function nouvelleCle() {
  return crypto.randomUUID();
}

type Envoi =
  | { etat: "pret" }
  | { etat: "erreur"; message: string }
  | {
      etat: "enregistree";
      id: string;
      numero: string;
      /** Encaissée depuis le panier ; `null` : validée, à encaisser plus tard. */
      paiement: { rendu: number; nonPayee: string | null } | null;
      /** Code promo de 100 % : rien à encaisser. */
      offerte: boolean;
    };

/** Écran de caisse : carte par catégorie, panier, mode, table, client, validation (R8). */
export function PriseDeCommande({
  slug,
  devise,
  categories,
  produits,
  modes,
  tables,
  chevalets,
  quartiers,
  programmation,
  joursMax,
  fermeMaintenant,
  fuseau,
  peutEncaisser,
  moyens,
  caisseAOuvrir,
  fidelite,
  remises,
  chargerEmployes,
  chercherClients,
  valider,
  verifierPromo,
  encaisser,
}: {
  slug: string;
  devise: Devise;
  categories: CategorieCaisse[];
  produits: ProduitCaisse[];
  modes: ModeCommande[];
  tables: { id: string; nom: string }[];
  chevalets: { id: string; numero: number }[];
  /** Quartiers livrés et leur prix ; vide : le restaurant n'en a coché aucun. */
  quartiers: QuartierLivre[];
  /** Commandes programmées sur place. */
  programmation: boolean;
  /** Retrait ou livraison : jusqu'à combien de jours à l'avance. */
  joursMax: number;
  fermeMaintenant: boolean;
  fuseau: string;
  /** Montre « Encaisser la commande » à côté de « Valider la commande ». */
  peutEncaisser: boolean;
  moyens: MoyenCaisse[];
  /** L'employé doit d'abord ouvrir sa caisse (R9.13). */
  caisseAOuvrir: boolean;
  /** Points de fidélité activés (R16.7). */
  fidelite: boolean;
  /** Remises que le compte peut accorder (R9.21) ; `null` : aucune. */
  remises: ReglagesRemise | null;
  chargerEmployes: () => Promise<EmployeRemise[]>;
  chercherClients: ChercherClients;
  valider: (commande: NouvelleCommande) => Promise<ResultatValidation>;
  verifierPromo: VerifierCodePromo;
  encaisser: (
    commande: NouvelleCommande,
    paiement: { moyenId: string; recu: number },
  ) => Promise<ResultatEncaissementDirect>;
}) {
  const categoriesUtiles = categories.filter((categorie) =>
    produits.some((produit) => produit.categorieId === categorie.id),
  );
  const sansCategorie = produits.some((produit) => produit.categorieId === null);
  const [categorie, setCategorie] = useState<string | null>(
    (categoriesUtiles.find(({ fermee }) => !fermee) ?? categoriesUtiles[0])?.id ??
      (sansCategorie ? "autres" : null),
  );
  const [panier, setPanier] = useState<LignePanier[]>([]);
  const [compose, setCompose] = useState<ProduitCaisse | null>(null);
  const [mode, setMode] = useState<ModeCommande | "">(modes[0] ?? "");
  const [tableId, setTableId] = useState("");
  const [chevaletId, setChevaletId] = useState("");
  const [client, setClient] = useState({ prenom: "", nom: "", telephone: "" });
  const [instructions, setInstructions] = useState("");
  const [carteFidelite, setCarteFidelite] = useState("");
  const promo = useCodePromo(verifierPromo);
  // Avec « clientId », la remise vient du profil de ce client : elle part avec lui.
  const [remiseChoisie, setRemiseChoisie] = useState<
    (RemiseChoisie & { clientId?: string }) | null
  >(null);
  const fidele = useClientCaisse(chercherClients, client.telephone, carteFidelite, (trouve) => {
    setClient((actuel) => ({
      prenom: trouve.prenom || actuel.prenom,
      nom: trouve.nom || actuel.nom,
      telephone: trouve.telephone || actuel.telephone,
    }));
    setCarteFidelite(trouve.carte);
    const profil = remises?.profils.find(({ id }) => id === trouve.profilRemiseId);
    if (profil && promo.saisie === "") {
      setRemiseChoisie(
        (actuelle) => actuelle ?? { ...remiseDuProfil(profil, devise), clientId: trouve.id },
      );
    }
  });
  const remise =
    remiseChoisie?.clientId && remiseChoisie.clientId !== fidele.client?.id ? null : remiseChoisie;
  const [programmee, setProgrammee] = useState("");
  const [livraison, setLivraison] = useState({ adresse: "", indications: "" });
  const [adresseManquante, setAdresseManquante] = useState(false);
  const [quartier, setQuartier] = useState<QuartierLivre | null>(null);
  const [quartierManquant, setQuartierManquant] = useState(false);
  const refQuartier = useRef<HTMLDivElement>(null);
  const refAdresse = useRef<HTMLInputElement>(null);
  const [heure, setHeure] = useState("");
  const [jour, setJour] = useState("");
  /** Jours et heures proposés ; le premier jour est aujourd'hui. */
  const [creneaux, setCreneaux] = useState<{ jours: string[]; heures: string[] }>({
    jours: [],
    heures: [],
  });
  // La même clé accompagne chaque nouvel essai d'une même commande (R8.7, R8.9).
  const [cle, setCle] = useState(nouvelleCle);
  const [envoi, setEnvoi] = useState<Envoi>({ etat: "pret" });
  const [enCours, demarrer] = useTransition();
  const [paiementOuvert, setPaiementOuvert] = useState(false);

  const visibles = produits.filter((produit) =>
    categorie === "autres" ? produit.categorieId === null : produit.categorieId === categorie,
  );
  const sousTotal = panier.reduce((somme, ligne) => somme + ligne.prixUnitaire * ligne.quantite, 0);
  // Code promo ou remise : une seule des deux.
  const reductionCode = remise
    ? montantRemise(sousTotal, remise.type, remise.valeur)
    : promo.reduction(sousTotal);
  const avecPoints =
    fidelite &&
    fidele.utiliser &&
    pointsUtilisables(fidele.client?.points ?? null, sousTotal - reductionCode, devise);
  const reductionPoints = avecPoints ? MONTANTS_FIDELITE[devise] : 0;
  const reduction = reductionCode + reductionPoints;
  const frais = mode === "livraison" ? (quartier?.prix ?? 0) : 0;
  const total = sousTotal - reduction + frais;
  const nombre = panier.reduce((somme, ligne) => somme + ligne.quantite, 0);
  const refPanier = useRef<HTMLElement>(null);
  const surPlace = mode === "sur_place";
  const encaissable = peutEncaisser && moyens.length > 0 && total > 0;

  /** Les jours et heures proposés partent de maintenant, même si l'écran est resté ouvert longtemps. */
  function proposerCreneaux(jourVoulu: string) {
    const aujourdhui = jourLocal(fuseau);
    const jours = Array.from({ length: joursMax + 1 }, (_, rang) => decalerJour(aujourdhui, rang));
    const choisi = jours.includes(jourVoulu) ? jourVoulu : aujourdhui;
    const heures = quartsDuJour(choisi, fuseau, joursMax);
    const autreJour = choisi !== aujourdhui;
    // Un autre jour a toujours une heure : midi, que l'employé change s'il le faut.
    const midi = heures.find((instant) => formaterHeure(instant, fuseau) === "12:00");
    setCreneaux({ jours, heures });
    setJour(choisi);
    setHeure((actuelle) =>
      heures.includes(actuelle) ? actuelle : autreJour ? (midi ?? heures[0] ?? "") : "",
    );
  }

  /** Aujourd'hui (ou cette nuit) : la commande part en préparation. Un autre jour : elle attend. */
  function momentDemande(): Pick<NouvelleCommande, "programmeePour" | "heureSouhaitee"> {
    if (surPlace) return { programmeePour: programmee || null, heureSouhaitee: null };
    const bientot = heure !== "" && Date.parse(heure) - Date.now() <= 4 * 3_600_000;
    if (!heure || bientot || jour === jourLocal(fuseau)) {
      return { programmeePour: null, heureSouhaitee: heure || null };
    }
    return { programmeePour: `${jour}T${formaterHeure(heure, fuseau)}`, heureSouhaitee: null };
  }

  /** En livraison, le quartier et l'adresse sont demandés avant de valider ou d'encaisser. */
  function livraisonComplete() {
    if (mode !== "livraison") return true;
    if (quartiers.length > 0 && !quartier) {
      setQuartierManquant(true);
      refQuartier.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return false;
    }
    if (livraison.adresse.trim().length >= 5) return true;
    setAdresseManquante(true);
    refAdresse.current?.focus();
    return false;
  }

  function ajouterLigne(ligne: Omit<LignePanier, "cleLocale">) {
    if (panier.length === 0) proposerCreneaux(jour);
    setEnvoi({ etat: "pret" });
    setPanier((actuel) => {
      const identique = actuel.find(
        (existante) =>
          existante.produitId === ligne.produitId &&
          existante.varianteId === ligne.varianteId &&
          existante.instructions === ligne.instructions &&
          JSON.stringify(existante.options) === JSON.stringify(ligne.options),
      );
      if (identique) {
        return actuel.map((existante) =>
          existante === identique
            ? { ...existante, quantite: Math.min(99, existante.quantite + ligne.quantite) }
            : existante,
        );
      }
      return [...actuel, { ...ligne, cleLocale: nouvelleCle() }];
    });
  }

  function choisirProduit(produit: ProduitCaisse) {
    if (produit.variantes.length > 0 || produit.etapes.length > 0) {
      setCompose(produit);
      return;
    }
    ajouterLigne({
      produitId: produit.id,
      varianteId: null,
      quantite: 1,
      instructions: "",
      options: [],
      nom: produit.nom,
      details: [],
      prixUnitaire: produit.prix,
    });
  }

  function changerQuantite(cleLocale: string, delta: number) {
    setPanier((actuel) =>
      actuel
        .map((ligne) =>
          ligne.cleLocale === cleLocale
            ? { ...ligne, quantite: Math.min(99, ligne.quantite + delta) }
            : ligne,
        )
        .filter((ligne) => ligne.quantite > 0),
    );
  }

  /** Sans paiement : la commande est validée et s'encaisse plus tard. */
  function envoyerPanier(paiement?: { moyenId: string; recu: number }) {
    if (!mode || panier.length === 0 || !livraisonComplete()) return;
    if (!remise && !promo.pret()) return;
    const commande: NouvelleCommande = {
      cle,
      mode,
      tableId: surPlace && tableId ? tableId : null,
      chevaletId: surPlace && chevaletId ? chevaletId : null,
      ...momentDemande(),
      client,
      instructions,
      codePromo: remise ? "" : promo.code,
      remise: remise?.choix ?? null,
      carteFidelite,
      utiliserPoints: avecPoints,
      livraison: mode === "livraison" ? { ...livraison, quartierId: quartier?.id ?? null } : null,
      lignes: panier.map((ligne) => ({
        produitId: ligne.produitId,
        varianteId: ligne.varianteId,
        quantite: ligne.quantite,
        instructions: ligne.instructions,
        options: ligne.options,
      })),
    };
    demarrer(async () => {
      try {
        const resultat = paiement
          ? await encaisser(commande, paiement)
          : { ...(await valider(commande)), rendu: 0, nonPayee: null };
        if (resultat.ok) {
          setEnvoi({
            etat: "enregistree",
            id: resultat.id,
            numero: resultat.numero,
            paiement: paiement ? { rendu: resultat.rendu, nonPayee: resultat.nonPayee } : null,
            offerte: total === 0 && reduction > 0,
          });
          setPaiementOuvert(false);
          setPanier([]);
          setTableId("");
          setChevaletId("");
          setClient({ prenom: "", nom: "", telephone: "" });
          setInstructions("");
          setCarteFidelite("");
          fidele.vider();
          promo.vider();
          setRemiseChoisie(null);
          setLivraison({ adresse: "", indications: "" });
          setQuartier(null);
          setHeure("");
          setJour("");
          setProgrammee("");
          setCle(nouvelleCle());
        } else {
          setEnvoi({ etat: "erreur", message: resultat.message });
        }
      } catch {
        // Réseau coupé : rien n'est affiché comme enregistré (R8.9).
        setEnvoi({
          etat: "erreur",
          message: "Commande non envoyée : la connexion a été perdue. Réessayez.",
        });
      }
    });
  }

  const blocClient = (
    <ClientCaisse
      etat={fidele}
      fidelite={fidelite}
      devise={devise}
      avantPoints={sousTotal - reductionCode}
      aPayer={total}
      onRetirer={() => {
        fidele.vider();
        setClient({ prenom: "", nom: "", telephone: "" });
        setCarteFidelite("");
      }}
    />
  );
  const champsClient = (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Champ
          libelle="Prénom du client"
          value={client.prenom}
          maxLength={60}
          autoComplete="off"
          onChange={(evenement) => setClient({ ...client, prenom: evenement.target.value })}
        />
        <Champ
          libelle="Nom du client"
          value={client.nom}
          maxLength={60}
          autoComplete="off"
          onChange={(evenement) => setClient({ ...client, nom: evenement.target.value })}
        />
      </div>
      <Champ
        libelle="Téléphone du client"
        type="tel"
        value={client.telephone}
        maxLength={20}
        autoComplete="off"
        onChange={(evenement) => setClient({ ...client, telephone: evenement.target.value })}
      />
    </>
  );
  const champInstructions = (
    <>
      <Champ
        libelle="Instructions pour la commande"
        value={instructions}
        maxLength={500}
        autoComplete="off"
        onChange={(evenement) => setInstructions(evenement.target.value)}
      />
      <Champ
        libelle="Carte de fidélité"
        value={carteFidelite}
        maxLength={30}
        autoComplete="off"
        placeholder="Code de la carte"
        onChange={(evenement) => setCarteFidelite(evenement.target.value)}
      />
    </>
  );
  const aujourdhui = creneaux.jours[0] ?? "";
  const quoi = mode === "livraison" ? "livraison" : "retrait";

  if (modes.length === 0) {
    return (
      <Alerte ton="alerte">
        Aucun mode de commande n&apos;est activé. Activez-en un dans les paramètres.
      </Alerte>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_24rem]">
      <section aria-label="Carte" className="flex flex-col gap-3">
        {fermeMaintenant ? (
          <Alerte ton="alerte">
            Le restaurant est fermé selon ses horaires : la caisse reste utilisable.
          </Alerte>
        ) : null}
        <ChoixCategories
          categories={[
            ...categoriesUtiles,
            ...(sansCategorie
              ? [{ id: "autres", nom: "Sans catégorie", image: null, fermee: false }]
              : []),
          ]}
          choisie={categorie}
          onChoisir={setCategorie}
        />
        {produits.length === 0 ? (
          <p className="text-texte-doux">
            Aucun produit en vente.{" "}
            <Link href={`/app/${slug}/catalogue`} className="text-marque hover:underline">
              Ajoutez des produits au catalogue
            </Link>
            .
          </p>
        ) : null}
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
          {visibles.map((produit) => (
            <li key={produit.id}>
              <button
                type="button"
                disabled={!produit.disponible}
                onClick={() => choisirProduit(produit)}
                aria-label={
                  produit.disponible ? `Ajouter ${produit.nom}` : `${produit.nom} : ${BIENTOT}`
                }
                className="relative flex h-full w-full flex-col overflow-hidden rounded-2xl border border-bordure bg-surface text-left shadow-sm transition enabled:active:scale-[0.98] disabled:cursor-not-allowed"
              >
                <VignetteArticle image={produit.image} className="aspect-[4/3] w-full" />
                <span className="flex flex-1 flex-col justify-between gap-1 p-3">
                  <span className="break-words font-semibold leading-tight">{produit.nom}</span>
                  <span className="text-sm text-texte-doux">
                    {formaterMontant(produit.prix, devise)}
                  </span>
                </span>
                {produit.disponible ? null : <VoileBientot />}
              </button>
            </li>
          ))}
        </ul>
        {/* Téléphone et tablette : le panier est sous la carte, cette barre y mène. */}
        {nombre > 0 ? (
          <button
            type="button"
            onClick={() => refPanier.current?.scrollIntoView({ behavior: "smooth" })}
            className="sticky bottom-3 z-10 flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-marque px-5 font-semibold text-sur-marque shadow-lg lg:hidden"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="size-5" aria-hidden />
              Voir le panier ({nombre})
            </span>
            <span className="text-lg font-bold">{formaterMontant(total, devise)}</span>
          </button>
        ) : null}
      </section>

      <section
        ref={refPanier}
        aria-label="Panier"
        className="flex scroll-mt-20 flex-col gap-3 rounded-2xl border border-bordure bg-surface p-4 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start"
      >
        <h2 className="text-lg font-bold">Panier</h2>
        {envoi.etat === "enregistree" ? (
          <>
            <Alerte ton="succes">
              Commande n° {envoi.numero}{" "}
              {envoi.offerte
                ? "enregistrée, rien à payer"
                : envoi.paiement && !envoi.paiement.nonPayee
                  ? "validée et payée"
                  : "enregistrée"}
              .{" "}
              <Link href={`/app/${slug}/commandes/${envoi.id}`} className="font-semibold underline">
                Voir la commande
              </Link>
            </Alerte>
            {envoi.paiement?.nonPayee ? (
              <Alerte ton="danger">Paiement incomplet : {envoi.paiement.nonPayee}</Alerte>
            ) : null}
            {envoi.paiement && envoi.paiement.rendu > 0 ? (
              <p className="flex items-center justify-between rounded-xl bg-surface-relief px-4 py-3 text-lg font-bold">
                <span>Monnaie à rendre</span>
                <span>{formaterMontant(envoi.paiement.rendu, devise)}</span>
              </p>
            ) : null}
            {peutEncaisser && !envoi.offerte && (!envoi.paiement || envoi.paiement.nonPayee) ? (
              <Link
                href={`/app/${slug}/commandes/${envoi.id}#encaissement`}
                className="inline-flex h-14 items-center justify-center rounded-xl bg-marque px-6 text-lg font-medium text-sur-marque shadow-sm hover:bg-marque-survol focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
              >
                Encaisser la commande
              </Link>
            ) : null}
          </>
        ) : null}
        {envoi.etat === "erreur" && !paiementOuvert ? (
          <Alerte ton="danger">{envoi.message}</Alerte>
        ) : null}

        {panier.length === 0 ? (
          <p className="text-sm text-texte-doux">
            {envoi.etat === "enregistree"
              ? "Pour une nouvelle commande, touchez un produit."
              : "Le panier est vide. Touchez un produit pour l'ajouter."}
          </p>
        ) : (
          // Rien à régler ni à valider tant que le panier est vide : la suite apparaît au premier ajout.
          <>
            <div className="flex flex-col gap-3 lg:min-h-0 lg:overflow-y-auto">
              <ul className="flex flex-col divide-y divide-bordure" aria-label="Lignes du panier">
                {panier.map((ligne) => (
                  <li key={ligne.cleLocale} className="py-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 flex-1 break-words text-lg font-bold leading-tight">
                        {ligne.nom}
                      </p>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          className="size-9 rounded-lg border border-bordure"
                          aria-label={`Retirer un ${ligne.nom}`}
                          onClick={() => changerQuantite(ligne.cleLocale, -1)}
                        >
                          −
                        </button>
                        <span className="w-6 text-center font-semibold">{ligne.quantite}</span>
                        <button
                          type="button"
                          className="size-9 rounded-lg border border-bordure"
                          aria-label={`Ajouter un ${ligne.nom}`}
                          onClick={() => changerQuantite(ligne.cleLocale, 1)}
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <ListeChoix lignes={ligne.details} />
                    <p className="text-sm">
                      {formaterMontant(ligne.prixUnitaire * ligne.quantite, devise)}
                    </p>
                  </li>
                ))}
              </ul>

              <fieldset className="flex flex-wrap gap-2">
                <legend className="mb-1 text-sm font-medium">Mode</legend>
                {modes.map((option) => (
                  <label
                    key={option}
                    className={cn(
                      "cursor-pointer rounded-xl border px-3 py-2 text-sm font-semibold",
                      mode === option ? "border-marque bg-marque/10" : "border-bordure",
                    )}
                  >
                    <input
                      type="radio"
                      name="mode"
                      value={option}
                      checked={mode === option}
                      onChange={() => {
                        setMode(option);
                        setAdresseManquante(false);
                        setQuartierManquant(false);
                        proposerCreneaux(jour);
                      }}
                      className="sr-only"
                    />
                    {LIBELLES_MODES[option]}
                  </label>
                ))}
              </fieldset>

              {mode === "livraison" && quartiers.length > 0 ? (
                <div ref={refQuartier}>
                  <ChoixQuartier
                    quartiers={quartiers}
                    devise={devise}
                    choisi={quartier}
                    erreur={quartierManquant ? "Choisissez le quartier de livraison." : undefined}
                    onChoisir={(choix) => {
                      setQuartierManquant(false);
                      setQuartier(choix);
                    }}
                  />
                </div>
              ) : null}
              {surPlace && tables.length > 0 ? (
                <Selection
                  libelle="Table"
                  value={tableId}
                  onChange={(evenement) => setTableId(evenement.target.value)}
                  options={[
                    { valeur: "", libelle: "Aucune" },
                    ...tables.map((table) => ({ valeur: table.id, libelle: table.nom })),
                  ]}
                />
              ) : null}
              {surPlace && chevalets.length > 0 ? (
                <Selection
                  libelle="Chevalet"
                  value={chevaletId}
                  onChange={(evenement) => setChevaletId(evenement.target.value)}
                  options={[
                    { valeur: "", libelle: "Aucun" },
                    ...chevalets.map((chevalet) => ({
                      valeur: chevalet.id,
                      libelle: `N° ${chevalet.numero}`,
                    })),
                  ]}
                />
              ) : null}

              {mode ? blocClient : null}
              {surPlace ? (
                <details className="rounded-xl border border-bordure p-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    Client et instructions
                  </summary>
                  <div className="mt-3 flex flex-col gap-3">
                    {champsClient}
                    {champInstructions}
                    {programmation ? (
                      <ChampDateHeure
                        libelle="Programmer pour"
                        valeurInitiale={programmee}
                        onChanger={setProgrammee}
                        aide="Laisser vide pour une commande immédiate."
                      />
                    ) : null}
                  </div>
                </details>
              ) : mode ? (
                <fieldset className="flex flex-col gap-3">
                  <legend className="mb-2 text-base font-bold">Instructions du client</legend>
                  {champsClient}
                  {mode === "livraison" ? (
                    <>
                      <Champ
                        ref={refAdresse}
                        libelle="Adresse de livraison"
                        value={livraison.adresse}
                        maxLength={300}
                        autoComplete="off"
                        erreur={adresseManquante ? "Indiquez l'adresse de livraison." : undefined}
                        onChange={(evenement) => {
                          setAdresseManquante(false);
                          setLivraison({ ...livraison, adresse: evenement.target.value });
                        }}
                      />
                      <Champ
                        libelle="Repère (facultatif)"
                        value={livraison.indications}
                        maxLength={300}
                        autoComplete="off"
                        placeholder="Étage, code, à côté de…"
                        onChange={(evenement) =>
                          setLivraison({ ...livraison, indications: evenement.target.value })
                        }
                      />
                    </>
                  ) : null}
                  <div className="grid grid-cols-2 gap-3">
                    <Selection
                      libelle={`Jour de ${quoi}`}
                      value={jour}
                      onChange={(evenement) => proposerCreneaux(evenement.target.value)}
                      options={creneaux.jours.map((date) => ({
                        valeur: date,
                        libelle: libelleJour(date, aujourdhui),
                      }))}
                    />
                    <Selection
                      libelle={`Heure de ${quoi}`}
                      value={heure}
                      onChange={(evenement) => setHeure(evenement.target.value)}
                      options={[
                        ...(jour === aujourdhui
                          ? [{ valeur: "", libelle: "Dès que possible" }]
                          : []),
                        ...creneaux.heures.map((instant) => ({
                          valeur: instant,
                          libelle: formaterHeure(instant, fuseau),
                        })),
                      ]}
                    />
                  </div>
                  {champInstructions}
                </fieldset>
              ) : null}
            </div>

            <div className="flex flex-col gap-3 border-t border-bordure pt-3">
              {remises && promo.saisie === "" ? (
                <RemisePanier
                  reglages={remises}
                  devise={devise}
                  produits={sousTotal}
                  remise={remise}
                  chargerEmployes={chargerEmployes}
                  onChanger={(choisie) => {
                    setEnvoi({ etat: "pret" });
                    setRemiseChoisie(choisie);
                  }}
                />
              ) : null}
              {remise ? null : <ChampCodePromo promo={promo} />}
            </div>
            {reduction > 0 ? (
              <div className="flex flex-col gap-1 text-sm">
                <p className="flex justify-between">
                  <span>Sous-total</span>
                  <span>{formaterMontant(sousTotal, devise)}</span>
                </p>
                {reductionCode > 0 ? (
                  <p className="flex justify-between font-semibold text-succes">
                    <span>{remise ? "Remise" : libelleRemise(promo.code, promo.pourcentage)}</span>
                    <span data-testid="reduction-panier">
                      − {formaterMontant(reductionCode, devise)}
                    </span>
                  </p>
                ) : null}
                {reductionPoints > 0 ? (
                  <p className="flex justify-between font-semibold text-succes">
                    <span>{POINTS_REDUCTION} points de fidélité</span>
                    <span data-testid="reduction-points">
                      − {formaterMontant(reductionPoints, devise)}
                    </span>
                  </p>
                ) : null}
              </div>
            ) : null}
            {mode === "livraison" && quartier ? (
              <p className="flex justify-between text-sm">
                <span>Livraison · {quartier.nom}</span>
                <span data-testid="frais-livraison">
                  {libellePrixLivraison(quartier.prix, devise)}
                </span>
              </p>
            ) : null}
            <div className="flex items-center justify-between text-lg font-bold">
              <span>Total</span>
              <span data-testid="total-panier">{formaterMontant(total, devise)}</span>
            </div>
            {/* Encaissement après le repas : « Valider ». Paiement à la commande : « Encaisser ». */}
            <div className="flex shrink-0 gap-2">
              <Bouton
                variante={encaissable ? "secondaire" : "principal"}
                onClick={() => envoyerPanier()}
                enCours={enCours && !paiementOuvert}
                disabled={!mode || enCours}
                className="h-16 flex-1 px-2 text-base leading-tight"
              >
                {envoi.etat === "erreur" ? "Réessayer" : "Valider la commande"}
              </Bouton>
              {encaissable ? (
                <Bouton
                  onClick={() => {
                    if (!livraisonComplete() || !promo.pret()) return;
                    setEnvoi({ etat: "pret" });
                    setPaiementOuvert(true);
                  }}
                  disabled={!mode || enCours || caisseAOuvrir}
                  className="h-16 flex-1 px-2 text-base leading-tight"
                >
                  Encaisser la commande
                </Bouton>
              ) : null}
            </div>
            {encaissable && caisseAOuvrir ? (
              <p className="text-sm text-texte-doux">
                Pour encaisser,{" "}
                <Link href={`/app/${slug}/caisse`} className="text-marque underline">
                  ouvrez d&apos;abord votre caisse
                </Link>
                .
              </p>
            ) : null}
          </>
        )}
      </section>

      {paiementOuvert ? (
        <EncaisserPanier
          total={total}
          devise={devise}
          moyens={moyens}
          enCours={enCours}
          erreur={envoi.etat === "erreur" ? envoi.message : null}
          onEncaisser={(moyenId, recu) => envoyerPanier({ moyenId, recu })}
          onFermer={() => setPaiementOuvert(false)}
        />
      ) : null}

      {compose ? (
        <ComposerProduit
          key={compose.id}
          produit={compose}
          devise={devise}
          onFermer={() => setCompose(null)}
          onAjouter={(ligne) => {
            ajouterLigne(ligne);
            setCompose(null);
          }}
        />
      ) : null}
    </div>
  );
}
