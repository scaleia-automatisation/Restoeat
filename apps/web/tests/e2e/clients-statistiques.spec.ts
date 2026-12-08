import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  clientConnecte,
  connecterSuperAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("fichier clients et statistiques", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("recherche, fiche, consentement, anonymisation, statistiques et export", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(180_000);

    const proprietaire = await creerCompteConfirme("clients", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Fichier ${Date.now()}`);
    const { data: produit, error: erreurProduit } = await clientAdmin()
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Alloco", prix: 1500 })
      .select("id")
      .single();
    expect(erreurProduit).toBeNull();
    const caisse = await clientConnecte(proprietaire);
    for (const [cle, prenom, telephone, quantite] of [
      ["cli-000001", "Moussa", "77 123 45 67", 2],
      ["cli-000002", "Moussa", "77 123 45 67", 1],
      ["cli-000003", "Fatou", "76 000 00 01", 1],
    ] as const) {
      const { error } = await caisse.rpc("creer_commande", {
        restaurant: restaurant.id,
        contenu: {
          cle: `${cle}-${restaurant.id.slice(0, 8)}`,
          mode: "emporter",
          client: { prenom, telephone },
          lignes: [{ produit_id: produit!.id, quantite }],
        },
      });
      expect(error).toBeNull();
    }

    // 1. Fichier clients : totaux et recherche par téléphone.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page
      .getByRole("navigation", { name: "Menu du restaurant" })
      .getByRole("link", { name: "Clients" })
      .click();
    const fichier = page.getByRole("table", { name: "Fichier clients" });
    await expect(fichier.getByRole("row")).toHaveCount(3);
    await page.getByLabel("Nom ou téléphone").fill("77 123");
    await page.getByRole("button", { name: "Rechercher" }).click();
    await expect(fichier.getByRole("row")).toHaveCount(2);
    await expect(fichier).toContainText(/4\s500\sFCFA/);
    await fichier.getByRole("link", { name: "Moussa" }).click();

    // 2. Fiche : historique, consentement daté.
    await expect(page.getByRole("heading", { level: 1, name: "Moussa" })).toBeVisible();
    await expect(
      page.getByRole("table", { name: "Historique des commandes" }).getByRole("row"),
    ).toHaveCount(3);
    const fiche = page.getByRole("form", { name: "Fiche client" });
    await fiche.getByLabel("E-mail").fill("moussa");
    await fiche.getByRole("button", { name: "Enregistrer" }).click();
    await expect(fiche.getByText("Adresse e-mail invalide.")).toBeVisible();
    await fiche.getByLabel("E-mail").fill("moussa@exemple.sn");
    await fiche.getByLabel(/Accepte de recevoir des offres/).check();
    await fiche.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Fiche client enregistrée.")).toBeVisible();
    await expect(page.getByText(/Consentement enregistré le/)).toBeVisible();
    const exportClient = await page.request.get(
      (await page.getByRole("link", { name: "Télécharger ses données" }).getAttribute("href"))!,
    );
    expect(await exportClient.text()).toContain("moussa@exemple.sn");

    // 3. Anonymisation confirmée : coordonnées effacées, montants gardés.
    const effacement = page.getByRole("form", { name: "Anonymiser le client" });
    await effacement.getByRole("button", { name: "Anonymiser ce client" }).click();
    await expect(effacement.getByText("Cochez la case pour confirmer")).toBeVisible();
    await effacement.getByLabel(/Je confirme/).check();
    await effacement.getByRole("button", { name: "Anonymiser ce client" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Client anonymisé" })).toBeVisible();
    await expect(page.getByLabel("Totaux du client")).toContainText(/4\s500\sFCFA/);

    // 4. Statistiques (essai Premium) et export CSV.
    await page
      .getByRole("navigation", { name: "Menu du restaurant" })
      .getByRole("link", { name: "Statistiques" })
      .click();
    await expect(page.getByLabel("Indicateurs", { exact: true })).toContainText(/6\s000\sFCFA/);
    await expect(page.getByRole("list", { name: "Produits les plus vendus" })).toContainText(
      "Alloco × 4",
    );
    await expect(page.getByLabel("Indicateurs avancés")).toContainText(/6\s000\sFCFA/);
    const csv = await page.request.get(
      (await page
        .getByRole("link", { name: "Exporter les commandes (CSV)" })
        .getAttribute("href"))!,
    );
    expect(csv.headers()["content-type"]).toContain("text/csv");
    expect(await csv.text()).toContain('"Numéro"');

    // 5. Le Super Admin voit les statistiques de la plateforme.
    const admin = await (await browser.newContext()).newPage();
    await connecterSuperAdmin(admin);
    await admin.goto("/admin/statistiques");
    await expect(
      admin.getByRole("heading", { name: "Statistiques de la plateforme" }),
    ).toBeVisible();
    await expect(admin.getByRole("table", { name: "Restaurants les plus actifs" })).toBeVisible();
  });
});
