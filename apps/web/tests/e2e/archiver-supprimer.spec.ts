import { expect, test, type Page } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

/** Burger proposé dans un menu, dessert simple, et deux articles dans un groupe et une étape. */
async function preparer(page: Page) {
  const proprietaire = await creerCompteConfirme("archives", "Awa");
  const restaurant = await creerRestaurantPour(proprietaire, `Archives ${Date.now()}`);
  const admin = clientAdmin();
  const ajouter = async (table: string, lignes: Record<string, unknown>[]) => {
    const { data, error } = await admin
      .from(table)
      .insert(lignes.map((ligne) => ({ restaurant_id: restaurant.id, ...ligne })))
      .select();
    expect(error).toBeNull();
    return data as Record<string, string>[];
  };
  const [burger, menu] = await ajouter("produits", [
    { nom: "Burger maison", prix: 3000 },
    { nom: "Menu midi", prix: 4500 },
    { nom: "Tarte coco", prix: 1500 },
  ]);
  const [bacon, salade] = await ajouter("ingredients", [{ nom: "Bacon" }, { nom: "Salade" }]);
  const [garnitures] = await ajouter("groupes_articles", [{ nom: "Garnitures" }]);
  await ajouter("articles_groupes", [
    { groupe_id: garnitures!.id, ingredient_id: bacon!.id },
    { groupe_id: garnitures!.id, ingredient_id: salade!.id },
  ]);
  const [etapeMenu, etapeBurger] = await ajouter("etapes_composition", [
    { produit_id: menu!.id, type: "composition", titre: "Plat", position: 1 },
    { produit_id: burger!.id, type: "composition", titre: "Garniture", position: 1 },
  ]);
  await ajouter("choix_composition", [
    { etape_id: etapeMenu!.id, nom: "Burger maison", produit_lie_id: burger!.id },
  ]);
  await ajouter("choix_composition", [
    { etape_id: etapeBurger!.id, nom: "Bacon", ingredient_id: bacon!.id, prix_supplement: 300 },
    { etape_id: etapeBurger!.id, nom: "Salade", ingredient_id: salade!.id, prix_supplement: 0 },
  ]);
  await seConnecter(page, proprietaire);
  await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
  const catalogue = `/app/${restaurant.slug}/catalogue`;
  return { catalogue, burger: `${catalogue}/produits/${burger!.id}` };
}

test.describe("archiver et supprimer", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("un produit : confirmation, refus expliqué, suppression depuis les archives", async ({
    page,
  }, infos) => {
    test.skip(infos.project.name === "tablette", "Parcours testé sur ordinateur et mobile");
    test.setTimeout(90_000);
    const { catalogue, burger } = await preparer(page);
    const confirmation = page.getByRole("dialog", {
      name: "Supprimer définitivement ce produit ?",
    });

    // 1. Annuler ne supprime rien ; confirmer efface le produit, même des archives.
    await page.goto(catalogue);
    await page.getByRole("button", { name: "Supprimer Tarte coco" }).click();
    await expect(confirmation).toContainText("C'est définitif");
    await confirmation.getByRole("button", { name: "Annuler" }).click();
    await expect(page.getByRole("link", { name: "Tarte coco" })).toBeVisible();
    await page.getByRole("button", { name: "Supprimer Tarte coco" }).click();
    await confirmation.getByRole("button", { name: "Supprimer" }).click();
    await expect(page.getByText("Produit supprimé définitivement.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Tarte coco" })).toHaveCount(0);

    // 2. Un produit proposé dans un menu est gardé : la fenêtre le dit et propose d'archiver.
    await page.goto(burger);
    await page.getByRole("button", { name: "Supprimer Burger maison" }).click();
    await confirmation.getByRole("button", { name: "Supprimer" }).click();
    await expect(confirmation).toContainText("Ce produit est proposé dans « Menu midi »");
    await confirmation.getByRole("button", { name: "Archiver à la place" }).click();
    await expect(page.getByText("Produit archivé")).toBeVisible();

    // 3. Le menu supprimé, le burger archivé s'efface depuis l'onglet « Archivés ».
    await page.getByRole("button", { name: "Supprimer Menu midi" }).click();
    await confirmation.getByRole("button", { name: "Supprimer" }).click();
    await expect(page.getByText("Produit supprimé définitivement.")).toBeVisible();
    await page.getByRole("link", { name: "Archivés", exact: true }).click();
    const archives = page.getByRole("region", { name: "Produits archivés" });
    await archives.getByRole("button", { name: "Supprimer Burger maison" }).click();
    await confirmation.getByRole("button", { name: "Supprimer" }).click();
    await expect(page.getByText("Produit supprimé définitivement.")).toBeVisible();
    await expect(archives.getByText("Aucun produit archivé.")).toBeVisible();
  });

  test("un article : archiver, restaurer partout, supprimer", async ({ page }, infos) => {
    test.skip(infos.project.name === "tablette", "Parcours testé sur ordinateur et mobile");
    test.setTimeout(90_000);
    const { catalogue, burger } = await preparer(page);
    const articles = page.getByRole("list", { name: "Liste des articles" });
    const etape = page.getByRole("listitem", { name: "Étape 1 : Garniture" });

    // 1. Archiver : l'article quitte la liste, son groupe et son étape.
    await page.goto(`${catalogue}/articles`);
    await articles.getByRole("button", { name: "Archiver l'article Bacon" }).click();
    await page
      .getByRole("dialog", { name: "Archiver cet article ?" })
      .getByRole("button", { name: "Archiver" })
      .click();
    await expect(page.getByText("Article archivé.")).toBeVisible();
    await expect(articles.getByRole("listitem")).toHaveCount(1);
    await page.goto(burger);
    await expect(etape.getByLabel("Prix de base de Salade")).toBeVisible();
    await expect(etape.getByLabel("Prix de base de Bacon")).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Groupes" }).getByText("Bacon", { exact: true }),
    ).toHaveCount(0);

    // 2. Restaurer : il retrouve son étape et son prix.
    await page.goto(`${catalogue}/archives`);
    const archives = page.getByRole("region", { name: "Articles archivés" });
    await archives.getByRole("button", { name: "Restaurer l'article Bacon" }).click();
    await expect(page.getByText("Article restauré")).toBeVisible();
    await expect(archives.getByText("Aucun article archivé.")).toBeVisible();
    await page.goto(burger);
    await expect(etape.getByLabel("Prix de base de Bacon")).toHaveValue(/^300/);

    // 3. Supprimer, depuis la liste puis depuis les archives.
    const suppression = page.getByRole("dialog", {
      name: "Supprimer définitivement cet article ?",
    });
    await page.goto(`${catalogue}/articles`);
    await articles.getByRole("button", { name: "Supprimer l'article Salade" }).click();
    await suppression.getByRole("button", { name: "Supprimer" }).click();
    await expect(page.getByText("Article supprimé.")).toBeVisible();
    await articles.getByRole("button", { name: "Archiver l'article Bacon" }).click();
    await page
      .getByRole("dialog", { name: "Archiver cet article ?" })
      .getByRole("button", { name: "Archiver" })
      .click();
    await expect(page.getByText("Aucun article pour l'instant.")).toBeVisible();
    await page.goto(`${catalogue}/archives`);
    await archives.getByRole("button", { name: "Supprimer l'article Bacon" }).click();
    await suppression.getByRole("button", { name: "Supprimer" }).click();
    await expect(page.getByText("Article supprimé définitivement.")).toBeVisible();
    await expect(archives.getByText("Aucun article archivé.")).toBeVisible();
  });
});
