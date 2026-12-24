import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  connecterSuperAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
  cliquerDansLeMenu,
} from "./outils";

test.describe("marketplace : découverte et vitrines", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("réglage de la vitrine, recherche, fiche, détail produit et mise à la une", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(180_000);

    const suffixe = Date.now();
    const nom = `Chez Thiéb ${suffixe}`;
    const proprietaire = await creerCompteConfirme("vitrine", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, nom);
    const admin = clientAdmin();
    const { data: categorie } = await admin
      .from("categories")
      .insert({ restaurant_id: restaurant.id, nom: "Plats" })
      .select("id")
      .single();
    const { error: erreurProduits } = await admin.from("produits").insert(
      [
        {
          restaurant_id: restaurant.id,
          categorie_id: categorie!.id,
          nom: "Thiéboudienne",
          description: "Riz au poisson, légumes",
          prix: 3500,
          allergenes: ["poisson"],
        },
        {
          restaurant_id: restaurant.id,
          categorie_id: categorie!.id,
          nom: "Yassa poulet",
          prix: 3000,
        },
        {
          restaurant_id: restaurant.id,
          categorie_id: categorie!.id,
          nom: "Repas du personnel",
          prix: 500,
          visible_marketplace: false,
        },
        // Les colonnes absentes d'une ligne prennent leur valeur par défaut, pas NULL.
      ],
      { defaultToNull: false },
    );
    expect(erreurProduits).toBeNull();

    // 1. Invisible tant que le restaurant n'a pas publié sa vitrine.
    const visiteur = await (await browser.newContext()).newPage();
    expect((await visiteur.goto(`/restaurants/${restaurant.slug}`))?.status()).toBe(404);

    // 2. Le restaurant règle sa vitrine.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await cliquerDansLeMenu(page.getByRole("navigation", { name: "Menu du restaurant" }), {
      name: "Marketplace",
    });
    await expect(page.getByRole("heading", { name: "Marketplace", level: 1 })).toBeVisible();
    const vitrine = page.getByRole("form", { name: "Vitrine" });
    await vitrine.getByLabel("Présence sur la marketplace").selectOption("commande");
    await vitrine.getByLabel("Présentation du restaurant").fill("Cuisine sénégalaise maison.");
    for (const cuisine of ["Africaine", "Sénégalaise", "Grillades", "Burgers"]) {
      await vitrine.getByLabel(cuisine, { exact: true }).check();
    }
    await vitrine.getByRole("button", { name: "Enregistrer la vitrine" }).click();
    await expect(vitrine.getByText("Choisissez trois cuisines au maximum.")).toBeVisible();
    await expect(vitrine.getByLabel("Burgers", { exact: true })).toBeChecked();
    await vitrine.getByLabel("Burgers", { exact: true }).uncheck();
    await vitrine.getByRole("button", { name: "Enregistrer la vitrine" }).click();
    await expect(vitrine.getByText("Vitrine enregistrée.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Voir ma vitrine" })).toBeVisible();
    await expect(page.getByText("Activez « À emporter » ou la livraison")).toBeVisible();

    // 2 bis. Il choisit son produit vedette pour la bannière « à la une » (produits en ligne seulement).
    const vedette = page.getByRole("form", { name: "Produit vedette" });
    await expect(vedette.getByLabel("Automatique")).toBeChecked();
    await expect(vedette).not.toContainText("Repas du personnel");
    await vedette.getByLabel(/Yassa poulet/).check();
    await vedette.getByRole("button", { name: "Enregistrer le produit vedette" }).click();
    await expect(vedette.getByText("Produit vedette enregistré.")).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("form", { name: "Produit vedette" }).getByLabel(/Yassa poulet/),
    ).toBeChecked();

    // 3. Un visiteur le trouve par son nom (sans accents), puis par sa cuisine.
    await visiteur.goto("/");
    await expect(visiteur.getByRole("heading", { level: 1, name: "Eatresto" })).toBeVisible();
    const recherche = visiteur.getByRole("search", { name: "Rechercher un restaurant" });
    await recherche.getByLabel("Restaurant ou cuisine").fill(`chez thieb ${suffixe}`);
    await recherche.getByRole("button", { name: "Rechercher" }).click();
    await expect(visiteur).toHaveURL(/\/restaurants\?/);
    const resultats = visiteur.getByRole("list", { name: "Résultats" });
    await expect(resultats.getByRole("link")).toHaveCount(1);
    await expect(resultats).toContainText(nom);
    await expect(resultats).toContainText("Africaine · Sénégalaise · Grillades");

    await visiteur.goto("/");
    await cliquerDansLeMenu(visiteur.getByRole("navigation", { name: "Cuisines" }), {
      name: /Sénégalaise/,
    });
    await expect(
      visiteur.getByRole("heading", { name: "Restaurants : Sénégalaise" }),
    ).toBeVisible();
    await expect(visiteur.getByRole("list", { name: "Résultats" })).toContainText(nom);

    // 4. Fiche restaurant : description et carte publiée, sans les produits masqués.
    await visiteur.getByRole("link", { name: new RegExp(nom) }).click();
    await expect(visiteur.getByRole("heading", { level: 1, name: nom })).toBeVisible();
    await expect(visiteur.getByText("Cuisine sénégalaise maison.")).toBeVisible();
    const plats = visiteur.getByRole("list", { name: "Produits : Plats" });
    await expect(plats).toContainText("Thiéboudienne");
    await expect(plats).not.toContainText("Repas du personnel");

    // 5. Détail produit.
    await plats.getByRole("link", { name: /Thiéboudienne/ }).click();
    await expect(visiteur.getByRole("heading", { level: 1, name: "Thiéboudienne" })).toBeVisible();
    await expect(visiteur.getByText("Allergènes : poisson")).toBeVisible();
    await expect(visiteur.getByText(/3\s500\sFCFA/)).toBeVisible();

    // 6. Le Super Admin ajoute une cuisine et met le restaurant à la une.
    const superAdmin = await (await browser.newContext()).newPage();
    await connecterSuperAdmin(superAdmin);
    await superAdmin.goto("/admin/marketplace");
    await expect(
      superAdmin.getByRole("heading", { level: 1, name: "Catégories et mises en avant" }),
    ).toBeVisible();
    const nouvelleCuisine = superAdmin.getByRole("form", { name: "Nouvelle catégorie de cuisine" });
    await nouvelleCuisine.getByLabel("Nom").fill(`Fusion ${suffixe}`);
    await nouvelleCuisine.getByRole("button", { name: "Ajouter la catégorie" }).click();
    await expect(superAdmin.getByRole("list", { name: "Catégories de cuisine" })).toContainText(
      `Fusion ${suffixe}`,
    );
    const une = superAdmin.getByRole("form", { name: "Mettre un restaurant à la une" });
    await une.getByLabel("Adresse du restaurant").fill(restaurant.slug);
    await une.getByLabel("Accroche (facultatif)").fill("Nouveau à Abidjan");
    await une.getByRole("button", { name: "Mettre à la une" }).click();
    await expect(une.getByText(`${nom} est à la une.`)).toBeVisible();

    await visiteur.goto("/");
    // À la une : en tête de la liste de tous les restaurants de l'accueil, avec son badge.
    const accueil = visiteur.getByRole("list", { name: "Tous les restaurants" });
    await expect(accueil.getByRole("listitem").filter({ hasText: nom })).toContainText("À la une");
    // Avec un produit en ligne, le restaurant à la une est dans la bannière « Les plats à la une »,
    // avec le produit vedette qu'il a choisi ; la bannière mène à la fiche du produit.
    const banniere = visiteur.getByRole("list", { name: "Produits à la une" });
    const carte = banniere.getByRole("link", { name: new RegExp(nom) });
    await expect(carte).toContainText("Yassa poulet");
    await expect(carte).toContainText(/3\s000\sFCFA/);
    await carte.click();
    await expect(visiteur.getByRole("heading", { level: 1, name: "Yassa poulet" })).toBeVisible();
  });
});
