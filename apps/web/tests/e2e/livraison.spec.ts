import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("marketplace : livraison", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("réglages de livraison, minimum, frais, adresse et suivi", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(180_000);

    const proprietaire = await creerCompteConfirme("livraison", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Livraison ${Date.now()}`);
    const admin = clientAdmin();
    await admin
      .from("restaurants")
      .update({ presence_marketplace: "commande" })
      .eq("id", restaurant.id);
    await admin.from("horaires_restaurants").insert(
      [1, 2, 3, 4, 5, 6, 7].map((jour) => ({
        restaurant_id: restaurant.id,
        mode: "livraison",
        jour_semaine: jour,
        heure_ouverture: "00:00",
        heure_fermeture: "23:59",
      })),
    );
    await admin.from("produits").insert({ restaurant_id: restaurant.id, nom: "Yassa", prix: 3000 });

    // 1. Le restaurant (essai Premium) active la livraison avec ses conditions.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/parametres`);
    const reglages = page.getByRole("form", { name: "Réglages Livraison" });
    await reglages.getByLabel("Actif").check();
    await reglages.getByLabel(/^Frais/).fill("1000");
    await reglages.getByLabel(/^Minimum/).fill("5000");
    await reglages.getByLabel("Zone de livraison").fill("Plateau et Médina");
    await reglages.getByLabel("Modalités de remise").fill("Le livreur vous appelle à l'arrivée.");
    await reglages.getByRole("button", { name: "Enregistrer" }).click();
    await expect(reglages.getByText("Mode de commande enregistré.")).toBeVisible();

    // 2. Le client choisit la livraison : frais ajoutés, minimum à atteindre.
    const client = await (await browser.newContext()).newPage();
    await client.goto(`/restaurants/${restaurant.slug}`);
    await expect(client.getByRole("list", { name: "Modes de commande" })).toContainText(
      "Plateau et Médina",
    );
    await client.getByRole("button", { name: "Ajouter Yassa" }).click();
    await client.getByRole("link", { name: /Voir le panier/ }).click();
    await expect(client.getByText("Ajoutez 2 000 FCFA", { exact: false })).toBeVisible();
    await expect(client.getByTestId("total-panier")).toHaveText(/4\s000\sFCFA/);
    await expect(client.getByText("Le livreur vous appelle à l'arrivée.")).toBeVisible();
    await client.getByRole("button", { name: "Ajouter un Yassa" }).click();
    await expect(client.getByTestId("total-panier")).toHaveText(/7\s000\sFCFA/);

    // 3. Adresse obligatoire, puis commande livrée.
    const validation = client.getByRole("form", { name: "Valider la commande" });
    await validation.getByLabel("Prénom").fill("Moussa");
    await validation.getByLabel("Téléphone").fill("77 123 45 67");
    await validation.getByRole("button", { name: /Valider la commande/ }).click();
    await expect(validation.getByText("Indiquez l'adresse de livraison.")).toBeVisible();
    await validation.getByLabel("Adresse de livraison").fill("12 rue Carnot, Plateau");
    await validation.getByLabel("Indications (facultatif)").fill("2e étage, porte bleue");
    await validation.getByRole("button", { name: /Valider la commande/ }).click();
    await expect(client).toHaveURL(/\/suivi\/[0-9a-f]{32}$/);
    await expect(client.getByText("12 rue Carnot, Plateau")).toBeVisible();
    await expect(client.getByText(/7\s000\sFCFA à régler à la livraison/)).toBeVisible();

    // 4. Le restaurant voit l'adresse sur la commande.
    await page.goto(`/app/${restaurant.slug}/caisse`);
    await page.getByRole("link", { name: "Encaisser la commande L1" }).click();
    await expect(page.getByText(/12 rue Carnot, Plateau · 2e étage, porte bleue/)).toBeVisible();
  });
});
