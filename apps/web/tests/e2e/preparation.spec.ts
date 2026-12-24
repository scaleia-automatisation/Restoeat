import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
  cliquerDansLeMenu,
} from "./outils";

test.describe("postes et écrans de préparation", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("postes, écran en temps réel, validation par quantité, appairage et révocation", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(180_000);

    const proprietaire = await creerCompteConfirme("cuisine", "Fatou");
    const restaurant = await creerRestaurantPour(proprietaire, `Grill ${Date.now()}`);
    const admin = clientAdmin();
    await admin.from("produits").insert([
      { restaurant_id: restaurant.id, nom: "Burger", prix: 3000 },
      { restaurant_id: restaurant.id, nom: "Soda", prix: 500 },
    ]);

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));

    // 1. Postes de préparation (Premium).
    await cliquerDansLeMenu(page.getByRole("navigation", { name: "Menu du restaurant" }), {
      name: "Réglages des écrans",
    });
    const nouveauPoste = page.getByRole("form", { name: "Nouveau poste" });
    await nouveauPoste.getByLabel("Nom du poste").fill("Grill");
    await nouveauPoste.getByRole("button", { name: "Ajouter le poste" }).click();
    await expect(page.getByText("Poste « Grill » ajouté.")).toBeVisible();
    await nouveauPoste.getByLabel("Nom du poste").fill("Bar");
    await nouveauPoste.getByRole("textbox", { name: "Couleur" }).fill("#2563eb");
    await nouveauPoste.getByRole("button", { name: "Ajouter le poste" }).click();
    await expect(
      page.getByRole("list", { name: "Postes de préparation" }).getByRole("listitem"),
    ).toHaveCount(2);
    const { data: poste } = await admin
      .from("postes_preparation")
      .select("couleur")
      .eq("restaurant_id", restaurant.id)
      .eq("nom", "Bar")
      .single();
    expect(poste?.couleur).toBe("#2563eb");

    // 2. Chaque produit va vers son poste.
    const { data: produits } = await admin
      .from("produits")
      .select("id, nom")
      .eq("restaurant_id", restaurant.id);
    const idProduit = (nom: string) => produits!.find((produit) => produit.nom === nom)!.id;
    for (const [nom, poste] of [
      ["Burger", "Grill"],
      ["Soda", "Bar"],
    ] as const) {
      await page.goto(`/app/${restaurant.slug}/catalogue/produits/${idProduit(nom)}`);
      const formulaire = page.getByRole("form", { name: "Postes du produit" });
      await formulaire.getByLabel(poste).check();
      await formulaire.getByRole("button", { name: "Enregistrer les postes" }).click();
      await expect(formulaire.getByText("Postes enregistrés.")).toBeVisible();
    }

    // 3. Écran « toutes commandes » et écran du bar.
    await page.goto(`/app/${restaurant.slug}/ecrans`);
    const nouvelEcran = page.getByRole("form", { name: "Nouvel écran" });
    await nouvelEcran.getByLabel("Nom de l'écran").fill("Cuisine");
    await nouvelEcran.getByRole("button", { name: "Ajouter l'écran" }).click();
    await expect(page.getByRole("heading", { name: "Cuisine", exact: true })).toBeVisible();
    const adresseCuisine = page.url();
    const idCuisine = adresseCuisine.split("/").pop()!;

    await page.goto(`/app/${restaurant.slug}/ecrans`);
    await nouvelEcran.getByLabel("Nom de l'écran").fill("Bar");
    await nouvelEcran.getByLabel("Type").selectOption("preparation");
    await nouvelEcran.getByRole("button", { name: "Ajouter l'écran" }).click();
    await expect(page.getByRole("heading", { name: "Bar", exact: true })).toBeVisible();
    const adresseBar = page.url();
    const affectations = page.getByRole("form", { name: "Affectations de l'écran" });
    await affectations.getByRole("group", { name: "Postes" }).getByLabel("Bar").check();
    await affectations.getByRole("button", { name: "Enregistrer les affectations" }).click();
    await expect(affectations.getByText("Affectations enregistrées.")).toBeVisible();

    // 4. L'écran cuisine est ouvert dans un autre onglet, vide.
    const ecran = await page.context().newPage();
    await ecran.goto(`/ecran/${idCuisine}`);
    await expect(ecran.getByRole("heading", { name: "Cuisine", exact: true })).toBeVisible();
    await expect(ecran.getByText("Aucune commande en cours.")).toBeVisible();
    await expect(ecran.getByText("En ligne")).toBeVisible();

    // 5. Une commande arrive : 2 burgers et un soda.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    const panier = page.getByRole("region", { name: "Panier" });
    await page.getByRole("button", { name: "Ajouter Burger" }).click();
    await page.getByRole("button", { name: "Ajouter Burger" }).click();
    await page.getByRole("button", { name: "Ajouter Soda" }).click();
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await expect(panier.getByText("Commande n° S1 enregistrée.")).toBeVisible();
    const lienCommande = await panier
      .getByRole("link", { name: "Voir la commande" })
      .getAttribute("href");

    // 6. Elle apparaît sur l'écran sans recharger la page ; validation par quantité.
    const carte = ecran.getByRole("listitem", { name: "Commande S1" });
    await expect(carte).toBeVisible({ timeout: 20_000 });
    await expect(carte).toContainText("2 × Burger");
    await expect(carte).toContainText("Grill");
    await carte.getByRole("button", { name: "Valider 1 Burger (commande S1)" }).click();
    const confirmation = ecran.getByRole("dialog", { name: "Confirmer que ce produit est prêt ?" });
    await expect(confirmation).toContainText("1 × Burger");
    await confirmation.getByRole("button", { name: "Confirmer" }).click();
    await expect(carte).toContainText("1 / 2 prêt(s)");
    await carte.getByRole("button", { name: "Burger prêt (commande S1)" }).click();
    await confirmation.getByRole("button", { name: "Annuler" }).click();
    await expect(carte).toContainText("1 / 2 prêt(s)");
    await carte.getByRole("button", { name: "Burger prêt (commande S1)" }).click();
    await confirmation.getByRole("button", { name: "Confirmer" }).click();
    await expect(carte).toContainText("2 / 2 prêt(s)");

    // 7. Appairage d'une tablette pour l'écran du bar.
    await page.goto(adresseBar);
    await page.getByRole("button", { name: "Créer un code d'appairage" }).click();
    const code = (await page.getByTestId("code-appairage").textContent())!.trim();
    expect(code).toMatch(/^[A-Z2-9]{8}$/);

    const tablette = await browser.newContext();
    const appareil = await tablette.newPage();
    await appareil.goto("/appareil");
    await appareil.getByLabel("Code d'appairage").fill("FAUX2345");
    await appareil.getByRole("button", { name: "Appairer cet écran" }).click();
    await expect(appareil.getByText("Code invalide ou expiré.")).toBeVisible();
    await appareil.getByLabel("Code d'appairage").fill(code.toLowerCase());
    await appareil.getByRole("button", { name: "Appairer cet écran" }).click();
    await expect(appareil).toHaveURL(/\/ecran$/);
    await expect(appareil.getByRole("heading", { name: "Bar", exact: true })).toBeVisible();
    // La tablette appairée n'a accès qu'à son écran : aucun bouton pour en sortir.
    await expect(appareil.getByRole("button", { name: "Retour" })).toHaveCount(0);
    await expect(appareil.getByRole("link", { name: "Tableau de bord" })).toHaveCount(0);
    const carteBar = appareil.getByRole("listitem", { name: "Commande S1" });
    await expect(carteBar).toContainText("1 × Soda");
    await expect(carteBar).not.toContainText("Burger");

    // 8. Le bar termine : la commande est prête et quitte les écrans.
    await carteBar.getByRole("button", { name: "Soda prêt (commande S1)" }).click();
    await appareil
      .getByRole("dialog", { name: "Confirmer que ce produit est prêt ?" })
      .getByRole("button", { name: "Confirmer" })
      .click();
    await expect(appareil.getByText("Aucune commande en cours.")).toBeVisible();
    await expect(ecran.getByText("Aucune commande en cours.")).toBeVisible({ timeout: 20_000 });

    // 9. Correction par le responsable : la commande revient en préparation.
    await page.goto(lienCommande!);
    const preparation = page.getByRole("list", { name: "Préparation" });
    await expect(preparation).toContainText("Grill");
    await expect(preparation).toContainText("Bar");
    await preparation.getByText("Corriger ou réaffecter").first().click();
    const correction = page.getByRole("form", { name: "Corriger Burger" });
    await correction.getByLabel("Quantité prête").fill("1");
    await correction.getByLabel("Raison").fill("Un burger est tombé");
    await correction.getByRole("button", { name: "Corriger" }).click();
    await expect(page.getByText("Validation corrigée.")).toBeVisible();
    await expect(page.getByRole("list", { name: "Historique de la commande" })).toContainText(
      "Prête → En préparation",
    );
    await expect(ecran.getByRole("listitem", { name: "Commande S1" })).toBeVisible({
      timeout: 20_000,
    });

    // 10. Révocation : la tablette perd l'accès immédiatement.
    await page.goto(adresseBar);
    await expect(page.getByText(/Un appareil est appairé/)).toBeVisible();
    await page.getByRole("button", { name: "Révoquer l'appareil" }).click();
    await expect(page.getByText("Aucun appareil appairé.", { exact: false })).toBeVisible();
    await appareil.reload();
    await expect(appareil).toHaveURL(/\/appareil/);
    await tablette.close();
  });
});
