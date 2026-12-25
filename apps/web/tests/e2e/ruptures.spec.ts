import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("ruptures et horaires", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("rupture d'un produit, remise en vente, horaires et fermetures", async ({ page }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(90_000);

    const proprietaire = await creerCompteConfirme("rupture", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Maquis ${Date.now()}`);
    const { data: produit, error } = await clientAdmin()
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Poulet braisé", prix: 3500 })
      .select("id")
      .single();
    expect(error).toBeNull();

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));

    // 1. Rupture d'une heure puis remise en vente.
    await page.goto(`/app/${restaurant.slug}/ruptures`);
    await expect(page.getByText("Rien n'est en rupture.")).toBeVisible();
    const formulaire = page.getByRole("form", { name: "Mettre en rupture" });
    await formulaire.getByRole("button", { name: "Mettre en rupture" }).click();
    await expect(formulaire.getByText("Indiquez la raison.").first()).toBeVisible();
    await formulaire.getByLabel("Ce qui manque").selectOption({ label: "Poulet braisé" });
    await formulaire.getByLabel("Raison").fill("Plus de poulet");
    await formulaire.getByLabel("Durée").selectOption("1h");
    await formulaire.getByRole("button", { name: "Mettre en rupture" }).click();
    const enCours = page.getByRole("list", { name: "Ruptures en cours" });
    await expect(enCours.getByText("Poulet braisé")).toBeVisible();
    await expect(enCours.getByText(/Plus de poulet/)).toBeVisible();
    await page.getByRole("button", { name: "Remettre en vente Poulet braisé" }).click();
    await expect(page.getByText("Rien n'est en rupture.")).toBeVisible();

    // 2. Horaires : une plage sur place le lundi et le mardi, puis suppression.
    await page.goto(`/app/${restaurant.slug}/horaires`);
    const plage = page.getByRole("form", { name: "Nouvelle plage horaire" });
    await plage.getByLabel("Lundi").check();
    await plage.getByLabel("Mardi").check();
    await plage.getByLabel("De", { exact: true }).fill("18:00");
    await plage.getByLabel("À", { exact: true }).fill("02:00");
    await plage.getByRole("button", { name: "Ajouter la plage" }).click();
    const surPlace = page.getByRole("region", { name: "Horaires Sur place" });
    await expect(surPlace.getByText("18:00 – 02:00")).toHaveCount(2);
    await page.getByRole("button", { name: "Supprimer Lundi 18:00 – 02:00 (Sur place)" }).click();
    await expect(surPlace.getByText("18:00 – 02:00")).toHaveCount(1);

    // 3. Fermeture exceptionnelle et fermeture immédiate des commandes en ligne.
    const fermeture = page.getByRole("form", { name: "Nouvelle fermeture" });
    await fermeture.getByLabel("Type").selectOption("ferie");
    await fermeture.getByLabel("Du", { exact: true }).fill("2030-04-04");
    await fermeture.getByLabel("Au", { exact: true }).fill("2030-04-04");
    await fermeture.getByRole("button", { name: "Ajouter la fermeture" }).click();
    await expect(page.getByRole("list", { name: "Fermetures prévues" })).toContainText(
      "Jour férié",
    );
    await page.getByRole("button", { name: "Fermer 1 heure" }).click();
    await expect(page.getByText(/Commandes en ligne fermées jusqu/)).toBeVisible();
    await page.getByRole("button", { name: "Rouvrir maintenant" }).click();
    await expect(page.getByRole("button", { name: "Fermer 3 heures" })).toBeVisible();

    // 4. Plage de vente sur la fiche produit.
    await page.goto(`/app/${restaurant.slug}/catalogue/produits/${produit!.id}`);
    const vente = page.getByRole("form", { name: "Nouvelle plage de vente" });
    for (const jour of ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"]) {
      await vente.getByLabel(jour).check();
    }
    await vente.getByLabel("De", { exact: true }).fill("07:00");
    await vente.getByLabel("À", { exact: true }).fill("11:00");
    await vente.getByRole("button", { name: "Ajouter la plage de vente" }).click();
    const plages = page.getByRole("list", { name: "Plages de vente" });
    const plageVente = plages.getByRole("form", { name: "Plage 07:00 – 11:00" });
    await expect(plageVente.getByRole("checkbox", { checked: true })).toHaveCount(7);
  });
});
