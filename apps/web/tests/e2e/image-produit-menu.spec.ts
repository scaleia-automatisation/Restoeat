import sharp from "sharp";
import { expect, test, type Locator } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("photo d'un produit du menu proposé dans une étape", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("visible dans la configuration, à la caisse, au menu en ligne et sur la borne", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name === "tablette", "Vérifié sur ordinateur et sur téléphone");
    test.setTimeout(90_000);
    page.setDefaultTimeout(15_000);

    const proprietaire = await creerCompteConfirme("photo-menu", "Awa");
    const restaurant = await creerRestaurantPour(
      proprietaire,
      `Photo Menu ${infos.project.name} ${Date.now()}`,
    );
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

    const deposer = async (nom: string, couleur: string) => {
      const chemin = `${restaurant.id}/produits/${nom}.webp`;
      const contenu = await sharp({
        create: { width: 320, height: 240, channels: 3, background: couleur },
      })
        .webp()
        .toBuffer();
      const { error } = await admin.storage
        .from("images")
        .upload(chemin, contenu, { contentType: "image/webp" });
      expect(error).toBeNull();
      return chemin;
    };
    const { data: categories } = await admin
      .from("categories")
      .select("id, nom")
      .eq("restaurant_id", restaurant.id);
    const { data: produits, error } = await admin
      .from("produits")
      .insert(
        [
          { nom: "Menu burger", prix: 4000, categorie: "Burgers", image_chemin: null },
          {
            nom: "Jus de mangue",
            prix: 700,
            categorie: "Boissons",
            image_chemin: await deposer("mangue", "#f5a623"),
          },
        ].map(({ categorie, ...produit }) => ({
          ...produit,
          visible_marketplace: true,
          restaurant_id: restaurant.id,
          categorie_id: categories!.find(({ nom }) => nom === categorie)!.id,
        })),
      )
      .select("id, nom");
    expect(error).toBeNull();
    const idDe = (nom: string) => produits!.find((produit) => produit.nom === nom)!.id;

    /** La photo attendue est bien chargée, pas seulement son adresse. */
    const verifierPhoto = async (zone: Locator, fichier: string) => {
      const image = zone.locator("img");
      await expect(image).toHaveAttribute("src", new RegExp(`/${fichier}\\.webp$`));
      await image.scrollIntoViewIfNeeded();
      await expect(image).toHaveJSProperty("naturalWidth", 320);
    };

    // 1. Configuration : le produit ajouté à l'étape montre sa photo.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    const configuration = `/app/${restaurant.slug}/catalogue/produits/${idDe("Menu burger")}`;
    await page.goto(configuration);
    const nouvelleEtape = page.getByRole("form", { name: "Nouvelle étape" });
    await nouvelleEtape.getByLabel("Titre de l'étape").fill("Choisis ta boisson");
    await nouvelleEtape.getByLabel("Articles minimum requis").fill("1");
    await nouvelleEtape.getByRole("button", { name: "Ajouter l'étape" }).click();
    const etape = page.getByRole("listitem", { name: "Étape 1 : Choisis ta boisson" });
    await etape.getByText("Ajouter un produit du menu").click();
    const ajout = page.getByRole("form", { name: "Produit du menu pour Choisis ta boisson" });
    await ajout.getByLabel("Produit du menu").selectOption({ label: "Jus de mangue" });
    await ajout.getByRole("button", { name: "Ajouter le produit" }).click();
    const ligne = page.getByRole("list", { name: "Choix de Choisis ta boisson" });
    await verifierPhoto(ligne, "mangue");

    // 2. La photo est lue sur le produit : la remplacer la change aussi dans l'étape.
    await admin
      .from("produits")
      .update({ image_chemin: await deposer("mangue-2", "#e8890c") })
      .eq("id", idDe("Jus de mangue"));
    await page.reload();
    await verifierPhoto(ligne, "mangue-2");

    // 3. Caisse.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page.getByRole("button", { name: "Ajouter Menu burger" }).click();
    await verifierPhoto(
      page.getByRole("dialog").getByRole("group", { name: "Choisis ta boisson" }),
      "mangue-2",
    );

    // 4. Menu en ligne, puis borne.
    const client = await (await browser.newContext(infos.project.use)).newPage();
    client.setDefaultTimeout(15_000);
    for (const adresse of ["", "/commander"]) {
      await client.goto(`/restaurants/${restaurant.slug}${adresse}`);
      await client.getByRole("button", { name: "Composer Menu burger" }).click();
      await verifierPhoto(
        client.getByRole("dialog").getByRole("group", { name: "Choisis ta boisson" }),
        "mangue-2",
      );
    }
    await client.context().close();
  });
});
