import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

/** Dossier des captures d'écran, seulement quand on les demande. */
const captures = process.env.CAPTURES;

test.describe("onglet « Borne »", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("l'employé essaie la borne du client et voit les photos dans le panier", async ({
    page,
  }, info) => {
    const proprietaire = await creerCompteConfirme("borne", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Borne ${Date.now()}`);
    const admin = clientAdmin();
    const image = `${restaurant.id}/burger.jpg`;
    const photo = await readFile(
      "../../scripts/donnees-test/demo/images/baobab/produits/brochettes-de-boeuf.jpg",
    );
    const { error: erreurPhoto } = await admin.storage
      .from("images")
      .upload(image, photo, { contentType: "image/jpeg" });
    expect(erreurPhoto).toBeNull();
    const { error } = await admin.from("produits").insert([
      { restaurant_id: restaurant.id, nom: "Burger maison", prix: 4500, image_chemin: image },
      { restaurant_id: restaurant.id, nom: "Bissap", prix: 500 },
    ]);
    expect(error).toBeNull();
    await admin
      .from("modes_commande")
      .update({ actif: true })
      .eq("restaurant_id", restaurant.id)
      .eq("mode", "sur_place");
    await admin
      .from("restaurants")
      .update({ presence_marketplace: "vitrine" })
      .eq("id", restaurant.id);
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));

    // 1. La caisse : la photo du produit est dans le panier.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page.getByRole("button", { name: "Ajouter Burger maison" }).click();
    const caisse = page.getByRole("list", { name: "Lignes du panier" });
    await expect(caisse.locator("img")).toHaveAttribute("src", /burger\.jpg/);
    if (captures)
      await page
        .getByRole("region", { name: "Panier" })
        .screenshot({ path: `${captures}/panier-caisse-${info.project.name}.png` });

    // 2. L'onglet « Borne » : utilisable même si les commandes en ligne sont fermées.
    await page.getByRole("link", { name: "Borne", exact: true }).click();
    await expect(page).toHaveURL(/\/nouvelle-commande\/borne$/);
    const borne = page.frameLocator('iframe[title="Borne de commande"]');
    await borne.getByRole("button", { name: "Sur place" }).click();
    await borne.getByRole("button", { name: "Ne pas s'identifier" }).click();
    await borne.getByRole("button", { name: "Ajouter Burger maison" }).click();
    await borne.getByRole("button", { name: "Ajouter Bissap" }).click();
    await expect(borne.getByTestId("total-borne")).toContainText("5 000");
    await borne.getByRole("button", { name: "Voir ma commande" }).click();
    await borne.getByRole("button", { name: "Continuer sans carte" }).click();
    const lignes = borne.getByRole("list", { name: "Récapitulatif de la commande" });
    await expect(lignes.locator("img").first()).toHaveAttribute("src", /burger\.jpg/);
    await expect(lignes.getByText("Burger maison")).toBeVisible();
    if (captures) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: `${captures}/onglet-borne-${info.project.name}.png`,
        fullPage: true,
      });
    }

    // 3. Payer n'envoie rien, et le panier d'essai reste à part de celui d'un vrai client.
    await borne.getByRole("button", { name: "Payer la commande" }).click();
    await borne.getByRole("button", { name: /^Au comptoir/ }).click();
    await expect(borne.getByText("Essai : aucune commande n'est envoyée.")).toBeVisible();
    const { count } = await admin
      .from("commandes")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", restaurant.id);
    expect(count).toBe(0);
    expect(
      await page.evaluate(
        (slug) => localStorage.getItem(`restoeat:panier:${slug}`),
        restaurant.slug,
      ),
    ).toBeNull();
    await borne.getByRole("button", { name: "Terminer" }).click();
    await expect(borne.getByRole("heading", { name: "Bienvenue" })).toBeVisible();
  });
});
