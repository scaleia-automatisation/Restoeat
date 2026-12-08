import { expect, test } from "@playwright/test";
import {
  connecterSuperAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("abonnements", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("essai, paiement Wave enregistré, suspension avec motif puis réactivation", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours testé sur ordinateur");
    test.setTimeout(120_000);

    const proprietaire = await creerCompteConfirme("garba");
    const restaurant = await creerRestaurantPour(proprietaire, `Garba ${Date.now()}`);

    // 1. Le restaurateur voit son essai Premium et les prix en franc CFA.
    const contexte = await browser.newContext();
    const restaurateur = await contexte.newPage();
    await seConnecter(restaurateur, proprietaire);
    await expect(restaurateur).toHaveURL(new RegExp(`/app/${restaurant.slug}/tableau-de-bord$`));
    await expect(restaurateur.getByText("Essai gratuit jusqu'au")).toBeVisible();
    await restaurateur.getByRole("link", { name: "Voir mon abonnement" }).click();
    await expect(restaurateur.getByRole("heading", { name: "Formule Premium" })).toBeVisible();
    await expect(restaurateur.getByText(/65\s530\sFCFA/)).toBeVisible();

    // 2. Le Super Admin publie son numéro Wave et enregistre un paiement reçu.
    await connecterSuperAdmin(page);
    await page.goto("/admin/parametres");
    await page.getByLabel("Numéro Wave").fill("+225 07 00 00 00 00");
    await page.getByRole("button", { name: "Enregistrer les coordonnées" }).click();
    await expect(page.getByText("Coordonnées de paiement enregistrées.")).toBeVisible();

    await page.goto(`/admin/restaurants/${restaurant.id}`);
    await expect(page.getByLabel("Montant reçu")).toHaveValue("65 530");
    await page.getByLabel("Moyen de paiement").selectOption("wave");
    await page.getByLabel("Référence de la transaction").fill("WAVE-2026-001");
    await page.getByRole("button", { name: "Enregistrer le paiement" }).click();
    await expect(page.getByText("Paiement enregistré : l'abonnement est prolongé.")).toBeVisible();

    await restaurateur.reload();
    await expect(restaurateur.getByText("+225 07 00 00 00 00")).toBeVisible();
    await expect(restaurateur.getByRole("cell", { name: "Wave" })).toBeVisible();

    // 3. Suspension : motif obligatoire, l'espace se bloque et « Fermer » ramène à la connexion.
    await page.getByLabel("Action", { exact: true }).selectOption("suspendu");
    await page.getByRole("button", { name: "Changer le statut" }).click();
    await expect(page.getByText("Indiquez le motif.").first()).toBeVisible();
    await page.getByLabel("Motif", { exact: true }).fill("Contrôle du compte");
    await page.getByRole("button", { name: "Changer le statut" }).click();
    await expect(page.getByText("Statut du restaurant modifié.")).toBeVisible();

    // Les sessions de l'équipe sont fermées (R3.1) ; à la reconnexion, la fenêtre bloquante s'affiche.
    await restaurateur.goto(`/app/${restaurant.slug}/tableau-de-bord`);
    await expect(restaurateur).toHaveURL(/\/connexion/);
    await seConnecter(restaurateur, proprietaire);
    await expect(restaurateur).toHaveURL(new RegExp(`/app/${restaurant.slug}$`));
    await expect(
      restaurateur.getByRole("heading", { name: "Service temporairement suspendu" }),
    ).toBeVisible();
    await expect(restaurateur.getByText("Motif : Contrôle du compte")).toBeVisible();
    await restaurateur.getByRole("button", { name: "Fermer" }).click();
    await expect(restaurateur).toHaveURL(/\/connexion/);

    // 4. Réactivation : le restaurateur retrouve son espace.
    await page.getByLabel("Action", { exact: true }).selectOption("actif");
    await page.getByRole("button", { name: "Changer le statut" }).click();
    await expect(page.getByText("Statut du restaurant modifié.")).toBeVisible();
    await seConnecter(restaurateur, proprietaire);
    await expect(restaurateur).toHaveURL(new RegExp(`/app/${restaurant.slug}/tableau-de-bord$`));
    await expect(restaurateur.getByText("Payée jusqu'au")).toBeVisible();
    await contexte.close();
  });
});
