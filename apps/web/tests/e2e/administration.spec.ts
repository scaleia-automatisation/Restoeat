import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  connecterSuperAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("administration", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("restaurants, accès support tracé, journal et paramètres de la plateforme", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours testé sur ordinateur");
    test.setTimeout(120_000);

    const proprietaire = await creerCompteConfirme("maquis");
    const nom = `Maquis ${Date.now()}`;
    const restaurant = await creerRestaurantPour(proprietaire, nom);
    const administrateur = await connecterSuperAdmin(page);

    // 1. Tableau de bord et liste des restaurants.
    await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
    const menu = page.getByRole("navigation", { name: "Menu d'administration" });
    await menu.getByRole("link", { name: "Restaurants" }).click();
    await page.getByLabel("Nom, adresse ou ville").fill(nom);
    await page.getByRole("button", { name: "Rechercher" }).click();
    await page.getByRole("link", { name: nom }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/restaurants/${restaurant.id}$`));

    // 2. Accès support : motif obligatoire, puis entrée dans l'espace du restaurant.
    await page.getByLabel("Motif de l'accès").fill("ok");
    await page.getByRole("button", { name: "Ouvrir l'espace du restaurant" }).click();
    await expect(page.getByText("Indiquez le motif de l'accès")).toBeVisible();
    await page.getByLabel("Motif de l'accès").fill("Correction des informations légales");
    await page.getByLabel("Mode", { exact: true }).selectOption("intervention");
    await page.getByRole("button", { name: "Ouvrir l'espace du restaurant" }).click();
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}/tableau-de-bord$`));
    await expect(page.getByText("Accès support", { exact: true })).toBeVisible();

    await page
      .getByRole("navigation", { name: "Menu du restaurant" })
      .getByRole("link", { name: "Paramètres" })
      .click();
    await page.getByLabel("Raison sociale").fill("Maquis SARL");
    await page
      .getByRole("form", { name: "Informations du restaurant" })
      .getByRole("button", { name: "Enregistrer" })
      .click();
    await expect(page.getByText("Informations enregistrées.")).toBeVisible();

    await page.getByRole("button", { name: "Mettre fin à l'accès" }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/restaurants/${restaurant.id}$`));
    await page.goto(`/app/${restaurant.slug}`);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();

    // 3. Le journal garde la trace de l'accès et de la modification faite pendant l'accès.
    const { data: journal } = await clientAdmin()
      .from("journaux_activite")
      .select("action, acteur_type, acces_support_id")
      .eq("restaurant_id", restaurant.id);
    expect(journal).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: "support.acces_ouvert" }),
        expect.objectContaining({ action: "support.acces_ferme" }),
        expect.objectContaining({
          action: "restaurant.informations_modifiees",
          acteur_type: "support",
          acces_support_id: expect.any(String),
        }),
      ]),
    );
    await page.goto("/admin/journal?q=support");
    await expect(page.getByText("support.acces_ouvert").first()).toBeVisible();

    // 4. Les coordonnées du support s'affichent aux restaurants suspendus.
    await page.goto("/admin/parametres");
    const emailSupport = `support-${administrateur.id.slice(0, 8)}@restoeat.test`;
    await page.getByLabel("E-mail du support").fill(emailSupport);
    await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect(page.getByText("Paramètres enregistrés.")).toBeVisible();

    const { error } = await clientAdmin()
      .from("restaurants")
      .update({ statut: "suspendu", motif_suspension: "Abonnement impayé" })
      .eq("id", restaurant.id);
    expect(error).toBeNull();
    const contexte = await browser.newContext();
    const pageProprietaire = await contexte.newPage();
    await seConnecter(pageProprietaire, proprietaire);
    await expect(pageProprietaire).toHaveURL(new RegExp(`/app/${restaurant.slug}$`));
    await pageProprietaire.goto(`/app/${restaurant.slug}`);
    await expect(pageProprietaire.getByText(emailSupport)).toBeVisible();
    await contexte.close();
  });

  test("un restaurateur n'entre pas dans l'administration", async ({ page }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours testé sur ordinateur");
    await seConnecter(page, await creerCompteConfirme("curieux"));
    await expect(page).toHaveURL(/\/app$/);
    await page.goto("/admin/restaurants");
    await expect(page).toHaveURL(/\/compte$/);
  });
});
