import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  supabaseDisponible,
} from "./outils";

test.describe("marketplace : pays, villes et proximité", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("filtre par pays et ville, tri par ville et par position exacte", async ({
    page,
    context,
  }) => {
    const suffixe = `Lieu${Date.now()}${test.info().parallelIndex}`;
    const proprietaire = await creerCompteConfirme("lieux");
    const lieux = [
      {
        nom: `${suffixe} Dakar`,
        pays: "SN",
        ville: "Dakar",
        latitude: 14.6712,
        longitude: -17.4329,
      },
      { nom: `${suffixe} Thiès`, pays: "SN", ville: "Thiès" },
      { nom: `${suffixe} Bouaké`, pays: "CI", ville: "Bouaké" },
    ];
    for (const { nom, ...lieu } of lieux) {
      const restaurant = await creerRestaurantPour(proprietaire, nom);
      const { error } = await clientAdmin()
        .from("restaurants")
        .update({ ...lieu, presence_marketplace: "vitrine" })
        .eq("id", restaurant.id);
      expect(error).toBeNull();
    }
    const noms = page.getByRole("list", { name: "Résultats" }).getByRole("link");

    // 1. Pays puis ville, depuis l'accueil.
    await page.goto("/");
    const recherche = page.getByRole("search", { name: "Rechercher un restaurant" });
    await recherche.getByLabel("Restaurant ou cuisine").fill(suffixe);
    await expect(recherche.getByLabel("Ville")).toBeDisabled();
    await recherche.getByLabel("Pays").selectOption("SN");
    await recherche.getByRole("button", { name: "Rechercher" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Restaurants : Sénégal");
    await expect(noms).toHaveCount(2);
    await recherche.getByLabel("Ville").selectOption("Thiès");
    await recherche.getByRole("button", { name: "Rechercher" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Restaurants : Thiès, Sénégal",
    );
    await expect(noms).toHaveText([`${suffixe} Thiès`]);

    // 2. Les plus proches d'une ville, même sans restaurant dans cette ville.
    await page.goto(`/restaurants?q=${suffixe}`);
    const proches = page.getByRole("group", { name: "Restaurants les plus proches" });
    await proches.getByLabel("Ville de départ").selectOption("ci-yamoussoukro");
    await expect(page.getByText("du plus proche au plus loin de Yamoussoukro")).toBeVisible();
    await expect(noms).toHaveText([`${suffixe} Bouaké`, `${suffixe} Thiès`, `${suffixe} Dakar`]);

    // 3. Les plus proches de la position exacte : elle remplace la ville, les filtres restent.
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 14.68, longitude: -17.44 });
    await proches.getByRole("button", { name: "Ma position" }).click();
    await expect(page.getByText("du plus proche au plus loin de votre position")).toBeVisible();
    await expect(noms).toHaveText([`${suffixe} Dakar`, `${suffixe} Thiès`, `${suffixe} Bouaké`]);
    await expect(page).toHaveURL(new RegExp(`q=${suffixe}&lat=14.68&lng=-17.44`));
    await expect(proches.getByRole("button", { name: "Ma position" })).toBeEnabled();

    await proches.getByRole("link", { name: "Ne plus trier par distance" }).click();
    await expect(page).toHaveURL(new RegExp(`/restaurants\\?q=${suffixe}$`));
  });

  test("position refusée : message clair et choix de la ville", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Ma position" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Vous pouvez aussi choisir votre ville." }),
    ).toBeVisible();
  });
});
