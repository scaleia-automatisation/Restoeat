import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  cliquerDansLeMenu,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("historique des commandes", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("hier, semaine, dates et chiffres en haut", async ({ page }) => {
    test.setTimeout(120_000);
    const proprietaire = await creerCompteConfirme("historique", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Historique ${Date.now()}`);
    const admin = clientAdmin();
    const { data: aujourdhui } = await admin.rpc("jour_service", { restaurant: restaurant.id });
    const jour = (decalage: number) =>
      new Date(Date.parse(`${aujourdhui}T00:00:00Z`) + decalage * 86_400_000)
        .toISOString()
        .slice(0, 10);
    const commande = (
      decalage: number,
      numero: number,
      total: number,
      heure: string,
      plus = {},
    ) => ({
      restaurant_id: restaurant.id,
      numero,
      jour_service: jour(decalage),
      mode: "emporter",
      statut: "recuperee",
      statut_paiement: "payee",
      total,
      total_tva: 0,
      remise: 0,
      montant_paye: total,
      cle_idempotence: `histo-${decalage}-${numero}`,
      cree_le: `${jour(decalage)}T${heure}:00Z`,
      ...plus,
    });
    const { error } = await admin.from("commandes").insert([
      commande(-1, 1, 2500, "12:10", { prenom_client: "Moussa", remise: 500, montant_paye: 2000 }),
      commande(-1, 2, 4000, "13:20", {
        mode: "click_collect",
        statut_paiement: "partiellement_payee",
        montant_paye: 1000,
      }),
      commande(-1, 3, 9000, "19:00", {
        statut: "annulee",
        statut_paiement: "non_payee",
        montant_paye: 0,
        annulee_le: new Date().toISOString(),
      }),
      commande(-10, 1, 6000, "13:00"),
    ]);
    expect(error).toBeNull();

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/commandes`);
    await page.getByRole("main").getByRole("link", { name: "Historique", exact: true }).click();
    await expect(page.getByText("Aucune commande sur cette période.")).toBeVisible();

    // Même page depuis l'onglet « Historique » de Gestion, seul onglet alors actif.
    await page.goto(`/app/${restaurant.slug}/commandes`);
    const menu = page.getByRole("navigation", { name: "Menu du restaurant" });
    await cliquerDansLeMenu(menu, { name: "Historique" });
    await expect(page).toHaveURL(/\/commandes\/historique$/);
    await expect(menu.locator('[aria-current="page"]')).toHaveText("Historique");
    await expect(page.getByText("Aucune commande sur cette période.")).toBeVisible();

    // Hier : chiffres et commandes.
    await page.getByRole("link", { name: "Hier", exact: true }).click();
    const chiffres = page.getByLabel("Chiffres de la période");
    await expect(chiffres).toContainText(/Chiffre d'affaires6\s000\sFCFA/);
    await expect(chiffres).toContainText(/Payé3\s000\sFCFANon payé3\s000\sFCFA/);
    await expect(chiffres).not.toContainText("Remboursé");
    await expect(chiffres).toContainText(/Commandes2\+ 1 annulée/);
    await expect(chiffres).toContainText(/Panier moyen3\s000\sFCFA/);
    await expect(chiffres).toContainText("12h–14h");
    const commandes = page.getByRole("list", { name: "Commandes", exact: true });
    await expect(commandes.getByRole("listitem")).toHaveCount(3);
    await expect(commandes).toContainText("Moussa");
    await expect(commandes).not.toContainText("collect");

    // D'une date à une autre : un jour par ligne, puis ouverture d'un jour.
    const dates = page.getByRole("form", { name: "D'une date à une autre" });
    await dates.getByLabel("Du").fill(jour(-10));
    await dates.getByLabel("Au").fill(jour(-1));
    await dates.getByRole("button", { name: "Voir" }).click();
    await expect(chiffres).toContainText(/Chiffre d'affaires12\s000\sFCFA/);
    const jours = page.getByRole("list", { name: "Jours" });
    await expect(jours.getByRole("listitem")).toHaveCount(2);
    if (process.env.CAPTURES) {
      await page.screenshot({
        path: `${process.env.CAPTURES}/periode-${test.info().project.name}.png`,
        fullPage: true,
      });
    }
    await jours.getByRole("link").last().click();
    await expect(chiffres).toContainText(/6\s000\sFCFA/);
    await expect(commandes.getByRole("listitem")).toHaveCount(1);

    // Une date au choix, puis la fiche d'une commande.
    const date = page.getByRole("form", { name: "Choisir une date" });
    await date.getByLabel("Choisir une date").fill(jour(-1));
    await date.getByRole("button", { name: "Voir" }).click();
    await expect(commandes.getByRole("listitem")).toHaveCount(3);
    if (process.env.CAPTURES) {
      await page.screenshot({
        path: `${process.env.CAPTURES}/hier-${test.info().project.name}.png`,
        fullPage: true,
      });
    }
    for (const vue of ["Semaine", "Mois"]) {
      await page.getByRole("link", { name: vue, exact: true }).click();
      await expect(page.getByRole("link", { name: vue, exact: true })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(chiffres).toBeVisible();
    }
    await page.getByRole("link", { name: "Hier", exact: true }).click();
    await commandes.getByRole("link").first().click();
    await expect(page.getByRole("heading", { name: "Commande n° E3" })).toBeVisible();
  });
});
