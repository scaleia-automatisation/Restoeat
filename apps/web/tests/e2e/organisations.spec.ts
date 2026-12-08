import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("organisations multi-établissements", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("regroupement, carte commune, prix spécifique et comparaison", async ({ page }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(180_000);

    const suffixe = Date.now();
    const proprietaire = await creerCompteConfirme("groupe", "Awa");
    const plateau = await creerRestaurantPour(proprietaire, `Plateau ${suffixe}`);
    const almadies = await creerRestaurantPour(proprietaire, `Almadies ${suffixe}`);

    // 1. Awa (essai Premium) rattache son deuxième restaurant au groupe.
    await seConnecter(page, proprietaire);
    await page.waitForURL((adresse) => adresse.pathname.startsWith("/app"));
    await page.goto(`/app/${plateau.slug}/organisation`);
    await page.getByRole("button", { name: `Rattacher Almadies ${suffixe}` }).click();
    // Le bouton disparaît avec la mise à jour de la page : on vérifie le groupe.
    await expect(page.getByRole("list", { name: "Restaurants du groupe" })).toContainText(
      `Almadies ${suffixe}`,
    );

    // 2. Produit commun proposé dans les deux restaurants.
    const nouveau = page.getByRole("form", { name: "Nouveau produit commun" });
    await nouveau.getByLabel("Nom").fill("Yassa poulet");
    await nouveau.getByLabel("Prix commun").fill("3000");
    await nouveau.getByLabel("Catégorie (facultatif)").fill("Plats");
    await nouveau.getByRole("button", { name: "Ajouter" }).click();
    await expect(page.getByText("Produit commun ajouté.")).toBeVisible();
    const restaurants = page.getByRole("form", { name: "Restaurants pour Yassa poulet" });
    await restaurants.getByLabel(`Plateau ${suffixe}`).check();
    await restaurants.getByLabel(`Almadies ${suffixe}`).check();
    await restaurants.getByRole("button", { name: "Enregistrer les restaurants" }).click();
    await expect(page.getByText("Proposé dans 2 restaurants.")).toBeVisible();

    // 3. Prix spécifique aux Almadies.
    const prix = page.getByRole("form", { name: `Prix Yassa poulet à Almadies ${suffixe}` });
    await prix.getByLabel(/vide : prix commun/).fill("3500");
    await prix.getByRole("button", { name: "Appliquer" }).click();
    await expect(page.getByText("Prix spécifique enregistré.")).toBeVisible();
    const { data: produits } = await clientAdmin()
      .from("produits")
      .select("restaurant_id, prix")
      .eq("nom", "Yassa poulet")
      .in("restaurant_id", [plateau.id, almadies.id]);
    expect(produits?.find((p) => p.restaurant_id === plateau.id)?.prix).toBe(3000);
    expect(produits?.find((p) => p.restaurant_id === almadies.id)?.prix).toBe(3500);

    // 4. Comparaison des deux restaurants.
    await expect(
      page.getByRole("table", { name: "Comparaison des restaurants" }).getByRole("row"),
    ).toHaveCount(3);
  });
});
