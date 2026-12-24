import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("regroupement, historique et clôtures", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("paiement groupé, journal, clôture et export", async ({ page }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(120_000);

    const proprietaire = await creerCompteConfirme("cloture", "Ndeye");
    const restaurant = await creerRestaurantPour(proprietaire, `Dibi ${Date.now()}`);
    await clientAdmin()
      .from("produits")
      .insert([
        { restaurant_id: restaurant.id, nom: "Bissap", prix: 500 },
        { restaurant_id: restaurant.id, nom: "Dibi", prix: 3000 },
      ]);

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    const panier = page.getByRole("region", { name: "Panier" });
    for (const [produit, numero] of [
      ["Dibi", "S1"],
      ["Bissap", "S2"],
    ] as const) {
      await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
      await page.getByRole("button", { name: `Ajouter ${produit}` }).click();
      await panier.getByRole("button", { name: "Valider la commande" }).click();
      await expect(panier.getByText(`Commande n° ${numero} enregistrée.`)).toBeVisible();
    }

    // 1. Regroupement des deux commandes et paiement unique.
    await page.goto(`/app/${restaurant.slug}/caisse`);
    await page.getByLabel("Regrouper la commande S1").check();
    await page.getByLabel("Regrouper la commande S2").check();
    await page.getByRole("button", { name: "Regrouper et payer ensemble" }).click();
    await expect(page.getByRole("heading", { name: "Paiement groupé" })).toBeVisible();
    await expect(page.getByTestId("reste-groupe")).toHaveText(/3\s500\sFCFA/);
    const formulaire = page.getByRole("form", { name: "Encaissement groupé" });
    await formulaire.getByLabel("Moyen").selectOption({ label: "Wave" });
    await formulaire.getByRole("button", { name: "Encaisser" }).click();
    await expect(page.getByText("Toutes les commandes du groupe sont payées.")).toBeVisible();
    await expect(page.getByRole("list", { name: "Commandes regroupées" })).not.toContainText(
      "Non payée",
    );

    // Le paiement groupé soldé se corrige : le reste à payer revient sur le groupe.
    await page
      .getByRole("list", { name: "Encaissements du groupe" })
      .getByRole("button", { name: "Modifier" })
      .click();
    const modification = page.getByRole("form", { name: "Modifier l'encaissement Wave" });
    await modification.getByLabel("Nouveau montant").fill("3000");
    await modification.getByRole("button", { name: "Enregistrer la modification" }).click();
    await expect(page.getByTestId("reste-groupe")).toHaveText(/^500\sFCFA$/);
    // Supprimé, il laisse le groupe à son montant initial.
    await page
      .getByRole("list", { name: "Encaissements du groupe" })
      .getByRole("button", { name: "Supprimer" })
      .click();
    await page
      .getByRole("form", { name: "Supprimer l'encaissement Wave" })
      .getByRole("button", { name: "Confirmer la suppression" })
      .click();
    await expect(page.getByTestId("reste-groupe")).toHaveText(/^3\s500\sFCFA$/);

    // 2. Journal des opérations du jour.
    await page.goto(`/app/${restaurant.slug}/caisse/historique`);
    await expect(page.getByRole("table", { name: "Opérations de caisse" })).toContainText("Wave");

    // 3. Clôture de la veille et export.
    await page.goto(`/app/${restaurant.slug}/caisse/clotures`);
    const cloture = page.getByRole("form", { name: "Clôturer une journée" });
    await cloture.getByRole("button", { name: "Clôturer la journée" }).click();
    await expect(page.getByText("Journée clôturée. Les totaux sont figés.")).toBeVisible();
    await expect(page.getByRole("list", { name: "Clôtures" }).getByRole("listitem")).toHaveCount(1);
    await cloture.getByRole("button", { name: "Clôturer la journée" }).click();
    await expect(page.getByText("Cette journée est déjà clôturée")).toBeVisible();

    const reponse = await page.request.get(
      `/app/${restaurant.slug}/caisse/export?du=2020-01-01&au=2100-01-01`,
    );
    expect(reponse.status()).toBe(200);
    const contenu = await reponse.text();
    expect(contenu).toContain("Séquence");
    expect(contenu).toContain("Wave");
  });
});
