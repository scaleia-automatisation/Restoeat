import { expect, test, type Page } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

/** Dossier des captures d'écran, seulement quand on les demande. */
const captures = process.env.CAPTURES;
if (captures) test.use({ deviceScaleFactor: 2 });

async function capturer(page: Page, nom: string) {
  if (!captures) return;
  for (const [appareil, width, height] of [
    ["ordinateur", 1280, 900],
    ["mobile", 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    const repere = page.getByRole("combobox", {
      name: /^(Quartier de livraison|Heure de retrait)$/,
    });
    if (await repere.isVisible())
      await repere.evaluate((liste) => liste.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: `${captures}/${nom}-${appareil}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
}

test.describe("marketplace : livraison", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("quartiers livrés et leur prix, minimum, adresse, suivi et caisse", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(180_000);

    const proprietaire = await creerCompteConfirme("livraison", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Livraison ${Date.now()}`);
    const admin = clientAdmin();
    await admin
      .from("restaurants")
      .update({ presence_marketplace: "commande" })
      .eq("id", restaurant.id);
    await admin.from("horaires_restaurants").insert(
      [1, 2, 3, 4, 5, 6, 7].map((jour) => ({
        restaurant_id: restaurant.id,
        mode: "livraison",
        jour_semaine: jour,
        heure_ouverture: "00:00",
        heure_fermeture: "23:59",
      })),
    );
    await admin.from("produits").insert({ restaurant_id: restaurant.id, nom: "Yassa", prix: 3000 });

    // Avant tout quartier coché, l'ancien texte de zone et les frais uniques restent affichés.
    await admin
      .from("modes_commande")
      .update({ actif: true, frais_livraison: 1000, zone_livraison: "Plateau et Médina" })
      .eq("restaurant_id", restaurant.id)
      .eq("mode", "livraison");
    const client = await (await browser.newContext()).newPage();
    const modes = client.getByRole("list", { name: "Modes de commande" });
    await client.goto(`/restaurants/${restaurant.slug}`);
    await expect(modes).toContainText(/frais 1\s000\sFCFA · Plateau et Médina/);

    // 1. Le restaurant (essai Premium) règle la livraison et coche ses quartiers.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/parametres`);
    const reglages = page.getByRole("form", { name: "Réglages Livraison" });
    await reglages.getByLabel("Actif").check();
    await reglages.getByLabel(/^Minimum/).fill("5000");
    const liste = reglages.getByRole("button", { name: /^Quartiers livrés à Abidjan/ });
    await expect(reglages.getByText("« Plateau et Médina »", { exact: false })).toBeVisible();
    await liste.click();
    await reglages.getByRole("checkbox", { name: "Plateau", exact: true }).check();
    // Le prix unique est proposé d'avance.
    await expect(reglages.getByLabel(/^Prix de livraison pour Plateau/)).toHaveValue(/^1\s?000$/);
    const chercher = reglages.getByLabel("Chercher ou ajouter un quartier");
    await chercher.fill("attecoube");
    await reglages.getByRole("checkbox", { name: "Attécoubé", exact: true }).check();
    await reglages.getByLabel(/^Prix de livraison pour Attécoubé/).fill("");
    await chercher.fill("Cité Test");
    await reglages.getByRole("button", { name: "Ajouter « Cité Test »" }).click();
    await reglages.getByLabel(/^Prix de livraison pour Cité Test/).fill("2500");
    await reglages.getByLabel("Modalités de remise").fill("Le livreur vous appelle à l'arrivée.");
    await reglages.getByRole("button", { name: "Enregistrer" }).click();
    // Un quartier sans prix est refusé, sans rien perdre de la saisie.
    await expect(
      reglages.getByText("Indiquez le prix de livraison pour « Attécoubé »"),
    ).toBeVisible();
    await reglages.getByLabel(/^Prix de livraison pour Attécoubé/).fill("0");
    await expect(reglages.getByLabel(/^Prix de livraison pour Cité Test/)).toHaveValue(/2\s?500/);
    await reglages.getByRole("button", { name: "Enregistrer" }).click();
    await expect(reglages.getByText("Mode de commande enregistré.")).toBeVisible();
    await page.reload();
    await expect(liste).toContainText("3 quartiers livrés");
    await expect(reglages.getByRole("list", { name: "Quartiers cochés" })).toContainText(
      /Attécoubé · Gratuit.*Cité Test · 2\s500\sFCFA.*Plateau · 1\s000\sFCFA/,
    );

    // 2. Le client voit les quartiers, choisit le sien : prix ajouté, minimum à atteindre.
    await client.goto(`/restaurants/${restaurant.slug}`);
    await expect(modes).toContainText(
      /Attécoubé\s*Gratuit\s*Cité Test\s*2\s500\sFCFA\s*Plateau\s*1\s000\sFCFA/,
    );
    await expect(modes).not.toContainText("Plateau et Médina");
    await client.getByRole("button", { name: "Ajouter Yassa" }).click();
    await client.getByRole("link", { name: /Voir le panier/ }).click();
    await expect(client.getByText("Ajoutez 2 000 FCFA", { exact: false })).toBeVisible();
    await expect(client.getByTestId("total-panier")).toHaveText(/3\s000\sFCFA/);
    await expect(client.getByTestId("frais-livraison")).toHaveText("selon le quartier");
    const validation = client.getByRole("form", { name: "Valider la commande" });
    await expect(validation).toBeHidden();
    // Liste déroulante triée, avec le prix dans chaque option.
    const quartier = client.getByRole("combobox", { name: "Quartier de livraison" });
    await expect(quartier.getByRole("option")).toHaveText([
      "Choisir le quartier",
      "Attécoubé · Gratuit",
      /^Cité Test · 2\s500\sFCFA$/,
      /^Plateau · 1\s000\sFCFA$/,
    ]);
    const choisir = async (liste: typeof quartier, nom: string) => {
      const option = liste.getByRole("option", { name: new RegExp(`^${nom} · `) });
      await liste.selectOption(await option.getAttribute("value"));
    };
    await choisir(quartier, "Cité Test");
    await expect(client.getByTestId("total-panier")).toHaveText(/5\s500\sFCFA/);
    await choisir(quartier, "Plateau");
    await capturer(client, "panier-en-ligne");
    await expect(client.getByTestId("total-panier")).toHaveText(/4\s000\sFCFA/);
    await expect(client.getByText("Le livreur vous appelle à l'arrivée.")).toBeVisible();
    await client.getByRole("button", { name: "Ajouter un Yassa" }).click();
    await expect(client.getByTestId("total-panier")).toHaveText(/7\s000\sFCFA/);

    // 3. Adresse obligatoire, puis commande livrée.
    await validation.getByLabel("Prénom").fill("Moussa");
    await validation.getByLabel("Téléphone").fill("77 123 45 67");
    await validation.getByRole("button", { name: /Valider la commande/ }).click();
    await expect(validation.getByText("Indiquez l'adresse de livraison.")).toBeVisible();
    await validation.getByLabel("Adresse de livraison").fill("12 rue Carnot");
    await validation.getByLabel("Indications (facultatif)").fill("2e étage, porte bleue");
    await validation.getByRole("button", { name: /Valider la commande/ }).click();
    await expect(client).toHaveURL(/\/suivi\/[0-9a-f]{32}$/);
    await expect(client.getByText("Plateau · 12 rue Carnot")).toBeVisible();
    await expect(client.getByText(/7\s000\sFCFA à régler à la livraison/)).toBeVisible();

    // 4. Le restaurant voit l'adresse sur la commande.
    await page.goto(`/app/${restaurant.slug}/caisse`);
    await page.getByRole("link", { name: "Encaisser la commande L1" }).click();
    await expect(page.getByText(/Plateau · 12 rue Carnot · 2e étage, porte bleue/)).toBeVisible();

    // 5. À la caisse, même choix : le quartier d'abord, son prix dans le total.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page.getByRole("button", { name: "Ajouter Yassa" }).click();
    await page.getByLabel("Livraison", { exact: true }).check({ force: true });
    await page.getByLabel("Adresse de livraison").fill("Marché Test");
    await page.getByRole("button", { name: "Valider la commande" }).click();
    await expect(page.getByText("Choisissez le quartier de livraison.")).toBeVisible();
    await choisir(page.getByRole("combobox", { name: "Quartier de livraison" }), "Cité Test");
    await expect(page.getByTestId("total-panier")).toHaveText(/5\s500\sFCFA/);
    await capturer(page, "caisse");
    await page.getByRole("button", { name: "Valider la commande" }).click();
    await page.getByRole("link", { name: "Voir la commande" }).click();
    await expect(page.getByText(/Cité Test · Marché Test · frais 2\s500\sFCFA/)).toBeVisible();

    // 6. À la borne, seul « À emporter » est proposé ; le menu en ligne garde les deux modes.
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
      .from("modes_commande")
      .update({ actif: true })
      .eq("restaurant_id", restaurant.id)
      .eq("mode", "click_collect");
    await client.goto(`/restaurants/${restaurant.slug}/commander?borne=1`);
    // « Quitter » vide la commande et montre l'accueil de la borne, même sans rien de choisi.
    const commencer = client.getByRole("button", { name: "Commencer ma commande" });
    const vide = client.getByText("Touchez un produit pour l'ajouter");
    await client.getByRole("button", { name: "Ajouter Yassa" }).click();
    await client.getByRole("button", { name: "Quitter" }).click();
    await commencer.click();
    await expect(vide).toBeVisible();
    await client.getByRole("button", { name: "Quitter" }).click();
    await capturer(client, "borne-accueil");
    await commencer.click();
    await expect(vide).toBeVisible();
    await expect(client).toHaveURL(/\/commander\?borne=1$/);
    await client.getByRole("button", { name: "Ajouter Yassa" }).click();
    await client.getByRole("link", { name: "Valider la commande" }).click();
    await expect(client).toHaveURL(/\/panier\?borne=1$/);
    await expect(client.getByRole("heading", { name: "À emporter" })).toBeVisible();
    await expect(client.getByRole("group", { name: "Mode de commande" })).toBeHidden();
    await expect(client.getByText("Livraison", { exact: true })).toBeHidden();
    await capturer(client, "borne-sans-livraison");
    await expect(client.getByRole("link", { name: "+ Ajouter un autre produit" })).toHaveAttribute(
      "href",
      `/restaurants/${restaurant.slug}/commander?borne=1`,
    );
    await client.goto(`/restaurants/${restaurant.slug}/panier`);
    await expect(
      client.getByRole("group", { name: "Mode de commande" }).getByText("Livraison"),
    ).toBeVisible();
  });
});
