import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

const CAPTURES = process.env.CAPTURES_DOSSIER;

test.describe("codes promo et carte de fidélité", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("création, caisse, ticket et commande en ligne", async ({ page, browser }, infos) => {
    test.skip(infos.project.name === "tablette", "Testé sur ordinateur et mobile");
    test.setTimeout(120_000);
    const capture = async (cible: typeof page, nom: string) => {
      if (CAPTURES) {
        await cible.screenshot({ path: `${CAPTURES}/${nom}-${infos.project.name}.png` });
      }
    };

    const proprietaire = await creerCompteConfirme("promo", "Awa");
    const restaurant = await creerRestaurantPour(
      proprietaire,
      `Promo ${infos.project.name} ${Date.now()}`,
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
      .in("mode", ["emporter", "click_collect"]);
    await admin.from("horaires_restaurants").insert(
      [1, 2, 3, 4, 5, 6, 7].map((jour) => ({
        restaurant_id: restaurant.id,
        mode: "click_collect",
        jour_semaine: jour,
        heure_ouverture: "00:00",
        heure_fermeture: "23:59",
      })),
    );
    await admin
      .from("produits")
      .insert({
        restaurant_id: restaurant.id,
        nom: "Yassa",
        prix: 3000,
        visible_marketplace: true,
      });

    // 1. Le propriétaire génère un code, puis en crée un de son choix.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/parametres`);
    const formulaire = page.getByRole("form", { name: "Nouveau code promo" });
    await formulaire.getByRole("button", { name: "Générer" }).click();
    await expect(formulaire.getByLabel("Code à 4 chiffres")).toHaveValue(/^\d{4}$/);
    await formulaire.getByLabel("Code à 4 chiffres").fill("0427");
    await formulaire.getByRole("button", { name: "Créer le code promo" }).click();
    await expect(
      formulaire.getByText("Indiquez un pourcentage entre 1 et 100.").first(),
    ).toBeVisible();
    await expect(formulaire.getByLabel("Code à 4 chiffres")).toHaveValue("0427");
    await formulaire.getByLabel("Réduction (%)").fill("10");
    await formulaire.getByRole("button", { name: "Créer le code promo" }).click();
    await expect(formulaire.getByText("Code promo 0427 créé : 10 % de réduction.")).toBeVisible();
    const codes = page.getByRole("list", { name: "Codes promo" });
    await expect(codes.getByRole("listitem")).toContainText(["0427"]);
    await expect(codes).toContainText("Valable");
    await page.locator("#codes-promo").scrollIntoViewIfNeeded();
    await capture(page, "1-parametres");

    // 2. À la caisse : mauvais code signalé, bon code déduit, carte de fidélité notée.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    const panier = page.getByRole("region", { name: "Panier" });
    await page.getByRole("button", { name: "Ajouter Yassa" }).click();
    await panier.getByText("À emporter", { exact: true }).click();
    await panier.getByLabel("Carte de fidélité").fill("fid-0012");
    await panier.getByLabel("Code promo").fill("9999");
    await expect(panier.getByText("Code promo inconnu.")).toBeVisible();
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await expect(panier.getByText(/Commande n° 1/)).toHaveCount(0);
    await panier.getByLabel("Code promo").fill("0427");
    await expect(panier.getByText("Code promo 0427 appliqué")).toBeVisible();
    await expect(page.getByTestId("reduction-panier")).toHaveText(/300\sFCFA/);
    await expect(page.getByTestId("total-panier")).toHaveText(/2\s700\sFCFA/);
    await page.getByTestId("total-panier").scrollIntoViewIfNeeded();
    await capture(page, "2-caisse");
    await panier.getByRole("button", { name: "Encaisser la commande" }).click();
    const paiement = page.getByRole("dialog", { name: "Encaisser la commande" });
    await paiement.getByRole("button", { name: /Encaisser 2\s700\sFCFA/ }).click();
    await expect(panier.getByText("Commande n° 1 validée et payée.")).toBeVisible();

    // 3. La fiche et le ticket montrent la réduction et la carte.
    await panier.getByRole("link", { name: "Voir la commande" }).click();
    await expect(page.getByText("FID-0012")).toBeVisible();
    await expect(page.getByText("Code promo 0427 (-10 %)", { exact: true })).toBeVisible();
    await page
      .getByRole("button", { name: /ticket/i })
      .first()
      .click();
    const ticket = page.getByRole("article", { name: /Ticket n°/ });
    await expect(ticket).toContainText("Code promo 0427 (-10 %)");
    await expect(ticket).toContainText(/TOTAL TTC2\s700\sFCFA/);
    await expect(ticket).toContainText("Carte de fidélité : FID-0012");
    await capture(page, "3-ticket");

    // 4. En ligne, le client saisit le même code.
    const contexte = await browser.newContext({ ...infos.project.use });
    const client = await contexte.newPage();
    await client.goto(`/restaurants/${restaurant.slug}`);
    await client.getByRole("button", { name: "Ajouter Yassa" }).click();
    await client.getByRole("link", { name: /Voir le panier/ }).click();
    await client.getByLabel("Code promo").fill("0427");
    await expect(client.getByTestId("total-panier")).toHaveText(/2\s700\sFCFA/);
    await client.getByRole("button", { name: "Retirer le code promo" }).click();
    await expect(client.getByTestId("total-panier")).toHaveText(/3\s000\sFCFA/);
    await client.getByLabel("Code promo").fill("0427");
    await expect(client.getByTestId("reduction-panier")).toHaveText(/300\sFCFA/);
    await capture(client, "4-panier-en-ligne");
    const validation = client.getByRole("form", { name: "Valider la commande" });
    await validation.getByLabel("Prénom").fill("Moussa");
    await validation.getByLabel("Téléphone").fill("77 123 45 67");
    await validation.getByLabel("Carte de fidélité (facultatif)").fill("FID-0099");
    await validation.getByRole("button", { name: /Valider la commande · 2\s700/ }).click();
    await expect(client).toHaveURL(/\/suivi\/[0-9a-f]{32}$/);
    await expect(client.getByText("Code promo 0427 (-10 %)")).toBeVisible();
    await expect(client.getByText(/2\s700\sFCFA à régler/)).toBeVisible();
    await client.getByText("Code promo 0427 (-10 %)").scrollIntoViewIfNeeded();
    await capture(client, "5-suivi");
    await contexte.close();

    // 5. Un code désactivé ne sert plus ; il se supprime sans toucher aux commandes passées.
    await page.goto(`/app/${restaurant.slug}/parametres`);
    await expect(codes).toContainText("utilisé 2 fois");
    await page.getByRole("button", { name: "Désactiver le code 0427" }).click();
    await expect(codes).toContainText("Désactivé");
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page.getByRole("button", { name: "Ajouter Yassa" }).click();
    await panier.getByLabel("Code promo").fill("0427");
    await expect(panier.getByText("Ce code promo n'est plus valable.")).toBeVisible();
    await page.goto(`/app/${restaurant.slug}/parametres`);
    await page.getByRole("button", { name: "Supprimer le code 0427" }).click();
    await expect(codes).toHaveCount(0);
    const { data } = await admin
      .from("commandes")
      .select("code_promo, remise")
      .eq("restaurant_id", restaurant.id);
    expect(data).toEqual([
      { code_promo: "0427", remise: 300 },
      { code_promo: "0427", remise: 300 },
    ]);
  });
});
