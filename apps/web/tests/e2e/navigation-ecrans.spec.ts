import { expect, test, type Page } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

const retour = (page: Page) => page.getByRole("button", { name: "Retour", exact: true });
/** Le bouton de la page, pas l'entrée du menu latéral. */
const tableauDeBord = (page: Page) =>
  page.locator("main, header").getByRole("link", { name: "Tableau de bord" });

test.describe("boutons Retour et Tableau de bord", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("chaque écran permet de revenir en arrière et au tableau de bord", async ({ page }) => {
    const proprietaire = await creerCompteConfirme("navigation", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Retour ${Date.now()}`);
    const { data: ecrans, error } = await clientAdmin()
      .from("ecrans")
      .insert([
        { restaurant_id: restaurant.id, nom: "Écran cuisine", type: "toutes_commandes" },
        { restaurant_id: restaurant.id, nom: "Écran comptoir", type: "comptoir" },
        { restaurant_id: restaurant.id, nom: "Écran salle", type: "statut_client" },
      ])
      .select("id, nom");
    expect(error).toBeNull();
    const espace = `/app/${restaurant.slug}`;

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`${espace}/tableau-de-bord$`));
    // Sur le tableau de bord lui-même, les boutons ne servent à rien.
    await expect(retour(page)).toHaveCount(0);

    // Écran ouvert depuis « Écrans » : « Retour » y ramène.
    await page.goto(`${espace}/ecrans`);
    await page.getByRole("link", { name: "Ouvrir" }).first().click();
    await expect(page).toHaveURL(/\/ecran\/[0-9a-f-]{36}$/);
    await retour(page).click();
    await expect(page).toHaveURL(new RegExp(`${espace}/ecrans$`));

    // Les trois types d'écran mènent au tableau de bord.
    for (const ecran of ecrans!) {
      await page.goto(`/ecran/${ecran.id}`);
      await expect(retour(page)).toBeVisible();
      await tableauDeBord(page).click();
      await expect(page).toHaveURL(new RegExp(`${espace}/tableau-de-bord$`));
    }

    // Pages de l'espace restaurant.
    await page.goto(`${espace}/caisse`);
    await page.goto(`${espace}/caisse/ventes`);
    await retour(page).click();
    await expect(page).toHaveURL(new RegExp(`${espace}/caisse$`));
    await tableauDeBord(page).click();
    await expect(page).toHaveURL(new RegExp(`${espace}/tableau-de-bord$`));

    // Page ouverte directement dans un nouvel onglet : retour à la rubrique, puis à l'accueil.
    const onglet = await page.context().newPage();
    await onglet.goto(`${espace}/caisse/ventes`);
    await retour(onglet).click();
    await expect(onglet).toHaveURL(new RegExp(`${espace}/caisse$`));

    const direct = await page.context().newPage();
    await direct.goto(`/ecran/${ecrans![0]!.id}`);
    await retour(direct).click();
    await expect(direct).toHaveURL(new RegExp(`${espace}/cuisine$`));
  });
});
