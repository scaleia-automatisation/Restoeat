import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("marketplace : panier et commande à emporter", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("panier, composition, validation, arrivée en caisse et suivi", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(180_000);

    const proprietaire = await creerCompteConfirme("enligne", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `En ligne ${Date.now()}`);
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
    await admin.from("horaires_restaurants").insert(
      [1, 2, 3, 4, 5, 6, 7].map((jour) => ({
        restaurant_id: restaurant.id,
        mode: "click_collect",
        jour_semaine: jour,
        heure_ouverture: "00:00",
        heure_fermeture: "23:59",
      })),
    );
    const { data: produits } = await admin
      .from("produits")
      .insert([
        { restaurant_id: restaurant.id, nom: "Bissap", prix: 1000 },
        { restaurant_id: restaurant.id, nom: "Thiéboudienne", prix: 3500 },
      ])
      .select("id, nom");
    const thieb = produits!.find((p) => p.nom === "Thiéboudienne")!;
    const { data: etape } = await admin
      .from("etapes_composition")
      .insert({
        restaurant_id: restaurant.id,
        produit_id: thieb.id,
        titre: "Riz",
        obligatoire: true,
        choix_min: 1,
        choix_max: 1,
        position: 1,
      })
      .select("id")
      .single();
    await admin.from("choix_composition").insert([
      { restaurant_id: restaurant.id, etape_id: etape!.id, nom: "Riz rouge", position: 1 },
      { restaurant_id: restaurant.id, etape_id: etape!.id, nom: "Riz blanc", position: 2 },
    ]);

    // 1. Le client remplit son panier depuis la carte et la fiche produit.
    const client = await (await browser.newContext()).newPage();
    await client.goto(`/restaurants/${restaurant.slug}`);
    await client.getByRole("button", { name: "Ajouter Bissap" }).click();
    await client.getByRole("button", { name: "Ajouter Bissap" }).click();
    await expect(client.getByRole("link", { name: /Voir le panier \(2 articles\)/ })).toBeVisible();
    // Le récapitulatif de la commande ouvre la colonne latérale, avant les infos pratiques.
    const recap = client.getByRole("region", { name: "Votre commande" });
    await expect(recap).toContainText("2 × Bissap");
    const titres = await client.locator("aside h2").allTextContents();
    expect(titres.indexOf("Votre commande")).toBeLessThan(titres.indexOf("Infos pratiques"));

    await client.getByRole("link", { name: /Thiéboudienne/ }).click();
    await client.getByRole("button", { name: "Choisir et ajouter au panier" }).click();
    const fenetre = client.getByRole("dialog", { name: "Thiéboudienne" });
    // Une seule étape tient sur un seul écran, avec « Retour ».
    await expect(fenetre.getByRole("button", { name: "Retour" })).toBeVisible();
    await fenetre.getByRole("button", { name: /^Ajouter au panier/ }).click();
    const alerte = client.getByRole("dialog", { name: "Faites un choix" });
    await expect(alerte).toContainText("Choisissez au moins 1 article dans « Riz »");
    await alerte.getByRole("button", { name: "J'ai compris" }).click();
    await expect(fenetre.getByText("« Riz » : faites un choix.")).toBeVisible();
    await fenetre.getByLabel("Riz blanc").check();
    await fenetre.getByRole("button", { name: /^Ajouter au panier/ }).click();
    await expect(client.getByText("Ajouté au panier.")).toBeVisible();

    // 2. Panier : quantités et total.
    await client.getByRole("link", { name: /Voir le panier \(3 articles\)/ }).click();
    await expect(client).toHaveURL(new RegExp(`/restaurants/${restaurant.slug}/panier`));
    const panier = client.getByRole("list", { name: "Panier" });
    await expect(panier).toContainText("Bissap");
    await expect(panier).toContainText("Riz blanc");
    await expect(client.getByTestId("total-panier")).toHaveText(/5\s500\sFCFA/);
    await client.getByRole("button", { name: "Retirer un Bissap" }).click();
    await expect(client.getByTestId("total-panier")).toHaveText(/4\s500\sFCFA/);

    // 3. Validation : coordonnées obligatoires, puis commande envoyée.
    const validation = client.getByRole("form", { name: "Valider la commande" });
    await validation.getByRole("button", { name: /Valider la commande/ }).click();
    await expect(validation.getByText("Indiquez votre prénom.")).toBeVisible();
    await validation.getByLabel("Prénom").fill("Moussa");
    await validation.getByLabel("Téléphone").fill("77 123 45 67");
    await validation.getByRole("button", { name: /Valider la commande/ }).click();
    await expect(client).toHaveURL(/\/suivi\/[0-9a-f]{32}$/);
    await expect(client.getByRole("heading", { level: 1, name: "Commande n° E1" })).toBeVisible();
    await expect(client.getByText("En attente", { exact: true })).toBeVisible();
    await expect(client.getByText("le restaurant doit l'accepter")).toBeVisible();
    await expect(client.getByRole("list", { name: "Produits commandés" })).toContainText(
      "Riz blanc",
    );
    const lienSuivi = client.url();

    // 4. La commande arrive en caisse ; le restaurant l'accepte (R17.8), puis la passe en préparation.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/caisse`);
    await page.getByRole("link", { name: "Encaisser la commande E1" }).click();
    await expect(page.getByText("Moussa").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "En préparation" })).toHaveCount(0);
    await page.getByRole("button", { name: "Accepter la commande" }).click();
    await page.getByRole("button", { name: "En préparation" }).click();
    await expect(page.getByText("En préparation").first()).toBeVisible();

    // 5. Le client voit l'avancement sur son lien de suivi, panier vidé.
    await client.goto(lienSuivi);
    await expect(client.getByText("En préparation", { exact: true }).first()).toBeVisible();
    await client.goto(`/restaurants/${restaurant.slug}/panier`);
    await expect(client.getByText("Votre panier est vide.")).toBeVisible();
  });
});
