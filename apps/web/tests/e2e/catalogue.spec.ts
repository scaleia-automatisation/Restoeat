import { expect, test, type Locator } from "@playwright/test";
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

    await expect(page).toHaveURL(new RegExp(`/app/${slug}/catalogue(\\?.*)?$`));

    // 5. Tout le bloc ouvre la fiche : la photo, le prix, et le lien au clavier.
    const bloc = grillades.getByRole("listitem").filter({ hasText: "Poulet braisé" });
    const ficheProduit = new RegExp(`/app/${slug}/catalogue/produits/[0-9a-f-]{36}$`);
    const cliquerAuCentre = async (cible: Locator) => {
      await cible.scrollIntoViewIfNeeded();
      const zone = (await cible.boundingBox())!;
      await page.mouse.click(zone.x + zone.width / 2, zone.y + zone.height / 2);
    };
    const ouvertures = [
      () => cliquerAuCentre(bloc.locator("img")),
      () => cliquerAuCentre(bloc.getByText(/4\s500\sFCFA/)),
      () => bloc.getByRole("link", { name: "Poulet braisé" }).press("Enter"),
    ];
    for (const ouvrir of ouvertures) {
      await ouvrir();
      await expect(page).toHaveURL(ficheProduit);
      await expect(page.getByLabel("Nom du produit")).toHaveValue("Poulet braisé");
      await page.getByRole("link", { name: "← Catalogue" }).click();
      await expect(page.getByRole("heading", { name: "Catalogue", level: 1 })).toBeVisible();
    }

    // 6. Une catégorie non vide ne se supprime pas ; un produit archivé disparaît.
    await page.getByRole("button", { name: "Supprimer Grillades" }).click();
    await expect(page.getByText("Cette catégorie contient encore des produits")).toBeVisible();
    await grillades.getByRole("link", { name: "Poisson braisé" }).click();
    await page.getByRole("button", { name: "Archiver", exact: true }).click();
    await expect(page.getByText("Produit archivé")).toBeVisible();
    await expect(page.getByRole("link", { name: "Poisson braisé" })).toHaveCount(0);

    // 7. L'icône « Archiver » demande confirmation, sans ouvrir la fiche.
    const confirmation = page.getByRole("dialog", { name: "Archiver ce produit ?" });
    await bloc.getByRole("button", { name: "Archiver Poulet braisé" }).click();
    await expect(confirmation).toContainText("Poulet braisé");
    await confirmation.getByRole("button", { name: "Annuler" }).click();
    await expect(confirmation).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/app/${slug}/catalogue(\\?.*)?$`));
    await expect(bloc).toBeVisible();
    await bloc.getByRole("button", { name: "Archiver Poulet braisé" }).click();
    await confirmation.getByRole("button", { name: "Archiver" }).click();
    await expect(page.getByRole("link", { name: "Poulet braisé" })).toHaveCount(0);
    await expect(confirmation).toHaveCount(0);

    // 8. L'onglet « Archivés » liste les deux produits, le dernier archivé en premier.
    await page.getByRole("link", { name: "Archivés", exact: true }).click();
    const archives = page.getByRole("list", { name: "Produits archivés" });
    await expect(archives.getByRole("link")).toHaveText(["Poulet braisé", "Poisson braisé"]);
    await archives.getByRole("button", { name: "Restaurer Poulet braisé" }).click();
    await expect(page.getByText("Produit restauré")).toBeVisible();
    await expect(archives.getByRole("link")).toHaveText(["Poisson braisé"]);

    // 9. La fiche d'un produit archivé propose aussi de le restaurer.
    await archives.getByRole("link", { name: "Poisson braisé" }).click();
    await expect(page.getByRole("link", { name: "← Produits archivés" })).toBeVisible();
    await page.getByRole("button", { name: "Restaurer Poisson braisé" }).click();
    await expect(page.getByText("Aucun produit archivé.")).toBeVisible();
    await page.getByRole("link", { name: "Produits", exact: true }).click();
    await expect(grillades.getByRole("link", { name: "Poulet braisé" })).toBeVisible();
    await expect(grillades.getByRole("link", { name: "Poisson braisé" })).toBeVisible();
    await expect(grillades.getByText("Indisponible")).toHaveCount(0);
  });
});
