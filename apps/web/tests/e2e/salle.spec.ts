import { expect, test } from "@playwright/test";
import {
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("moyens de paiement, modes de commande, tables et chevalets", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("réglages de vente et salle", async ({ page }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(90_000);

    const proprietaire = await creerCompteConfirme("salle", "Fatou");
    const restaurant = await creerRestaurantPour(proprietaire, `Dibiterie ${Date.now()}`);
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));

    // 1. Moyens de paiement : renommer, désactiver, ajouter, réordonner.
    await page.goto(`/app/${restaurant.slug}/parametres`);
    const liste = page.getByRole("list", { name: "Moyens de paiement" });
    await expect(liste.getByRole("form")).toHaveCount(6);
    const cheque = page.getByRole("form", { name: "Moyen Chèque" });
    await expect(cheque.getByLabel("Actif")).not.toBeChecked();
    const carte = page.getByRole("form", { name: "Moyen Carte bancaire" });
    await carte.getByLabel("Nom", { exact: true }).fill("Carte");
    await carte.getByLabel("Actif").uncheck();
    await carte.getByRole("button", { name: "Enregistrer" }).click();
    const carteRenommee = page.getByRole("form", { name: "Moyen Carte" });
    await expect(carteRenommee.getByLabel("Actif")).not.toBeChecked();

    const nouveau = page.getByRole("form", { name: "Nouveau moyen de paiement" });
    await nouveau.getByLabel("Autre moyen").fill("Free Money");
    await nouveau.getByRole("button", { name: "Ajouter le moyen" }).click();
    await expect(page.getByRole("form", { name: "Moyen Free Money" })).toBeVisible();
    await page.getByRole("button", { name: "Monter Free Money" }).click();
    await expect(
      liste.getByRole("listitem").nth(5).getByRole("form", { name: "Moyen Free Money" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Supprimer Free Money" }).click();
    await expect(page.getByRole("form", { name: "Moyen Free Money" })).toHaveCount(0);

    // 2. Click & collect activé avec un délai de 20 minutes.
    const clickCollect = page.getByRole("form", { name: "Réglages Click & collect" });
    await clickCollect.getByLabel("Actif").check();
    await clickCollect.getByLabel("Délai minimum (min)").fill("20");
    await clickCollect.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Mode de commande enregistré.")).toBeVisible();
    await page.reload();
    const apres = page.getByRole("form", { name: "Réglages Click & collect" });
    await expect(apres.getByLabel("Actif")).toBeChecked();
    await expect(apres.getByLabel("Délai minimum (min)")).toHaveValue("20");

    // 3. Tables : ajout, nom en double refusé, plan des tables.
    await page.getByRole("link", { name: "Tables et chevalets" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}/tables`));
    const table = page.getByRole("form", { name: "Nouvelle table" });
    await table.getByLabel("Nom de la table").fill("T1");
    await table.getByLabel("Places").fill("6");
    await table.getByLabel("Zone (facultatif)").fill("Terrasse");
    await table.getByRole("button", { name: "Ajouter la table" }).click();
    await expect(page.getByText("Table « T1 » ajoutée.")).toBeVisible();
    await table.getByLabel("Nom de la table").fill("t1");
    await table.getByRole("button", { name: "Ajouter la table" }).click();
    await expect(page.getByText("Une table porte déjà ce nom.")).toBeVisible();
    const planTables = page.getByRole("list", { name: "Plan des tables" });
    await expect(planTables).toContainText("T1");
    await expect(planTables).toContainText("6 places · Terrasse");
    await expect(planTables).toContainText("Libre");

    // 4. Chevalets 1 à 3, puis désactivation du 2.
    const chevalets = page.getByRole("form", { name: "Nouveaux chevalets" });
    await chevalets.getByLabel("Du numéro").fill("1");
    await chevalets.getByLabel("Au numéro").fill("3");
    await chevalets.getByRole("button", { name: "Ajouter les chevalets" }).click();
    await expect(page.getByText("3 chevalets ajoutés.")).toBeVisible();
    await page.getByRole("button", { name: "Désactiver le chevalet 2" }).click();
    await expect(page.getByRole("button", { name: "Activer le chevalet 2" })).toBeVisible();

    // 5. Choix de la table à la prise de commande.
    const choix = page.getByRole("form", { name: "Choix à la prise de commande" });
    await choix.getByLabel("Demander la table").check();
    await choix.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Réglage enregistré.")).toBeVisible();
  });
});
