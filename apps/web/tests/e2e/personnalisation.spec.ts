import sharp from "sharp";
import { expect, test, type Page } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

const photo = (couleur: string) =>
  sharp({ create: { width: 640, height: 480, channels: 3, background: couleur } })
    .jpeg()
    .toBuffer();

async function creerArticle(page: Page, nom: string, couleur: string) {
  const formulaire = page.getByRole("form", { name: "Nouvel article" });
  await formulaire.getByLabel("Nom de l'article").fill(nom);
  await formulaire
    .getByLabel("Photo")
    .setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: await photo(couleur) });
  // La photo choisie s'affiche avant l'enregistrement, puis disparaît avec le formulaire vidé.
  const apercu = formulaire.getByAltText("Aperçu de la photo choisie");
  await expect(apercu).toHaveJSProperty("naturalWidth", 640);
  await formulaire.getByRole("button", { name: "Créer l'article" }).click();
  await expect(page.getByText(`Article « ${nom} » créé.`)).toBeVisible();
  await expect(apercu).toBeHidden();
}

test.describe("personnalisation des produits", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("articles, groupes et étapes, puis commande étape par étape comme sur une borne", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name === "tablette", "Vérifié sur ordinateur et mobile");
    test.setTimeout(120_000);

    const proprietaire = await creerCompteConfirme("borne", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Borne ${Date.now()}`);
    const admin = clientAdmin();
    await admin
      .from("restaurants")
      .update({ presence_marketplace: "commande" })
      .eq("id", restaurant.id);
    await admin
      .from("modes_commande")
      .update({ actif: true })
      .eq("restaurant_id", restaurant.id)
      .eq("mode", "click_collect");
    const { data: categories } = await admin
      .from("categories")
      .select("id, nom")
      .eq("restaurant_id", restaurant.id);
    const categorie = (nom: string) => categories!.find((c) => c.nom === nom)!.id;
    const { data: burger } = await admin
      .from("produits")
      .insert({
        restaurant_id: restaurant.id,
        nom: "Burger maison",
        prix: 3000,
        categorie_id: categorie("Burgers"),
      })
      .select("id")
      .single();
    await admin.from("produits").insert({
      restaurant_id: restaurant.id,
      nom: "Bissap",
      prix: 500,
      categorie_id: categorie("Boissons"),
    });

    // 1. Trois étapes avec leur nombre d'articles minimum requis.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/catalogue/produits/${burger!.id}`);
    // La composition est facultative ; le client la lit sous le nom du produit.
    await page.getByLabel("Composition", { exact: true }).fill("Steak, cheddar, salade");
    await page.getByRole("button", { name: "Enregistrer le produit" }).click();
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("produits")
          .select("composition")
          .eq("id", burger!.id)
          .single();
        return data?.composition;
      })
      .toBe("Steak, cheddar, salade");
    const nouvelleEtape = page.getByRole("form", { name: "Nouvelle étape" });
    for (const [titre, minimum, maximum] of [
      ["Choisis ta base", "1", "1"],
      ["Choisis ta viande", "1", ""],
      ["Choisis ta sauce", "0", ""],
    ] as const) {
      await nouvelleEtape.getByLabel("Titre de l'étape").fill(titre);
      await nouvelleEtape.getByLabel("Articles minimum requis").fill(minimum);
      await nouvelleEtape.getByLabel("Articles maximum").fill(maximum);
      await nouvelleEtape.getByRole("button", { name: "Ajouter l'étape" }).click();
      await expect(page.getByText(`Étape « ${titre} » ajoutée.`)).toBeVisible();
    }

    // 2. Articles avec photo, puis un groupe qui en réunit deux.
    await creerArticle(page, "Pain noir", "#2b2320");
    await creerArticle(page, "Pain rouge", "#b3261e");
    await creerArticle(page, "Poulet", "#e0a458");
    await creerArticle(page, "Sauce algérienne", "#d9722e");
    const { data: enregistres } = await admin
      .from("ingredients")
      .select("image_chemin")
      .eq("restaurant_id", restaurant.id);
    expect(enregistres).toHaveLength(4);
    for (const { image_chemin } of enregistres!) expect(image_chemin).toMatch(/\.webp$/);

    const groupes = page.getByRole("region", { name: "Groupes" });
    await groupes.getByLabel("Nom du groupe").fill("Base pain burger");
    await groupes.getByRole("button", { name: "Créer le groupe" }).click();
    await expect(page.getByText("Groupe « Base pain burger » créé.")).toBeVisible();
    const articles = page.getByRole("region", { name: "Articles" });
    await articles.getByRole("checkbox", { name: "Pain noir" }).check();
    await articles.getByRole("checkbox", { name: "Pain rouge" }).check();
    await articles.getByRole("button", { name: "Ajouter au groupe" }).click();
    await expect(page.getByText("Articles ajoutés au groupe.")).toBeVisible();

    // Modifier, garnir et dupliquer un groupe, puis dupliquer un article.
    await groupes.getByRole("button", { name: "Dupliquer le groupe Base pain burger" }).click();
    const fenetreGroupe = page.getByRole("dialog", { name: "Modifier le groupe" });
    await expect(fenetreGroupe.getByLabel("Nom du groupe")).toHaveValue("Base pain burger (copie)");
    await fenetreGroupe.getByLabel("Nom du groupe").fill("Pains du midi");
    await fenetreGroupe.getByRole("button", { name: "Enregistrer" }).click();
    await expect(fenetreGroupe).toBeHidden();
    const midi = groupes.getByRole("listitem", { name: "Pains du midi" });
    await expect(midi).toContainText("Pain noir");
    await expect(midi).toContainText("Pain rouge");
    await midi.getByRole("button", { name: /^Ajouter un article/ }).click();
    const ajout = page.getByRole("dialog", { name: "Ajouter à « Pains du midi »" });
    await expect(ajout.getByRole("checkbox", { name: "Pain noir" })).toHaveCount(0);
    await ajout.getByRole("checkbox", { name: "Poulet" }).check();
    await ajout.getByRole("button", { name: "Ajouter au groupe (1)" }).click();
    await expect(midi).toContainText("Poulet");
    await midi.getByRole("button", { name: /^Ajouter un article/ }).click();
    await ajout.getByLabel("Nom de l'article").fill("Pain complet");
    await ajout.getByRole("button", { name: "Créer et ajouter au groupe" }).click();
    await expect(midi).toContainText("Pain complet");
    await articles.getByRole("button", { name: "Dupliquer l'article Pain rouge" }).click();
    const fenetreArticle = page.getByRole("dialog", { name: "Modifier l'article" });
    await expect(fenetreArticle.getByLabel("Nom de l'article")).toHaveValue("Pain rouge (copie)");
    await expect(fenetreArticle.getByAltText("Photo actuelle")).toBeVisible();
    await fenetreArticle.getByRole("button", { name: "Supprimer l'article" }).click();
    await expect(page.getByText("Article supprimé.")).toBeVisible();
    // L'original n'a pas changé.
    await expect(groupes.getByRole("listitem", { name: "Base pain burger" })).not.toContainText(
      "Poulet",
    );

    // 3. Le groupe va dans l'étape 1 ; les articles vont directement dans les étapes 2 et 3.
    const etape1 = page.getByRole("listitem", { name: "Étape 1 : Choisis ta base" });
    await etape1.getByRole("button", { name: "Ajouter un groupe à Choisis ta base" }).click();
    const choixGroupe = page.getByRole("dialog", {
      name: "Ajouter un groupe à « Choisis ta base »",
    });
    await choixGroupe.getByRole("button", { name: "Ajouter le groupe Base pain burger" }).click();
    await expect(choixGroupe).toBeHidden();
    await expect(page.getByText(/2 articles ajoutés à l'étape/)).toBeVisible();
    await articles.getByRole("checkbox", { name: "Poulet" }).check();
    await articles.getByLabel("Étape").selectOption({ label: "Étape 2 : Choisis ta viande" });
    await articles.getByRole("button", { name: "Ajouter à l'étape" }).click();
    await expect(articles.getByText(/1 article ajouté à l'étape/)).toBeVisible();
    // Sur l'étape 3, un par un et sans groupe : un article existant, puis un article créé sur place.
    const etape3 = page.getByRole("listitem", { name: "Étape 3 : Choisis ta sauce" });
    const ajouterArticle = etape3.getByRole("button", {
      name: "Ajouter un article à Choisis ta sauce",
    });
    await ajouterArticle.click();
    const choixArticle = page.getByRole("dialog", {
      name: "Ajouter un article à « Choisis ta sauce »",
    });
    await choixArticle.getByRole("checkbox", { name: "Sauce algérienne" }).check();
    await choixArticle.getByRole("button", { name: "Ajouter à l'étape (1)" }).click();
    await expect(etape3.getByLabel("Prix de base de Sauce algérienne")).toBeVisible();
    await ajouterArticle.click();
    await expect(choixArticle.getByRole("checkbox", { name: "Sauce algérienne" })).toHaveCount(0);
    await choixArticle.getByLabel("Nom de l'article").fill("Harissa");
    await choixArticle.getByRole("button", { name: "Créer et ajouter à l'étape" }).click();
    await expect(etape3.getByLabel("Prix de base de Harissa")).toBeVisible();
    await expect(etape3.getByText(/^Groupe /)).toHaveCount(0);
    // Un groupe déjà présent ne peut pas être ajouté deux fois.
    await etape1.getByRole("button", { name: "Ajouter un groupe à Choisis ta base" }).click();
    await expect(
      choixGroupe.getByRole("button", { name: "Ajouter le groupe Base pain burger" }),
    ).toBeDisabled();
    await choixGroupe.getByRole("button", { name: "Fermer" }).click();

    // 4. Prix de base, Prix supplément, Nbre sup maxi et Qté ajout sup sur la ligne du poulet.
    const viande = page.getByRole("listitem", { name: "Étape 2 : Choisis ta viande" });
    await viande.getByLabel("Prix de base de Poulet").fill("200,00");
    await expect(viande.getByLabel("QTE de Poulet")).toHaveCount(0);
    await viande.getByLabel("Nbre sup maxi de Poulet").fill("2");
    await viande.getByLabel("Prix supplément de Poulet").fill("500,50");
    await viande.getByLabel("Prix supplément de Poulet").press("Enter");
    await expect(viande.getByText("Prix invalide.")).toBeVisible();
    await viande.getByLabel("Prix supplément de Poulet").fill("500");
    await viande.getByLabel("Prix supplément de Poulet").blur();
    await expect(viande.getByLabel("Prix supplément de Poulet")).toHaveValue("500,00");
    await expect(viande.getByText(/puis \+ 500,00\sFCFA par unité à partir de 2/)).toBeVisible();
    await expect(viande.getByText("Prix et quantités enregistrés.")).toBeVisible();
    await expect(viande.getByLabel("Prix supplément de Poulet")).toHaveValue("500,00");
    const rouge = page.getByRole("listitem", { name: "Étape 1 : Choisis ta base" });
    await expect(rouge.getByText("Groupe Base pain burger")).toBeVisible();
    await rouge.getByLabel("Prix de base de Pain rouge").fill("150");
    await rouge.getByLabel("Prix de base de Pain rouge").blur();
    await expect(rouge.getByText("Prix et quantités enregistrés.")).toBeVisible();

    // Un supplément facultatif, payé dès le premier : Qté ajout sup à 0 ne bloque pas.
    const sauces = page.getByRole("listitem", { name: "Étape 3 : Choisis ta sauce" });
    await sauces.getByLabel("Prix supplément de Harissa").fill("100");
    await sauces.getByLabel("Qté ajout sup de Harissa").fill("0");
    await expect(sauces.getByText(/^100,00\sFCFA, 1 seul possible\.$/)).toBeVisible();
    await sauces.getByLabel("Qté ajout sup de Harissa").blur();
    await expect(sauces.getByLabel("Qté ajout sup de Harissa")).toHaveValue("1");
    await expect(sauces.getByText("Prix et quantités enregistrés.")).toBeVisible();
    // La saisie s'enregistre seule : elle ne revient pas à 2 en rechargeant la page.
    await sauces.getByLabel("Qté ajout sup de Sauce algérienne").fill("3");
    await sauces.getByLabel("Qté ajout sup de Sauce algérienne").blur();
    await expect(sauces.getByText("Enregistrement…")).toBeHidden();
    await expect(sauces.getByText("Prix et quantités enregistrés.")).toBeVisible();
    await page.reload();
    await expect(sauces.getByLabel("Qté ajout sup de Sauce algérienne")).toHaveValue("3");
    await expect(sauces.getByLabel("Qté ajout sup de Harissa")).toHaveValue("1");
    await expect(viande.getByLabel("Nbre sup maxi de Poulet")).toHaveValue("2");

    // Dupliquer les réglages : d'un article à son groupe (et retour), d'une étape, puis d'un groupe.
    await rouge
      .getByRole("button", {
        name: "Appliquer à tous les articles du groupe les réglages de Pain rouge",
      })
      .click();
    await expect(
      rouge.getByText("Réglages de « Pain rouge » appliqués à 1 autre article."),
    ).toBeVisible();
    await expect(rouge.getByLabel("Prix de base de Pain noir")).toHaveValue("150,00");
    await rouge.getByRole("button", { name: "Annuler" }).click();
    await expect(rouge.getByText("Réglages précédents remis.")).toBeVisible();
    await expect(rouge.getByLabel("Prix de base de Pain noir")).toHaveValue("0,00");

    await viande.getByRole("button", { name: /^Dupliquer l'étape/ }).click();
    const copieEtape = page.getByRole("dialog", {
      name: "Dupliquer l'étape « Choisis ta viande »",
    });
    await expect(copieEtape.getByRole("checkbox", { name: "Burger maison" })).toHaveCount(0);
    await copieEtape.getByRole("checkbox", { name: "Bissap" }).check();
    await copieEtape.getByRole("button", { name: "Dupliquer sur 1 produit" }).click();
    await expect(
      viande.getByText("Étape « Choisis ta viande » copiée sur 1 produit."),
    ).toBeVisible();

    await rouge
      .getByRole("button", { name: "Dupliquer le groupe Base pain burger vers une autre étape" })
      .click();
    const copieGroupe = page.getByRole("dialog", {
      name: "Dupliquer le groupe « Base pain burger »",
    });
    await copieGroupe.getByLabel("1. Choisissez le produit").selectOption({ label: "Bissap" });
    await copieGroupe
      .getByLabel("2. Choisissez l'étape de ce produit")
      .selectOption({ label: "Créer une nouvelle étape" });
    await copieGroupe.getByLabel("Titre de l'étape").fill("Choisis ton pain");
    await copieGroupe.getByRole("button", { name: "Dupliquer le groupe" }).click();
    await expect(copieGroupe.getByText("C'est ajouté à « Bissap ».")).toBeVisible();
    await copieGroupe.getByRole("link", { name: "Voir le produit" }).click();

    // Sur l'autre produit, tout est là avec les mêmes réglages.
    const viandeBissap = page.getByRole("listitem", { name: "Étape 1 : Choisis ta viande" });
    const painBissap = page.getByRole("listitem", { name: "Étape 2 : Choisis ton pain" });
    await expect(viandeBissap.getByLabel("Prix de base de Poulet")).toHaveValue("200,00");
    await expect(viandeBissap.getByLabel("Prix supplément de Poulet")).toHaveValue("500,00");
    await expect(viandeBissap.getByLabel("Nbre sup maxi de Poulet")).toHaveValue("2");
    await expect(painBissap.getByText("Groupe Base pain burger")).toBeVisible();
    await expect(painBissap.getByLabel("Prix de base de Pain rouge")).toHaveValue("150,00");

    // Vers une étape du même produit, deux fois : pas de doublon, les derniers réglages gagnent.
    const versViande = async () => {
      await painBissap
        .getByRole("button", { name: "Dupliquer le groupe Base pain burger vers une autre étape" })
        .click();
      await copieGroupe.getByLabel("1. Choisissez le produit").selectOption({ label: "Bissap" });
      await expect(copieGroupe.getByLabel("2. Choisissez l'étape de ce produit")).not.toContainText(
        "Choisis ton pain",
      );
      await copieGroupe.getByRole("button", { name: "Dupliquer le groupe" }).click();
      await copieGroupe.getByRole("button", { name: "Rester ici" }).click();
    };
    await versViande();
    await viandeBissap.getByLabel("Prix de base de Pain rouge").fill("160");
    await viandeBissap.getByLabel("Prix de base de Pain rouge").blur();
    await expect(viandeBissap.getByText("Prix et quantités enregistrés.")).toBeVisible();
    await versViande();
    await expect(viandeBissap.getByLabel("Prix de base de Pain rouge")).toHaveCount(1);
    await expect(viandeBissap.getByLabel("Prix de base de Pain rouge")).toHaveValue("150,00");
    await painBissap.getByRole("button", { name: /^Supprimer l'étape/ }).click();
    await expect(painBissap).toBeHidden();
    await viandeBissap.getByRole("button", { name: /^Supprimer l'étape/ }).click();
    await expect(viandeBissap).toBeHidden();

    // Onglets du catalogue : variantes de tous les produits, enregistrées en quittant le champ.
    await page.goto(`/app/${restaurant.slug}/catalogue`);
    const onglets = page.getByRole("navigation", { name: "Onglets du catalogue" });
    await onglets.getByRole("link", { name: "Variantes" }).click();
    await expect(page).toHaveURL(/\/catalogue\/variantes$/);
    const variante = page.getByRole("form", { name: "Nouvelle variante", exact: true });
    await variante.getByLabel("Variante").fill("Grand");
    await variante.getByLabel("Prix (FCFA)").fill("800");
    await variante.getByRole("button", { name: "Créer la variante" }).click();
    await expect(variante.getByText("Choisissez un produit.")).toBeVisible();
    await variante.getByLabel("Produit").selectOption({ label: "Bissap" });
    await variante.getByRole("button", { name: "Créer la variante" }).click();
    await expect(page.getByText("Variante « Grand » ajoutée.")).toBeVisible();
    const grand = page.getByRole("listitem", { name: "Bissap, Grand", exact: true });
    await grand.getByLabel("Prix (FCFA)").fill("900");
    await grand.getByLabel("Prix (FCFA)").blur();
    await expect(grand.getByText("Enregistré.")).toBeVisible();
    await page.reload();
    await expect(grand.getByLabel("Prix (FCFA)")).toHaveValue("900");
    await grand.getByRole("button", { name: "Supprimer la variante Grand de Bissap" }).click();
    await expect(page.getByText("Aucune variante pour l'instant.")).toBeVisible();

    // Onglet « Groupes » : choisir le produit, puis une étape ou une nouvelle.
    await onglets.getByRole("link", { name: "Groupes" }).click();
    await expect(articles).toBeHidden();
    const bouton = page.getByRole("button", {
      name: "Ajouter le groupe Pains du midi à un produit",
    });
    await bouton.click();
    const versEtape = page.getByRole("dialog", { name: "Ajouter à un produit" });
    await versEtape.getByLabel("1. Choisissez le produit").selectOption({ label: "Bissap" });
    await versEtape.getByRole("button", { name: "Ajouter à l'étape" }).click();
    await expect(versEtape.getByText("Le titre est obligatoire.")).toBeVisible();
    await versEtape.getByLabel("Titre de l'étape").fill("Avec ton bissap");
    await versEtape.getByLabel("Articles minimum requis").fill("0");
    await versEtape.getByRole("button", { name: "Ajouter à l'étape" }).click();
    await expect(versEtape.getByText("C'est ajouté à « Bissap ».")).toBeVisible();
    await versEtape.getByRole("button", { name: "Rester ici" }).click();
    await onglets.getByRole("link", { name: "Articles" }).click();
    await articles.getByRole("checkbox", { name: "Sauce algérienne" }).check();
    await articles.getByRole("button", { name: "Ajouter à un produit" }).click();
    await versEtape.getByLabel("1. Choisissez le produit").selectOption({ label: "Bissap" });
    await expect(versEtape.getByLabel("2. Choisissez l'étape de ce produit")).toContainText(
      "Étape 1 : Avec ton bissap",
    );
    await versEtape.getByRole("button", { name: "Ajouter à l'étape" }).click();
    await versEtape.getByRole("link", { name: "Régler les prix" }).click();
    const etapeBissap = page.getByRole("listitem", { name: "Étape 1 : Avec ton bissap" });
    for (const nom of ["Pain noir", "Pain rouge", "Poulet", "Pain complet", "Sauce algérienne"]) {
      await expect(etapeBissap.getByLabel(`Prix de base de ${nom}`)).toBeVisible();
    }
    await etapeBissap.getByRole("button", { name: /^Supprimer l'étape/ }).click();
    await expect(etapeBissap).toBeHidden();

    // 5. Le client compose son burger écran par écran.
    const client = await (await browser.newContext(infos.project.use)).newPage();
    client.setDefaultTimeout(10_000);
    await client.goto(`/restaurants/${restaurant.slug}`);
    // Le « + » de la carte est sur tous les produits ; celui d'un produit à composer ouvre les étapes.
    await expect(client.getByRole("button", { name: "Ajouter Bissap" })).toBeVisible();
    await client.getByRole("button", { name: "Composer Burger maison" }).click();
    const parcours = client.getByRole("dialog", { name: "Burger maison" });
    await expect(parcours.getByText("Étape 1 sur 3")).toBeVisible();
    await expect(parcours.getByRole("group", { name: "Composition" })).toContainText(
      "Steak, cheddar, salade",
    );
    await parcours.getByLabel("Pain noir").check();
    await parcours.getByRole("button", { name: "Retour" }).click();
    await expect(parcours).toBeHidden();
    await client.getByRole("link", { name: "Commencer ma commande" }).click();
    await expect(client).toHaveURL(/\/commander$/);
    await client.getByRole("button", { name: "Boissons" }).click();
    await client.getByRole("button", { name: "Ajouter Bissap" }).click();
    await expect(client.getByTestId("total-borne")).toHaveText(/^500,00\sFCFA$/);
    await client.getByRole("button", { name: "Burgers" }).click();
    await client.getByRole("button", { name: "Composer Burger maison" }).click();
    const borne = client.getByRole("dialog", { name: "Burger maison" });
    await expect(borne.getByText("Étape 1 sur 3")).toBeVisible();
    await borne.getByRole("button", { name: "Suivant" }).click();
    // Un choix obligatoire manque : une fenêtre le dit et l'étape ne change pas.
    const alerte = client.getByRole("dialog", { name: "Faites un choix" });
    await expect(alerte).toContainText("Choisissez au moins 1 article dans « Choisis ta base »");
    await alerte.getByRole("button", { name: "J'ai compris" }).click();
    await expect(alerte).toBeHidden();
    await expect(borne.getByText("Étape 1 sur 3")).toBeVisible();
    await expect(borne.getByText("« Choisis ta base » : faites un choix.")).toBeVisible();
    await borne.getByLabel("Pain noir").check();
    await borne.getByLabel("Pain rouge").check();
    await expect(borne.getByRole("radio", { name: /Pain noir/ })).not.toBeChecked();
    await expect(borne.getByTestId("prix-en-cours")).toHaveText(/3\s150,00\sFCFA/);
    // Le prix en cours suit chaque choix, à côté du nom du produit.
    const prixEnCours = borne.getByTestId("prix-en-cours");
    await expect(prixEnCours).toHaveText(/3\s150,00\sFCFA/);
    await borne.getByRole("button", { name: "Suivant" }).click();
    await expect(borne.getByText("Étape 2 sur 3")).toBeVisible();
    // « Retour » garde les choix déjà faits.
    await borne.getByRole("button", { name: "Retour" }).click();
    await expect(borne.getByText("Étape 1 sur 3")).toBeVisible();
    await expect(borne.getByRole("radio", { name: /Pain rouge/ })).toBeChecked();
    await borne.getByRole("button", { name: "Suivant" }).click();
    await borne.getByLabel("Poulet").check();
    await borne.getByRole("button", { name: "Plus de Poulet" }).click();
    await expect(borne.getByTestId("prix-en-cours")).toHaveText(/3\s850,00\sFCFA/);
    await expect(prixEnCours).toHaveText(/3\s850,00\sFCFA/);
    await borne.getByRole("button", { name: "Suivant" }).click();
    await expect(borne.getByRole("checkbox", { name: /Harissa \+ 100,00\sFCFA/ })).toBeVisible();
    await borne.getByRole("button", { name: "Suivant" }).click();
    const recapitulatif = borne.getByRole("region", { name: "Récapitulatif" });
    // La composition se lit d'une traite, sans le titre des étapes.
    await expect(recapitulatif).toContainText("Pain rouge, 2 × Poulet");
    await expect(recapitulatif).not.toContainText("Choisis ta base");

    // Retour en arrière pour ajouter une sauce : les autres choix sont gardés.
    await borne.getByRole("button", { name: "Modifier mes choix" }).click();
    await expect(borne.getByText("Étape 1 sur 3")).toBeVisible();
    await borne.getByRole("button", { name: "Suivant" }).click();
    await borne.getByRole("button", { name: "Suivant" }).click();
    await borne.getByLabel("Sauce algérienne").check();
    await borne.getByRole("button", { name: "Suivant" }).click();
    await expect(recapitulatif).toContainText("Pain rouge, 2 × Poulet, Sauce algérienne");
    await borne.getByRole("button", { name: /^Ajouter à ma commande/ }).click();
    await expect(client.getByText("Burger maison ajouté à votre commande.")).toBeVisible();
    await expect(client.getByTestId("total-borne")).toHaveText(/4\s350,00\sFCFA/);
    // Le panier reste visible sur la carte : on peut continuer ou valider directement.
    await expect(client.getByRole("link", { name: "Valider la commande" })).toBeVisible();
    await client.getByRole("button", { name: "Ma commande" }).click();
    await client.getByRole("button", { name: "Ajouter un produit" }).click();
    await expect(client.getByRole("navigation", { name: "Rubriques" })).toBeVisible();
    await client.getByRole("button", { name: "Ma commande" }).click();
    const commande = client.getByRole("region", { name: "Ma commande" });
    // Une ligne par étape, sans son titre (R5.16).
    for (const ligne of ["Pain rouge", "2 × Poulet", "Sauce algérienne"]) {
      await expect(commande.getByText(ligne, { exact: true })).toBeVisible();
    }
    await commande.getByRole("button", { name: "Retirer un Bissap" }).click();
    await expect(client.getByTestId("total-borne")).toHaveText(/3\s850,00\sFCFA/);
    await client.getByRole("link", { name: "Valider la commande" }).click();
    await expect(client.getByRole("list", { name: "Panier" })).toContainText("2 × Poulet");
    await expect(client.getByRole("link", { name: "+ Ajouter un autre produit" })).toBeVisible();
    await expect(client.getByTestId("total-panier")).toHaveText(/3\s850\sFCFA/);
    await client.context().close();

    // 6. Le même parcours en caisse : la base recalcule le même total.
    const { data: article } = await admin
      .from("ingredients")
      .select("image_chemin")
      .eq("restaurant_id", restaurant.id)
      .eq("nom", "Poulet")
      .single();
    await admin
      .from("produits")
      .update({ image_chemin: article!.image_chemin })
      .eq("id", burger!.id);
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    // La photo du produit est sur sa carte.
    const carteBurger = page.getByRole("button", { name: "Ajouter Burger maison" });
    await expect(carteBurger.locator("img")).toHaveAttribute("src", /\.webp/);
    await carteBurger.click();
    const caisse = page.getByRole("dialog", { name: "Burger maison" });
    await expect(caisse.getByRole("group", { name: "Composition" })).toBeVisible();
    await caisse.getByLabel("Pain noir").check();
    await caisse.getByRole("button", { name: "Suivant" }).click();
    await caisse.getByLabel("Poulet").check();
    await caisse.getByRole("button", { name: "Plus de Poulet" }).click();
    await caisse.getByRole("button", { name: "Suivant" }).click();
    await caisse.getByRole("button", { name: "Suivant" }).click();
    await caisse.getByRole("button", { name: /^Ajouter au panier/ }).click();
    await page.getByRole("button", { name: "Valider la commande" }).click();
    await expect(page.getByText("Commande n° S1 enregistrée.")).toBeVisible();
    await page.getByRole("link", { name: "Voir la commande" }).click();
    await expect(page.getByRole("list", { name: "Produits de la commande" })).toContainText(
      /2 × Poulet \(\+ 700\sFCFA\)/,
    );
    await expect(page.getByText(/3\s700\sFCFA/).first()).toBeVisible();
  });
});
