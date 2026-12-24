import { expect, test } from "@playwright/test";
import {
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
  cliquerDansLeMenu,
} from "./outils";

// Image PNG de 1 × 1 pixel.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("catalogue", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("catégories, produit avec photo, duplication, ordre et archivage", async ({
    page,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(90_000);

    const proprietaire = await creerCompteConfirme("carte", "Mariam");
    const { slug } = await creerRestaurantPour(proprietaire, `Maquis Carte ${Date.now()}`);
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${slug}`));

    // 1. Les catégories proposées sont là ; on en ajoute une.
    await cliquerDansLeMenu(page.getByRole("navigation", { name: "Menu du restaurant" }), {
      name: "Catalogue",
    });
    await expect(page.getByRole("heading", { name: "Catalogue", level: 1 })).toBeVisible();
    await expect(page.getByLabel("Nom de la catégorie Boissons")).toBeVisible();
    const nouvelleCategorie = page.getByRole("form", { name: "Nouvelle catégorie" });
    await nouvelleCategorie.getByLabel("Nom de la catégorie").fill("Grillades");
    await nouvelleCategorie.getByRole("button", { name: "Ajouter" }).click();
    await expect(page.getByText("Catégorie « Grillades » ajoutée.")).toBeVisible();

    // 2. Nouveau produit : prix invalide refusé, puis création avec photo.
    await page.getByRole("link", { name: "Nouveau produit" }).click();
    const formulaire = page.getByRole("form", { name: "Produit" });
    await expect(formulaire.getByLabel("TVA sur place (%)")).toHaveValue("18");
    await formulaire.getByLabel("Nom du produit").fill("Poulet braisé");
    await formulaire.getByLabel("Catégorie").selectOption({ label: "Grillades" });
    await formulaire.getByLabel("Prix TTC (FCFA)").fill("abc");
    await formulaire.getByRole("button", { name: "Créer le produit" }).click();
    await expect(page.getByText("Prix invalide.")).toBeVisible();
    await formulaire.getByLabel("Prix TTC (FCFA)").fill("4 500");
    await formulaire
      .getByLabel("Photo")
      .setInputFiles({ name: "poulet.png", mimeType: "image/png", buffer: PNG });
    await formulaire.getByRole("button", { name: "Créer le produit" }).click();
    await expect(page).toHaveURL(new RegExp(`/app/${slug}/catalogue\\?ajoute=1$`));
    const grillades = page.getByRole("region", { name: "Grillades" });
    await expect(grillades.getByRole("link", { name: "Poulet braisé" })).toBeVisible();
    await expect(grillades.getByText(/4\s500\sFCFA/)).toBeVisible();
    await expect(grillades.locator("img")).toHaveAttribute(
      "src",
      /\/storage\/v1\/object\/public\/images\//,
    );

    // 3. Duplication : la copie est désactivée et indépendante.
    await grillades.getByRole("button", { name: "Dupliquer Poulet braisé" }).click();
    await expect(page.getByText("Copie créée et désactivée.")).toBeVisible();
    await page.getByLabel("Nom du produit").fill("Poisson braisé");
    await page.getByLabel("Prix TTC (FCFA)").fill("5 000");
    await page.getByRole("button", { name: "Enregistrer le produit" }).click();
    await expect(page.getByText("Il n'est pas en vente pour le moment.")).toBeVisible();
    await page.getByRole("link", { name: "← Catalogue" }).click();
    await expect(grillades.getByText(/4\s500\sFCFA/)).toBeVisible();
    await expect(grillades.getByText("Indisponible")).toBeVisible();

    // 4. Ordre : le poisson passe avant le poulet.
    await grillades.getByRole("button", { name: "Monter Poisson braisé" }).click();
    await expect(grillades.getByRole("link").first()).toHaveText("Poisson braisé");

    // 5. Une catégorie non vide ne se supprime pas ; un produit archivé disparaît.
    await page.getByRole("button", { name: "Supprimer Grillades" }).click();
    await expect(page.getByText("Cette catégorie contient encore des produits")).toBeVisible();
    await grillades.getByRole("link", { name: "Poisson braisé" }).click();
    await page.getByRole("button", { name: "Archiver" }).click();
    await expect(page.getByText("Produit archivé")).toBeVisible();
    await expect(page.getByRole("link", { name: "Poisson braisé" })).toHaveCount(0);
  });
});
