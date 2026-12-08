import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("compositions", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("étapes, suppléments, variante, ingrédient, modèle et duplication", async ({
    page,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(90_000);

    const proprietaire = await creerCompteConfirme("burger", "Ousmane");
    const restaurant = await creerRestaurantPour(proprietaire, `Burger ${Date.now()}`);
    const { data: produit, error } = await clientAdmin()
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Burger maison", prix: 3000 })
      .select("id")
      .single();
    expect(error).toBeNull();
    await clientAdmin()
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Bissap", prix: 500 });

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/catalogue/produits/${produit!.id}`);

    // 1. Étape obligatoire « Pain » avec un choix.
    const nouvelleEtape = page.getByRole("form", { name: "Nouvelle étape" });
    await nouvelleEtape.getByLabel("Titre de l'étape").fill("Pain");
    await nouvelleEtape.getByLabel("Obligatoire").check();
    await nouvelleEtape.getByLabel("Maximum").fill("1");
    await nouvelleEtape.getByRole("button", { name: "Ajouter l'étape" }).click();
    await expect(page.getByText("Étape « Pain » ajoutée.")).toBeVisible();
    const choixPain = page.getByRole("form", { name: "Nouveau choix pour Pain" });
    await choixPain.getByLabel("Choix").fill("Brioche");
    await choixPain.getByRole("button", { name: "Ajouter le choix" }).click();
    await expect(
      page.getByRole("list", { name: "Choix de Pain" }).getByText("Brioche"),
    ).toBeVisible();

    // 2. Suppléments payants avec quantité, et boisson du menu (produit lié).
    await nouvelleEtape.getByLabel("Titre de l'étape").fill("Suppléments");
    await nouvelleEtape.getByLabel("Type").selectOption("supplements");
    await nouvelleEtape.getByRole("button", { name: "Ajouter l'étape" }).click();
    await expect(page.getByText("Étape « Suppléments » ajoutée.")).toBeVisible();
    const choixSup = page.getByRole("form", { name: "Nouveau choix pour Suppléments" });
    await choixSup.getByLabel("Choix").fill("Bacon");
    await choixSup.getByLabel("Supplément (FCFA)").fill("300");
    await choixSup.getByLabel("Quantité max.").fill("3");
    await choixSup.getByRole("button", { name: "Ajouter le choix" }).click();
    const listeSup = page.getByRole("list", { name: "Choix de Suppléments" });
    await expect(listeSup.getByText("Bacon (× 3 max.)")).toBeVisible();
    await expect(listeSup.getByText(/\+ 300\sFCFA/)).toBeVisible();
    await choixSup.getByLabel("Choix").fill("Boisson");
    await choixSup.getByLabel("Produit du menu").selectOption({ label: "Bissap" });
    await choixSup.getByRole("button", { name: "Ajouter le choix" }).click();
    await expect(listeSup.getByText("Boisson → Bissap")).toBeVisible();

    // 3. Variante et ingrédient.
    const variante = page.getByRole("form", { name: "Nouvelle variante" });
    await variante.getByLabel("Variante").fill("Double");
    await variante.getByLabel("Prix (FCFA)").fill("4 200");
    await variante.getByRole("button", { name: "Ajouter la variante" }).click();
    await expect(page.getByText("Variante « Double » ajoutée.")).toBeVisible();
    const ingredient = page.getByRole("form", { name: "Nouvel ingrédient" });
    await ingredient.getByLabel("Ingrédient").fill("Oignon");
    await ingredient.getByRole("button", { name: "Ajouter l'ingrédient" }).click();
    await expect(page.getByRole("button", { name: "Retirer l'ingrédient Oignon" })).toBeVisible();

    // 4. Modèle puis duplication : la copie reprend tout.
    const modele = page.getByRole("form", { name: "Enregistrer comme modèle" });
    await modele.getByLabel("Nom du modèle").fill("Composition burger");
    await modele.getByRole("button", { name: "Enregistrer comme modèle" }).click();
    await expect(page.getByText("Modèle « Composition burger » enregistré.")).toBeVisible();

    await page.getByRole("button", { name: "Dupliquer", exact: true }).click();
    await expect(page.getByText("Copie créée et désactivée.")).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Choix de Pain" }).getByText("Brioche"),
    ).toBeVisible();
    await expect(page.getByText("Bacon (× 3 max.)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Supprimer la variante Double" })).toBeVisible();
  });
});
