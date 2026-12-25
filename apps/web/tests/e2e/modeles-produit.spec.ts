import { expect, test, type Page } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

/** Restaurant avec un burger entièrement configuré et un wrap qui a déjà une étape. */
async function preparer(page: Page) {
  const proprietaire = await creerCompteConfirme("modeles", "Awa");
  const restaurant = await creerRestaurantPour(proprietaire, `Modèles ${Date.now()}`);
  const admin = clientAdmin();
  const ajouter = async (table: string, lignes: Record<string, unknown>[]) => {
    const { data, error } = await admin
      .from(table)
      .insert(lignes.map((ligne) => ({ restaurant_id: restaurant.id, ...ligne })))
      .select();
    expect(error).toBeNull();
    return data as Record<string, string>[];
  };
  const { data: burgers } = await admin
    .from("categories")
    .select("id")
    .eq("restaurant_id", restaurant.id)
    .eq("nom", "Burgers")
    .single();
  const [burger, wrap] = await ajouter("produits", [
    {
      nom: "Burger maison",
      prix: 3000,
      categorie_id: burgers!.id,
      temps_preparation_minutes: 10,
    },
    { nom: "Wrap poulet", prix: 2500, categorie_id: null, temps_preparation_minutes: null },
  ]);
  const [grill] = await ajouter("postes_preparation", [{ nom: "Grill" }]);
  await ajouter("produits_postes", [{ produit_id: burger!.id, poste_id: grill!.id }]);
  const [pain, bacon] = await ajouter("ingredients", [{ nom: "Pain noir" }, { nom: "Bacon" }]);
  const [viandes] = await ajouter("groupes_articles", [{ nom: "Viandes" }]);
  const [etapePain, etapeViande] = await ajouter("etapes_composition", [
    { produit_id: burger!.id, type: "composition", titre: "Pain", position: 1 },
    { produit_id: burger!.id, type: "composition", titre: "Viande", position: 2 },
    { produit_id: wrap!.id, type: "composition", titre: "Ancienne étape", position: 1 },
  ]);
  await ajouter("choix_composition", [
    { etape_id: etapePain!.id, nom: "Pain noir", ingredient_id: pain!.id, groupe_id: null },
    { etape_id: etapeViande!.id, nom: "Bacon", ingredient_id: bacon!.id, groupe_id: viandes!.id },
  ]);
  await seConnecter(page, proprietaire);
  await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
  const catalogue = `/app/${restaurant.slug}/catalogue`;
  return {
    catalogue,
    burger: `${catalogue}/produits/${burger!.id}`,
    wrap: `${catalogue}/produits/${wrap!.id}`,
  };
}

test.describe("modèles de produit", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("enregistrer un modèle, l'importer dans un autre produit, le renommer et le supprimer", async ({
    page,
  }, infos) => {
    test.skip(infos.project.name === "tablette", "Parcours testé sur ordinateur et mobile");
    test.setTimeout(90_000);
    const chemins = await preparer(page);

    // 1. Le nom du produit est proposé comme nom du modèle.
    await page.goto(chemins.burger);
    const enregistrer = page.getByRole("dialog", { name: "Enregistrer comme modèle" });
    await page.getByRole("button", { name: "Enregistrer comme modèle" }).click();
    await expect(enregistrer.getByLabel("Nom du modèle")).toHaveValue("Burger maison");
    await expect(enregistrer).toContainText("2 étapes · 1 poste de préparation");
    await enregistrer.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Modèle « Burger maison » enregistré.")).toBeVisible();

    // 2. Le même nom propose de remplacer le modèle.
    await page.getByRole("button", { name: "Enregistrer comme modèle" }).click();
    await enregistrer.getByRole("button", { name: "Enregistrer" }).click();
    await expect(enregistrer).toContainText("existe déjà");
    await enregistrer.getByRole("button", { name: "Remplacer ce modèle" }).click();
    await expect(enregistrer).toHaveCount(0);

    // 3. Import dans le wrap : prévenu avant, tout est remplacé, sauf le nom et le prix.
    await page.goto(chemins.wrap);
    await page.getByRole("button", { name: "Importer un modèle" }).click();
    const importer = page.getByRole("dialog", { name: "Importer un modèle" });
    await expect(importer.getByRole("button", { name: "Importer" })).toBeDisabled();
    await importer.getByRole("radio", { name: "Burger maison" }).check();
    await expect(importer).toContainText("ce que ce produit a déjà : 1 étape");
    await importer.getByRole("button", { name: "Remplacer et importer" }).click();
    await expect(page.getByText("Modèle importé")).toBeVisible();
    await expect(importer).toHaveCount(0);
    await expect(page.getByRole("listitem", { name: "Étape 1 : Pain" })).toBeVisible();
    const viande = page.getByRole("listitem", { name: "Étape 2 : Viande" });
    await expect(viande.getByLabel("Prix de base de Bacon")).toBeVisible();
    await expect(viande.getByText("Viandes").first()).toBeVisible();
    await expect(page.getByRole("listitem", { name: /Ancienne étape/ })).toHaveCount(0);
    await expect(
      page
        .getByRole("form", { name: "Postes du produit" })
        .getByRole("checkbox", { name: "Grill" }),
    ).toBeChecked();
    const produit = page.getByRole("form", { name: "Produit" });
    await expect(produit.getByLabel("Nom du produit")).toHaveValue("Wrap poulet");
    await expect(produit.getByLabel(/^Prix/)).toHaveValue(/2.?500/);
    await expect(produit.getByLabel("Catégorie").locator("option:checked")).toHaveText("Burgers");

    // 4. Onglet « Mes modèles » : origine, renommer, supprimer.
    await page.goto(chemins.catalogue);
    await page.getByRole("link", { name: "Mes modèles", exact: true }).click();
    const liste = page.getByRole("list", { name: "Mes modèles" });
    await expect(liste.getByRole("listitem")).toHaveCount(1);
    await expect(liste).toContainText("Étapes : Pain, Viande");
    await expect(liste.getByRole("link", { name: "Burger maison" })).toBeVisible();
    await liste.getByRole("button", { name: "Renommer Burger maison" }).click();
    const renommer = page.getByRole("dialog", { name: "Renommer le modèle" });
    await renommer.getByLabel("Nom du modèle").fill("Base burger");
    await renommer.getByRole("button", { name: "Enregistrer" }).click();
    await expect(liste.getByRole("heading", { name: "Base burger" })).toBeVisible();
    await liste.getByRole("button", { name: "Supprimer Base burger" }).click();
    await page
      .getByRole("dialog", { name: "Supprimer ce modèle ?" })
      .getByRole("button", { name: "Supprimer" })
      .click();
    await expect(page.getByText("Aucun modèle pour le moment.")).toBeVisible();

    // 5. Le wrap garde sa configuration.
    await page.goto(chemins.wrap);
    await expect(page.getByRole("listitem", { name: "Étape 1 : Pain" })).toBeVisible();
  });
});
