import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

const CAPTURES = process.env.CAPTURES_DOSSIER;

test.describe("points de fidélité", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("gagnés à la caisse, utilisés à la caisse puis en ligne", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name === "tablette", "Testé sur ordinateur et mobile");
    test.setTimeout(120_000);
    const capture = async (cible: typeof page, nom: string) => {
      if (CAPTURES) {
        await cible.screenshot({ path: `${CAPTURES}/${nom}-${infos.project.name}.png` });
      }
    };

    const proprietaire = await creerCompteConfirme("points", "Awa");
    const fidele = await creerCompteConfirme("fidele", "Bineta");
    const restaurant = await creerRestaurantPour(
      proprietaire,
      `Points ${infos.project.name} ${Date.now()}`,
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
    await admin.from("produits").insert([
      {
        restaurant_id: restaurant.id,
        nom: "Plateau de fête",
        prix: 130000,
        visible_marketplace: true,
      },
      { restaurant_id: restaurant.id, nom: "Yassa", prix: 8000, visible_marketplace: true },
    ]);

    // 1. Première commande payée : 130 000 F donnent 200 points.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    const panier = page.getByRole("region", { name: "Panier" });
    const payer = async (montant: RegExp) => {
      await panier.getByRole("button", { name: "Encaisser la commande" }).click();
      await page
        .getByRole("dialog", { name: "Encaisser la commande" })
        .getByRole("button", { name: montant })
        .click();
      await expect(panier.getByText(/validée et payée/)).toBeVisible();
    };
    await page.getByRole("button", { name: "Ajouter Plateau de fête" }).click();
    await panier.getByText("À emporter", { exact: true }).click();
    await panier.getByLabel("Prénom du client").fill("Bineta");
    await panier.getByLabel("Téléphone du client").fill("77 555 44 33");
    await payer(/Encaisser 130\s000\sFCFA/);

    // 2. Commande suivante : client retrouvé par son nom, points affichés, réduction en un geste.
    await page.getByRole("button", { name: "Ajouter Yassa" }).click();
    await panier.getByText("À emporter", { exact: true }).click();
    await panier.getByLabel("Chercher un client").fill("bine");
    await panier.getByRole("button", { name: /Bineta.*200 points/ }).click();
    await expect(page.getByTestId("points-client")).toHaveText("200 points");
    await expect(panier.getByLabel("Téléphone du client")).toHaveValue("77 555 44 33");
    await panier.getByRole("button", { name: /Utiliser 100 points/ }).click();
    await expect(page.getByTestId("reduction-points")).toHaveText(/6\s500\sFCFA/);
    await expect(page.getByTestId("total-panier")).toHaveText(/1\s500\sFCFA/);
    await page.getByTestId("points-client").scrollIntoViewIfNeeded();
    await capture(page, "1-caisse");
    await payer(/Encaisser 1\s500\sFCFA/);
    await panier.getByRole("link", { name: "Voir la commande" }).click();
    await expect(page.getByText("Points de fidélité du client")).toBeVisible();
    await expect(page.getByText("100 points", { exact: true })).toBeVisible();
    await expect(page.getByText("100 points de fidélité", { exact: true })).toBeVisible();
    await capture(page, "2-commande");

    // 3. Téléphone saisi en entier : le client est reconnu tout seul.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page.getByRole("button", { name: "Ajouter Yassa" }).click();
    await panier.getByText("À emporter", { exact: true }).click();
    await panier.getByLabel("Téléphone du client").fill("775554433");
    await expect(page.getByTestId("points-client")).toHaveText("100 points");
    await panier.getByRole("button", { name: "Retirer le client" }).click();
    await expect(page.getByTestId("points-client")).toHaveCount(0);
    await expect(panier.getByLabel("Téléphone du client")).toHaveValue("");

    // 4. En ligne : règle visible sans compte, points utilisés une fois la cliente reconnue.
    await admin
      .from("clients")
      .update({ email: fidele })
      .eq("restaurant_id", restaurant.id)
      .eq("prenom", "Bineta");
    const contexte = await browser.newContext({ ...infos.project.use });
    const cliente = await contexte.newPage();
    await cliente.goto(`/restaurants/${restaurant.slug}`);
    await cliente.getByRole("button", { name: "Ajouter Yassa" }).click();
    await cliente.getByRole("link", { name: /Voir le panier/ }).click();
    const points = cliente.getByRole("region", { name: "Points de fidélité" });
    await expect(points).toContainText("10 points");
    await expect(points.getByRole("link", { name: "Connectez-vous" })).toBeVisible();
    await seConnecter(cliente, fidele);
    await expect(cliente).not.toHaveURL(/connexion/);
    await cliente.goto(`/restaurants/${restaurant.slug}/panier`);
    await expect(cliente.getByTestId("points-client")).toHaveText("100 points");
    await points.getByRole("button", { name: /Utiliser 100 points/ }).click();
    await expect(cliente.getByTestId("total-panier")).toHaveText(/1\s500\sFCFA/);
    await points.scrollIntoViewIfNeeded();
    await capture(cliente, "3-en-ligne");
    const validation = cliente.getByRole("form", { name: "Valider la commande" });
    await validation.getByLabel("Prénom").fill("Bineta");
    await validation.getByLabel("Téléphone").fill("77 555 44 33");
    await validation.getByRole("button", { name: /Valider la commande · 1\s500/ }).click();
    await expect(cliente).toHaveURL(/\/suivi\/[0-9a-f]{32}$/);
    await expect(cliente.getByText("100 points de fidélité")).toBeVisible();
    await expect(cliente.getByText(/1\s500\sFCFA à régler/)).toBeVisible();
    await contexte.close();

    // 5. Le propriétaire arrête la fidélité : la caisse ne montre plus les points.
    await page.goto(`/app/${restaurant.slug}/parametres`);
    await page.locator("#fidelite").scrollIntoViewIfNeeded();
    await capture(page, "4-parametres");
    await page.getByRole("button", { name: "Désactiver les points" }).click();
    await expect(
      page.getByRole("button", { name: "Activer les points", exact: true }),
    ).toBeVisible();
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page.getByRole("button", { name: "Ajouter Yassa" }).click();
    await panier.getByLabel("Chercher un client").fill("bine");
    await panier.getByRole("button", { name: /Bineta/ }).click();
    await expect(panier.getByRole("button", { name: "Retirer le client" })).toBeVisible();
    await expect(page.getByTestId("points-client")).toHaveCount(0);
  });
});
