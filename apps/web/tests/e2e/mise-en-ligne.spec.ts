import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

/** Un produit enregistré se vend à la caisse et sur la borne ; « Mettre en ligne » le publie (R5.14). */
test.describe("mise en ligne d'un produit", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("enregistrer, mettre en ligne, puis retirer de la marketplace", async ({
    page,
    browser,
  }, infos) => {
    test.slow();
    const proprietaire = await creerCompteConfirme("en-ligne", "Awa");
    const restaurant = await creerRestaurantPour(
      proprietaire,
      `En ligne ${infos.project.name} ${Date.now()}`,
    );
    const admin = clientAdmin();
    await admin
      .from("restaurants")
      .update({ presence_marketplace: "commande" })
      .eq("id", restaurant.id);
    await admin.from("horaires_restaurants").insert(
      [1, 2, 3, 4, 5, 6, 7].map((jour) => ({
        restaurant_id: restaurant.id,
        mode: "sur_place",
        jour_semaine: jour,
        heure_ouverture: "00:00",
        heure_fermeture: "23:59",
      })),
    );
    const { data: table } = await admin
      .from("tables_restaurant")
      .insert({ restaurant_id: restaurant.id, nom: "4" })
      .select("qr_jeton")
      .single();
    const visiteur = await (await browser.newContext()).newPage();
    const aTable = await (await browser.newContext()).newPage();
    const vitrine = `/restaurants/${restaurant.slug}`;

    // 1. Nouveau produit enregistré : à la caisse et sur la borne, pas sur la marketplace.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/catalogue/produits/nouveau`);
    await page.getByLabel("Nom du produit").fill("Burger maison");
    await page.getByLabel("Prix TTC (FCFA)").fill("4 500");
    await page.getByRole("button", { name: "Créer le produit" }).click();
    await expect(page).toHaveURL(/catalogue\?ajoute=1$/);
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await expect(page.getByRole("button", { name: "Ajouter Burger maison" })).toBeVisible();
    await visiteur.goto(vitrine);
    await expect(visiteur.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(visiteur.getByText("Burger maison")).toHaveCount(0);
    await aTable.goto(`/qr/${(table as { qr_jeton: string }).qr_jeton}`);
    await expect(aTable.getByRole("button", { name: "Ajouter Burger maison" })).toBeVisible();
    await aTable.goto(`${vitrine}/commander`);
    await expect(aTable.getByRole("button", { name: /Burger maison/ })).toBeVisible();

    // 2. « Mettre en ligne » enregistre aussi ce qui vient d'être saisi.
    await admin
      .from("produits")
      .update({ allergenes: ["Arachide"] })
      .eq("restaurant_id", restaurant.id);
    await page.goto(`/app/${restaurant.slug}/catalogue`);
    await page.getByRole("link", { name: "Burger maison" }).click();
    await expect(page.getByText("Pas en ligne", { exact: true })).toBeVisible();
    const boutonEnLigne = page.getByRole("button", { name: "Mettre en ligne" });
    const coche = boutonEnLigne.locator("svg.lucide-square-check-big");
    await expect(coche).toHaveCount(0);
    await page.getByLabel("Prix TTC (FCFA)").fill("4 800");
    // Les allergènes se cochent ; ceux saisis autrefois en texte sont retrouvés.
    const allergenes = page.getByRole("group", { name: "Allergènes" });
    await expect(allergenes.getByRole("checkbox")).toHaveCount(14);
    await expect(allergenes.getByLabel("Arachides")).toBeChecked();
    await allergenes.getByLabel("Gluten").check();
    await allergenes.getByLabel("Lait").check();
    await page.getByRole("button", { name: "Mettre en ligne" }).click();
    await expect(page.getByText("en ligne : caisse, borne et marketplace.")).toBeVisible();
    await expect(page.getByText("En ligne", { exact: true })).toBeVisible();
    await expect(allergenes.getByLabel("Gluten")).toBeChecked();
    await expect(allergenes.getByLabel("Soja")).not.toBeChecked();
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("produits")
          .select("allergenes")
          .eq("restaurant_id", restaurant.id)
          .single();
        return data?.allergenes;
      })
      .toEqual(["gluten", "arachides", "lait"]);
    await visiteur.reload();
    await expect(visiteur.getByText("Burger maison").first()).toBeVisible();
    await expect(visiteur.getByText(/4\s800\sFCFA/).first()).toBeVisible();

    // La case cochée du bouton dit que le produit est en ligne.
    await expect(coche).toBeVisible();
    // Le bouton reste là : il enregistre et publie les changements suivants.
    await page.getByLabel("Prix TTC (FCFA)").fill("4 900");
    await page.getByRole("button", { name: "Mettre en ligne" }).click();
    await expect(page.getByLabel("Prix TTC (FCFA)")).toHaveValue("4 900");
    await expect
      .poll(async () => {
        await visiteur.reload();
        return visiteur.getByText(/4\s900\sFCFA/).count();
      })
      .toBeGreaterThan(0);

    // 3. « Enregistrer » garde le produit en ligne ; « Retirer » l'enlève de la marketplace.
    await page.getByRole("button", { name: "Enregistrer le produit" }).click();
    await expect(page.getByText("En ligne", { exact: true })).toBeVisible();
    // La touche Entrée enregistre aussi, sans retirer le produit.
    await expect(page.getByRole("button", { name: "Enregistrer le produit" })).toBeEnabled();
    await page.reload({ waitUntil: "networkidle" });
    await page.getByLabel("Prix TTC (FCFA)").fill("5 000");
    await page.getByLabel("Prix TTC (FCFA)").press("Enter");
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("produits")
          .select("prix, visible_marketplace")
          .eq("restaurant_id", restaurant.id)
          .single();
        return data;
      })
      .toEqual({ prix: 5000, visible_marketplace: true });
    await expect(page.getByText("En ligne", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Retirer de la marketplace" }).click();
    await expect(page.getByText("Il est visible à la caisse et sur la borne.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Mettre en ligne" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Retirer de la marketplace" })).toHaveCount(0);
    await visiteur.reload();
    await expect(visiteur.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(visiteur.getByText("Burger maison")).toHaveCount(0);
  });
});
