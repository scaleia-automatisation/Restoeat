import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("images des catégories", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("ajout, affichage dans Nouvelle commande, retrait", async ({ page }, infos) => {
    test.skip(infos.project.name === "tablette", "Vérifié sur ordinateur et sur téléphone");
    test.setTimeout(90_000);

    const proprietaire = await creerCompteConfirme("images", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Maquis Images ${Date.now()}`);
    const admin = clientAdmin();
    const { data: categories } = await admin
      .from("categories")
      .select("id, nom")
      .eq("restaurant_id", restaurant.id)
      .in("nom", ["Entrées", "Plats"]);
    const idDe = (nom: string) => categories!.find((categorie) => categorie.nom === nom)!.id;
    await admin.from("produits").insert([
      { restaurant_id: restaurant.id, categorie_id: idDe("Entrées"), nom: "Salade", prix: 1000 },
      { restaurant_id: restaurant.id, categorie_id: idDe("Plats"), nom: "Yassa", prix: 3000 },
    ]);

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));

    // 1. Sans image, les catégories restent de simples boutons.
    const commande = `/app/${restaurant.slug}/nouvelle-commande`;
    const catalogue = `/app/${restaurant.slug}/catalogue`;
    const onglets = page.getByRole("navigation", { name: "Catégories" });
    await page.goto(commande);
    await expect(onglets.getByRole("button")).toHaveCount(2);
    await expect(onglets.locator("img, svg")).toHaveCount(0);

    // 2. Un fichier qui n'est pas une image est refusé ; une photo trop grande est allégée.
    await page.goto(catalogue);
    const fichier = page.getByLabel("Fichier image de Plats");
    await fichier.setInputFiles({
      name: "carte.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    });
    await expect(page.getByText("Image refusée")).toBeVisible();
    // Bruit aléatoire : l'image PNG dépasse largement la limite de 2 Mo.
    const photo = await page.evaluate(() => {
      const toile = document.createElement("canvas");
      toile.width = 1400;
      toile.height = 1000;
      const contexte = toile.getContext("2d")!;
      const pixels = contexte.createImageData(toile.width, toile.height);
      for (let i = 0; i < pixels.data.length; i++) {
        pixels.data[i] = i % 4 === 3 ? 255 : Math.random() * 256;
      }
      contexte.putImageData(pixels, 0, 0);
      return toile.toDataURL("image/png").split(",")[1]!;
    });
    const contenu = Buffer.from(photo, "base64");
    expect(contenu.length).toBeGreaterThan(2 * 1024 * 1024);
    await fichier.setInputFiles({ name: "plats.png", mimeType: "image/png", buffer: contenu });
    await expect(page.getByRole("button", { name: "Retirer l'image de Plats" })).toBeVisible();
    await expect(page.getByText("Image refusée")).toHaveCount(0);

    // Enregistrer le nom de la catégorie ne touche pas à son image.
    const ligne = page
      .getByRole("listitem")
      .filter({ has: page.getByLabel("Nom de la catégorie Plats") });
    await ligne.getByRole("button", { name: "Enregistrer" }).click();
    await expect(ligne.getByRole("button", { name: "Enregistré" })).toBeVisible();

    // 3. Dans Nouvelle commande : la photo pour Plats, une icône pour Entrées.
    await page.goto(commande);
    const plats = onglets.getByRole("button", { name: "Plats" });
    await expect(plats.locator("img")).toHaveAttribute(
      "src",
      new RegExp(`/images/${restaurant.id}/categories/`),
    );
    await expect
      .poll(() => plats.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBe(800);
    await expect(onglets.getByRole("button", { name: "Entrées" }).locator("svg")).toBeVisible();
    await plats.click();
    await expect(plats).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Ajouter Yassa" })).toBeVisible();

    // 4. Image retirée : retour aux boutons simples.
    await page.goto(catalogue);
    await page.getByRole("button", { name: "Retirer l'image de Plats" }).click();
    await expect(page.getByRole("button", { name: "Ajouter une image à Plats" })).toBeVisible();
    await page.goto(commande);
    await expect(onglets.getByRole("button")).toHaveCount(2);
    await expect(onglets.locator("img, svg")).toHaveCount(0);
  });
});
