import type { Metadata } from "next";
import Link from "next/link";
import {
  blocsEnTexte,
  CONNEXIONS_IMPRIMANTE,
  DECLENCHEURS_IMPRESSION,
  DOCUMENTS_IMPRESSION,
  LANGAGES_IMPRIMANTE,
  rendreDocument,
  STATUTS_IMPRESSION,
  type ContenuImpression,
} from "@restoeat/shared";
import {
  Alerte,
  Badge,
  BadgePremium,
  Bouton,
  Carte,
  DescriptionCarte,
  TitreCarte,
} from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { categoriesRestaurant } from "@/modules/catalogue/requetes";
import { FormulaireAuto } from "@/modules/catalogue/composants/formulaire-auto";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import {
  ajouterImprimante,
  ajouterRegle,
  basculerImprimante,
  enregistrerImprimante,
  enregistrerSortieCommandes,
  genererCodePont,
  imprimerTest,
  reimprimerTravail,
  resoudreTravail,
  revoquerPont,
  supprimerImprimante,
  supprimerRegle,
} from "@/modules/impression/actions";
import { BoutonAction } from "@/modules/impression/composants/bouton-action";
import { CodePont } from "@/modules/impression/composants/code-pont";
import {
  imprimantesRestaurant,
  pontsImpression,
  reglesImpression,
  sortieCommandes,
  travauxImpression,
  type Imprimante,
  type StatutImpression,
} from "@/modules/impression/requetes";
import { postesRestaurant } from "@/modules/preparation/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";
import { optionsNombre, suite } from "@/lib/options-nombre";

export const metadata: Metadata = { title: "Imprimantes" };

const TON_STATUT: Record<StatutImpression, "neutre" | "info" | "succes" | "alerte" | "danger"> = {
  en_attente: "info",
  reserve: "info",
  imprime: "succes",
  erreur: "danger",
  a_verifier: "alerte",
  annule: "neutre",
};

function champsImprimante(imprimante?: Imprimante) {
  return [
    { type: "texte" as const, name: "nom", libelle: "Nom", defaut: imprimante?.nom ?? "Caisse" },
    {
      type: "liste" as const,
      name: "connexion",
      libelle: "Branchement",
      options: CONNEXIONS_IMPRIMANTE.map((c) => ({ valeur: c.valeur, libelle: c.libelle })),
      defaut: imprimante?.connexion ?? "reseau",
    },
    {
      type: "texte" as const,
      name: "adresseIp",
      libelle: "Adresse IP (réseau ou ePOS)",
      aide: "Exemple : 192.168.1.50",
      defaut: imprimante?.adresse_ip ?? "",
    },
    {
      type: "texte" as const,
      name: "port",
      libelle: "Port",
      inputMode: "numeric" as const,
      defaut: String(imprimante?.port ?? 9100),
    },
    {
      type: "texte" as const,
      name: "nomSysteme",
      libelle: "Nom de partage Windows (USB)",
      defaut: imprimante?.nom_systeme ?? "",
    },
    {
      type: "liste" as const,
      name: "largeurMm",
      libelle: "Largeur du papier",
      options: [
        { valeur: "80", libelle: "80 mm" },
        { valeur: "58", libelle: "58 mm" },
      ],
      defaut: String(imprimante?.largeur_mm ?? 80),
    },
    {
      type: "liste" as const,
      name: "usage",
      libelle: "Usage",
      options: [
        { valeur: "ticket", libelle: "Tickets et bons" },
        { valeur: "etiquette", libelle: "Étiquettes" },
      ],
      defaut: imprimante?.usage ?? "ticket",
    },
    {
      type: "liste" as const,
      name: "langage",
      libelle: "Langage",
      options: LANGAGES_IMPRIMANTE.map((l) => ({ valeur: l.valeur, libelle: l.libelle })),
      defaut: imprimante?.langage ?? "escpos",
    },
    {
      type: "texte" as const,
      name: "etiquetteLargeurMm",
      libelle: "Largeur d'étiquette (mm)",
      inputMode: "numeric" as const,
      defaut: String(imprimante?.etiquette_largeur_mm ?? 50),
    },
    {
      type: "texte" as const,
      name: "etiquetteHauteurMm",
      libelle: "Hauteur d'étiquette (mm)",
      inputMode: "numeric" as const,
      defaut: String(imprimante?.etiquette_hauteur_mm ?? 30),
    },
    {
      type: "case" as const,
      name: "impressionAuto",
      libelle: "Impression automatique",
      defaut: imprimante?.impression_auto ?? true,
    },
  ];
}

export default async function PageImprimantes({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "materiel.gerer");
  if (!contexte) return null;
  const { restaurant, permissions } = contexte;
  const [imprimantes, regles, travaux, ponts, postes, categories, fonctionnalites, sortie] =
    await Promise.all([
      imprimantesRestaurant(restaurant.id),
      reglesImpression(restaurant.id),
      travauxImpression(restaurant.id, { limite: 40 }),
      pontsImpression(restaurant.id),
      postesRestaurant(restaurant.id),
      categoriesRestaurant(restaurant.id),
      fonctionnalitesRestaurant(restaurant.id),
      sortieCommandes(restaurant.id),
    ]);
  const premium = fonctionnalites.find((f) => f.code === "postes_preparation")?.active ?? false;
  const limite = fonctionnalites.find((f) => f.code === "imprimantes")?.limite;
  const actives = imprimantes.filter((i) => i.actif).length;
  const nomImprimante = new Map(imprimantes.map((i) => [i.id, i.nom]));
  const nomDestination = new Map<string, string>([
    ...postes.map((p) => [p.id, `Poste ${p.nom}`] as [string, string]),
    ...categories.map((c) => [c.id, `Catégorie ${c.nom}`] as [string, string]),
  ]);
  const enAlerte = imprimantes.filter((i) => i.actif && i.derniere_erreur);
  const aVerifier = travaux.filter((t) => t.statut === "a_verifier" || t.statut === "erreur");
  const pontConnecte = ponts.some((p) => p.connecte);

  return (
    <>
      <h1 className="text-2xl font-bold">Imprimantes</h1>
      {enAlerte.map((imprimante) => (
        <Alerte key={imprimante.id} ton="danger">
          {imprimante.nom} : {imprimante.derniere_erreur}. Vérifiez qu&apos;elle est allumée, a du
          papier et est branchée. Les commandes continuent d&apos;arriver à l&apos;écran.
        </Alerte>
      ))}
      {imprimantes.length > 0 && !pontConnecte ? (
        <Alerte ton="alerte">
          Aucun Print Bridge connecté : les impressions attendent qu&apos;il soit allumé.
        </Alerte>
      ) : null}

      <Carte>
        <TitreCarte>Vos imprimantes</TitreCarte>
        <DescriptionCarte>
          Les tickets partent vers l&apos;imprimante grâce au Print Bridge, un petit programme
          installé sur l&apos;ordinateur de la caisse.
          {limite
            ? ` Votre formule permet ${limite} imprimante${limite > 1 ? "s" : ""} active${limite > 1 ? "s" : ""}.`
            : ""}
        </DescriptionCarte>
        {imprimantes.length > 0 ? (
          <ul className="mt-4 divide-y divide-bordure" aria-label="Imprimantes">
            {imprimantes.map((imprimante) => (
              <li key={imprimante.id} className="flex flex-col gap-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="flex flex-col">
                    <span className="flex items-center gap-2 font-medium">
                      {imprimante.nom}
                      {imprimante.actif ? null : <Badge>Désactivée</Badge>}
                      {imprimante.derniere_erreur ? <Badge ton="danger">En erreur</Badge> : null}
                    </span>
                    <span className="text-sm text-texte-doux">
                      {imprimante.connexion === "usb"
                        ? `USB · ${imprimante.nom_systeme}`
                        : `${imprimante.connexion === "epos" ? "ePOS" : "Réseau"} · ${imprimante.adresse_ip}:${imprimante.port}`}{" "}
                      ·{" "}
                      {imprimante.usage === "etiquette"
                        ? `étiquettes ${imprimante.etiquette_largeur_mm} × ${imprimante.etiquette_hauteur_mm} mm (${imprimante.langage.toUpperCase()})`
                        : `${imprimante.largeur_mm} mm`}
                      {imprimante.impression_auto ? "" : " · impression automatique coupée"}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-start gap-2">
                    {imprimante.actif ? (
                      <BoutonAction
                        action={imprimerTest.bind(null, restaurant.id, imprimante.id)}
                        libelle="Imprimer un test"
                        nom={`Imprimer un test sur ${imprimante.nom}`}
                      />
                    ) : null}
                    <form
                      action={basculerImprimante.bind(
                        null,
                        restaurant.id,
                        imprimante.id,
                        !imprimante.actif,
                      )}
                    >
                      <Bouton
                        type="submit"
                        variante="secondaire"
                        aria-label={`${imprimante.actif ? "Désactiver" : "Activer"} l'imprimante ${imprimante.nom}`}
                      >
                        {imprimante.actif ? "Désactiver" : "Activer"}
                      </Bouton>
                    </form>
                    <form action={supprimerImprimante.bind(null, restaurant.id, imprimante.id)}>
                      <Bouton
                        type="submit"
                        variante="secondaire"
                        aria-label={`Supprimer l'imprimante ${imprimante.nom}`}
                      >
                        Supprimer
                      </Bouton>
                    </form>
                  </span>
                </div>
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-marque">
                    Régler {imprimante.nom}
                  </summary>
                  <div className="mt-3">
                    <FormulaireSimple
                      action={enregistrerImprimante.bind(null, restaurant.id, imprimante.id)}
                      nom={`Réglages de ${imprimante.nom}`}
                      libelleBouton="Enregistrer"
                      champs={champsImprimante(imprimante)}
                    />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-texte-doux">Aucune imprimante pour l&apos;instant.</p>
        )}
        {limite && actives >= limite ? (
          <p className="mt-4 text-sm text-texte-doux">
            Limite atteinte. Passez en Premium pour ajouter une imprimante par poste.
          </p>
        ) : (
          <div className="mt-4">
            <FormulaireSimple
              action={ajouterImprimante.bind(null, restaurant.id)}
              nom="Nouvelle imprimante"
              libelleBouton="Ajouter l'imprimante"
              champs={champsImprimante()}
            />
          </div>
        )}
      </Carte>

      <Carte>
        <TitreCarte>Impression automatique</TitreCarte>
        <DescriptionCarte>
          Choisissez si les commandes sortent sur papier, à l&apos;écran ou les deux, puis quel
          document sort sur quelle imprimante.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireAuto
            action={enregistrerSortieCommandes.bind(null, restaurant.id)}
            nom="Sortie des commandes"
            champs={[
              {
                type: "liste",
                name: "sortie",
                libelle: "Sortie des commandes",
                options: [
                  { valeur: "affichage", libelle: "Affichage seul (écrans)" },
                  { valeur: "impression", libelle: "Impression seule" },
                  { valeur: "impression_et_affichage", libelle: "Impression et affichage" },
                ],
                defaut: sortie,
              },
            ]}
          />
        </div>
        {sortie === "affichage" ? (
          <p className="mt-3 text-sm text-texte-doux">
            En « Affichage seul », rien n&apos;est imprimé automatiquement.
          </p>
        ) : null}
        {regles.length > 0 ? (
          <ul className="mt-4 divide-y divide-bordure" aria-label="Règles d'impression">
            {regles.map((regle) => {
              const destination = regle.poste_id ?? regle.categorie_id;
              const libelle = `${DOCUMENTS_IMPRESSION[regle.document]} sur ${nomImprimante.get(regle.imprimante_id) ?? "?"}`;
              return (
                <li
                  key={regle.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2"
                >
                  <span className="flex flex-col">
                    <span className="font-medium">{libelle}</span>
                    <span className="text-sm text-texte-doux">
                      {DECLENCHEURS_IMPRESSION.find((d) => d.valeur === regle.declencheur)?.libelle}
                      {destination ? ` · ${nomDestination.get(destination) ?? ""}` : ""} ·{" "}
                      {regle.copies} exemplaire{regle.copies > 1 ? "s" : ""}
                    </span>
                  </span>
                  <form action={supprimerRegle.bind(null, restaurant.id, regle.id)}>
                    <Bouton
                      type="submit"
                      variante="secondaire"
                      aria-label={`Supprimer : ${libelle}`}
                    >
                      Supprimer
                    </Bouton>
                  </form>
                </li>
              );
            })}
          </ul>
        ) : null}
        {imprimantes.length > 0 ? (
          <div className="mt-4">
            <FormulaireSimple
              action={ajouterRegle.bind(null, restaurant.id)}
              nom="Nouvelle règle d'impression"
              libelleBouton="Ajouter la règle"
              champs={[
                {
                  type: "liste",
                  name: "document",
                  libelle: "Document",
                  options: [
                    {
                      valeur: "ticket_preparation",
                      libelle: DOCUMENTS_IMPRESSION.ticket_preparation,
                    },
                    { valeur: "ticket_client", libelle: DOCUMENTS_IMPRESSION.ticket_client },
                    { valeur: "etiquette", libelle: "Étiquettes (une par produit)" },
                  ],
                },
                {
                  type: "liste",
                  name: "imprimanteId",
                  libelle: "Imprimante",
                  options: imprimantes.map((i) => ({
                    valeur: i.id,
                    libelle: `${i.nom}${i.usage === "etiquette" ? " (étiquettes)" : ""}`,
                  })),
                },
                {
                  type: "liste",
                  name: "declencheur",
                  libelle: "Moment",
                  options: DECLENCHEURS_IMPRESSION.map((d) => ({
                    valeur: d.valeur,
                    libelle: d.libelle,
                  })),
                },
                {
                  type: "liste",
                  name: "destination",
                  libelle: premium
                    ? "Produits concernés"
                    : "Produits concernés (Premium pour filtrer)",
                  options: [
                    {
                      valeur: "",
                      libelle: "Toute la commande (étiquettes : produits marqués « étiquette »)",
                    },
                    ...(premium
                      ? [
                          ...postes.map((p) => ({
                            valeur: `poste:${p.id}`,
                            libelle: `Poste ${p.nom}`,
                          })),
                          ...categories.map((c) => ({
                            valeur: `categorie:${c.id}`,
                            libelle: `Catégorie ${c.nom}`,
                          })),
                        ]
                      : []),
                  ],
                },
                {
                  type: "liste",
                  name: "copies",
                  libelle: "Exemplaires",
                  options: optionsNombre(suite(1, 5), String),
                  defaut: "1",
                },
              ]}
            />
          </div>
        ) : null}
      </Carte>

      <Carte>
        <TitreCarte>Print Bridge</TitreCarte>
        <DescriptionCarte>
          Installez le Print Bridge sur l&apos;ordinateur de la caisse (Windows), puis saisissez-y
          ce code. Il reste allumé en arrière-plan et imprime dès qu&apos;un ticket arrive.
        </DescriptionCarte>
        {ponts.length > 0 ? (
          <ul className="mt-4 divide-y divide-bordure" aria-label="Print Bridges">
            {ponts.map((pont) => (
              <li key={pont.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span className="flex items-center gap-2">
                  <span className="font-medium">{pont.nom}</span>
                  <Badge ton={pont.connecte ? "succes" : "alerte"}>
                    {pont.connecte ? "Connecté" : "Hors ligne"}
                  </Badge>
                </span>
                <form action={revoquerPont.bind(null, restaurant.id, pont.id)}>
                  <Bouton type="submit" variante="secondaire" aria-label={`Révoquer ${pont.nom}`}>
                    Révoquer
                  </Bouton>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-4">
          <CodePont action={genererCodePont.bind(null, restaurant.id)} />
        </div>
      </Carte>

      <Carte>
        <TitreCarte className="flex items-center gap-2">Historique des impressions</TitreCarte>
        <DescriptionCarte>
          Chaque document a un identifiant unique : il n&apos;est jamais imprimé deux fois par
          erreur. Une réimpression porte la mention « DUPLICATA ».
          {aVerifier.length > 0
            ? ` ${aVerifier.length} impression${aVerifier.length > 1 ? "s" : ""} à vérifier.`
            : ""}
        </DescriptionCarte>
        {travaux.length > 0 ? (
          <ul className="mt-4 divide-y divide-bordure" aria-label="Historique des impressions">
            {travaux.map((travail) => {
              const imprimanteTravail = imprimantes.find((i) => i.id === travail.imprimante_id);
              const largeur =
                imprimanteTravail?.usage === "etiquette"
                  ? 58
                  : (imprimanteTravail?.largeur_mm ?? 80);
              const libelle = `${DOCUMENTS_IMPRESSION[travail.document]}${travail.numero ? ` n° ${travail.numero}` : ""}`;
              return (
                <li key={travail.id} className="flex flex-col gap-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="flex flex-col">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        {libelle}
                        <Badge ton={TON_STATUT[travail.statut]}>
                          {STATUTS_IMPRESSION[travail.statut]}
                        </Badge>
                        {travail.duplicata ? <Badge>Duplicata</Badge> : null}
                      </span>
                      <span className="text-sm text-texte-doux">
                        {nomImprimante.get(travail.imprimante_id) ?? "?"} ·{" "}
                        {formaterDateHeure(travail.cree_le, restaurant.fuseauHoraire)}
                        {travail.derniere_erreur ? ` · ${travail.derniere_erreur}` : ""}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-2">
                      {travail.statut === "a_verifier" || travail.statut === "erreur" ? (
                        <>
                          <form
                            action={resoudreTravail.bind(null, restaurant.id, travail.id, true)}
                          >
                            <Bouton
                              type="submit"
                              variante="secondaire"
                              aria-label={`${libelle} : le ticket est sorti`}
                            >
                              Il est sorti
                            </Bouton>
                          </form>
                          <form
                            action={resoudreTravail.bind(null, restaurant.id, travail.id, false)}
                          >
                            <Bouton
                              type="submit"
                              variante="secondaire"
                              aria-label={`${libelle} : abandonner`}
                            >
                              Abandonner
                            </Bouton>
                          </form>
                        </>
                      ) : null}
                      <form action={reimprimerTravail.bind(null, restaurant.id, travail.id)}>
                        <Bouton
                          type="submit"
                          variante="secondaire"
                          aria-label={`Réimprimer : ${libelle}`}
                        >
                          Réimprimer
                        </Bouton>
                      </form>
                    </span>
                  </div>
                  <details>
                    <summary className="cursor-pointer text-sm text-marque">Aperçu</summary>
                    <pre className="mt-2 w-fit max-w-full overflow-x-auto rounded-lg border border-bordure bg-white p-3 font-mono text-xs text-black">
                      {blocsEnTexte(
                        rendreDocument(travail.contenu as ContenuImpression, {
                          largeurMm: largeur,
                          duplicata: travail.duplicata,
                        }),
                        largeur,
                      )}
                    </pre>
                  </details>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-texte-doux">Aucune impression pour l&apos;instant.</p>
        )}
      </Carte>
      {premium || !(permissions as string[]).includes("abonnement.gerer") ? null : (
        <p className="text-sm text-texte-doux">
          <BadgePremium /> Une imprimante par poste (bar, grill…) et des bons filtrés par catégorie
          :{" "}
          <Link href={`/app/${slug}/abonnement`} className="text-marque hover:underline">
            voir les formules
          </Link>
          .
        </p>
      )}
    </>
  );
}
