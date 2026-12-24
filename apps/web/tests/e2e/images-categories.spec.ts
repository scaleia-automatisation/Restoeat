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

  test("défilement quand il y a plus de catégories que de place", async ({ page }) => {
    test.setTimeout(60_000);
    const proprietaire = await creerCompteConfirme("defilement", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Maquis Large ${Date.now()}`);
    const admin = clientAdmin();
    const { data: categories } = await admin
      .from("categories")
      .select("id, nom")
      .eq("restaurant_id", restaurant.id)
      .order("position");
    const ajouterProduits = (liste: { id: string; nom: string }[]) =>
      admin.from("produits").insert(
        liste.map(({ id, nom }) => ({
          restaurant_id: restaurant.id,
          categorie_id: id,
          nom: `Produit ${nom}`,
          prix: 1000,
        })),
      );
    await ajouterProduits(categories!.slice(0, 2));
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));

    // 1. Deux catégories : tout tient, ni barre ni flèches.
    const commande = `/app/${restaurant.slug}/nouvelle-commande`;
    const onglets = page.getByRole("navigation", { name: "Catégories" });
    const gauche = page.getByRole("button", { name: "Catégories : vers la gauche" });
    const droite = page.getByRole("button", { name: "Catégories : vers la droite" });
    const barre = page.getByTestId("barre-defilement");
    await page.goto(commande);
    await expect(onglets.getByRole("button")).toHaveCount(2);
    await expect(barre).toHaveCount(0);
    await expect(droite).toHaveCount(0);

    // 2. Les flèches vont jusqu'à la dernière catégorie et reviennent.
    await ajouterProduits(categories!.slice(2));
    await page.goto(commande);
    const premiere = onglets.getByRole("button").first();
    const derniere = onglets.getByRole("button").last();
    await expect(gauche).toBeDisabled();
    await expect(derniere).not.toBeInViewport();
    await expect(async () => {
      if (await droite.isEnabled()) await droite.click();
      await expect(droite).toBeDisabled({ timeout: 700 });
    }).toPass();
    await expect(derniere).toBeInViewport({ ratio: 0.9 });
    await expect(premiere).not.toBeInViewport();
    await expect(async () => {
      if (await gauche.isEnabled()) await gauche.click();
      await expect(gauche).toBeDisabled({ timeout: 700 });
    }).toPass();

    // 3. La barre se fait glisser jusqu'au bout, et la catégorie atteinte se choisit.
    const zone = (await barre.boundingBox())!;
    await page.mouse.move(zone.x + 5, zone.y + zone.height / 2);
    await page.mouse.down();
    await page.mouse.move(zone.x + zone.width, zone.y + zone.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(droite).toBeDisabled();
    await derniere.click();
    await expect(derniere).toHaveAttribute("aria-pressed", "true");

    // La page elle-même ne déborde pas en largeur.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
});
