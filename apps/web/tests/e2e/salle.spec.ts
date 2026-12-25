import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  clientConnecte,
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

    // 2. À emporter activé avec un délai de 20 minutes.
    const emporter = page.getByRole("form", { name: "Réglages À emporter" });
    await emporter.getByLabel("Actif").check();
    await emporter.getByLabel("Délai minimum").selectOption("20");
    // Caisse et en ligne pas encore alignées : un bouton, puis le réglage devient automatique.
    await emporter.getByRole("button", { name: "Enregistrer" }).click();
    await expect(emporter.getByText("Vos changements s'enregistrent tout seuls.")).toBeVisible();
    await emporter.getByLabel("Délai minimum").selectOption("25");
    await expect(emporter.getByText("Enregistré.")).toBeVisible();
    await page.reload();
    const apres = page.getByRole("form", { name: "Réglages À emporter" });
    await expect(apres.getByLabel("Actif")).toBeChecked();
    await expect(apres.getByLabel("Délai minimum")).toHaveValue("25");

    // 3. Tables : ajout, nom en double refusé, plan des tables.
    await page.getByRole("link", { name: "Tables et chevalets" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}/tables`));
    const table = page.getByRole("form", { name: "Nouvelle table" });
    await table.getByLabel("Nom de la table").fill("T1");
    await table.getByLabel("Places").selectOption("6");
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
    await expect(choix.getByText("Enregistré.")).toBeVisible();
  });

  test("libérer une table occupée", async ({ page }, infos) => {
    test.skip(infos.project.name === "tablette", "Testé sur ordinateur et mobile");
    test.setTimeout(90_000);

    const proprietaire = await creerCompteConfirme("liberer", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Maquis ${Date.now()}`);
    const admin = clientAdmin();
    const { data: table } = await admin
      .from("tables_restaurant")
      .insert({ restaurant_id: restaurant.id, nom: "T1", places: 4 })
      .select("id")
      .single();
    const { data: produit } = await admin
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Attiéké poisson", prix: 2500 })
      .select("id")
      .single();
    const commander = async () => {
      const caisse = await clientConnecte(proprietaire);
      const { data, error } = await caisse.rpc("creer_commande", {
        restaurant: restaurant.id,
        contenu: {
          cle: `liberer-${Date.now()}`,
          mode: "sur_place",
          table_id: table!.id,
          lignes: [{ produit_id: produit!.id, quantite: 1 }],
        },
      });
      expect(error).toBeNull();
      return (data as { id: string }[])[0]!.id;
    };
    const commande = await commander();

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/tables`);
    const plan = page.getByRole("list", { name: "Plan des tables" });
    await expect(plan).toContainText("Occupée");

    // Annuler ne change rien.
    await plan.getByRole("button", { name: "Libérer la table T1" }).click();
    const fenetre = page.getByRole("dialog", { name: "Libérer la table T1 ?" });
    await expect(fenetre).toContainText("Non payée");
    await fenetre.getByRole("button", { name: "Annuler" }).click();
    await expect(fenetre).toHaveCount(0);
    await expect(plan).toContainText("Occupée");

    // Une commande en attente doit d'abord être traitée.
    await admin.from("commandes").update({ statut: "en_attente" }).eq("id", commande);
    await page.reload();
    await plan.getByRole("button", { name: "Libérer la table T1" }).click();
    await expect(fenetre.getByRole("button", { name: "Libérer la table" })).toBeDisabled();
    await fenetre.getByRole("button", { name: "Annuler" }).click();
    await admin.from("commandes").update({ statut: "nouvelle" }).eq("id", commande);
    await page.reload();

    await plan.getByRole("button", { name: "Libérer la table T1" }).click();
    await fenetre.getByRole("button", { name: "Libérer la table" }).click();
    await expect(fenetre).toHaveCount(0);
    await expect(plan).toContainText("Libre");
    await expect(plan.getByRole("button")).toHaveCount(0);
    const { data: apres } = await admin
      .from("commandes")
      .select("statut, statut_paiement, table_id")
      .eq("id", commande)
      .single();
    expect(apres).toEqual({
      statut: "servie",
      statut_paiement: "non_payee",
      table_id: table!.id,
    });

    // Libération automatique (R13.7) : la table se libère dès que la commande est payée.
    await page.goto(`/app/${restaurant.slug}/parametres`);
    const reglage = page.getByRole("form", { name: "Libération automatique de la table" });
    await expect(reglage.getByRole("checkbox")).not.toBeChecked();
    await reglage.getByRole("checkbox").check();
    await expect(reglage.getByText("Enregistré.")).toBeVisible();
    await page.reload();
    await expect(reglage.getByRole("checkbox")).toBeChecked();

    const suivante = await commander();
    await page.goto(`/app/${restaurant.slug}/tables`);
    await expect(plan).toContainText("Occupée");
    const { data: moyen } = await admin
      .from("moyens_paiement")
      .select("id")
      .eq("restaurant_id", restaurant.id)
      .eq("code", "wave")
      .single();
    const caisse = await clientConnecte(proprietaire);
    const { error } = await caisse.rpc("enregistrer_encaissement", {
      commande: suivante,
      moyen: moyen!.id,
      montant: 2500,
      cle: `paiement-${Date.now()}`,
    });
    expect(error).toBeNull();
    await page.reload();
    await expect(plan).toContainText("Libre");
  });
});
