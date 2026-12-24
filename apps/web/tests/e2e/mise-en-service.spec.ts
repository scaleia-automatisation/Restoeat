import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("mise en service guidée", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("étapes, étape passée, commande de test et mise en service", async ({ page }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(120_000);

    const proprietaire = await creerCompteConfirme("service", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Nouveau ${Date.now()}`);

    // 1. Le tableau de bord invite à suivre le guide.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/tableau-de-bord`);
    await page.getByRole("link", { name: "Continuer la mise en service →" }).click();
    const etapes = page.getByRole("list", { name: "Étapes de la mise en service" });
    await expect(etapes.getByRole("listitem")).toHaveCount(10);

    // 2. Commande de test impossible sans produit ; une étape se passe puis se reprend.
    await page.getByRole("button", { name: "Lancer une commande de test" }).click();
    await expect(page.getByText("Ajoutez d'abord un produit à votre carte.")).toBeVisible();
    await page.getByRole("button", { name: "Passer : Brancher les imprimantes" }).click();
    await expect(
      page.getByRole("button", { name: "Reprendre : Brancher les imprimantes" }),
    ).toBeVisible();

    // 3. Avec un produit, la commande de test part en cuisine, hors chiffres.
    await clientAdmin()
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Thiéboudienne", prix: 3500 });
    await page.reload();
    await page.getByRole("button", { name: "Lancer une commande de test" }).click();
    await expect(page.getByText(/Commande de test n° [ES]\d+ envoyée/)).toBeVisible();
    await page.reload();
    await expect(
      etapes.getByRole("listitem").filter({ hasText: "Passer une commande de test" }),
    ).toContainText("Fait");

    // 4. Mise en service.
    await page.getByRole("button", { name: "Mettre en service" }).click();
    await expect(page.getByText("Votre restaurant est en service.").first()).toBeVisible();
    await page.goto(`/app/${restaurant.slug}/tableau-de-bord`);
    await expect(page.getByRole("link", { name: "Continuer la mise en service →" })).toHaveCount(0);
  });
});
