import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  clientConnecte,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("postes de préparation des articles", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("un article choisi arrive sur l'écran de son poste", async ({ page }, infos) => {
    test.skip(infos.project.name === "tablette", "Vérifié sur ordinateur et mobile");
    test.setTimeout(90_000);

    const proprietaire = await creerCompteConfirme("postes-articles", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Postes ${Date.now()}`);
    const admin = clientAdmin();
    const ajouter = async (table: string, lignes: Record<string, unknown>[]) => {
      const { data, error } = await admin
        .from(table)
        .insert(lignes.map((ligne) => ({ restaurant_id: restaurant.id, ...ligne })))
        .select("id");
      expect(error).toBeNull();
      return data!.map((ligne) => ligne.id as string);
    };
    const [grill, friteuse] = await ajouter("postes_preparation", [
      { nom: "Grill", couleur: "#b91c1c", position: 1 },
      { nom: "Friteuse", couleur: "#1d4ed8", position: 2 },
    ]);
    const [burger] = await ajouter("produits", [{ nom: "Burger maison", prix: 3000 }]);
    await admin
      .from("produits_postes")
      .insert({ restaurant_id: restaurant.id, produit_id: burger, poste_id: grill });
    const [ecranGrill, ecranFriteuse] = await ajouter("ecrans", [
      { nom: "Grill", type: "preparation" },
      { nom: "Friteuse", type: "preparation" },
    ]);
    await ajouter("affectations_ecrans", [
      { ecran_id: ecranGrill, poste_id: grill },
      { ecran_id: ecranFriteuse, poste_id: friteuse },
    ]);

    // 1. Le poste se choisit en créant l'article, comme sur la fiche d'un produit.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/catalogue/articles`);
    const nouveau = page.getByRole("form", { name: "Nouvel article" });
    const creer = async (nom: string, poste?: string) => {
      await nouveau.getByLabel("Nom de l'article").fill(nom);
      if (poste) await nouveau.getByLabel(poste).check();
      await nouveau.getByRole("button", { name: "Créer l'article" }).click();
      await expect(page.getByText(`Article « ${nom} » créé.`)).toBeVisible();
      await expect(nouveau.getByLabel("Friteuse")).not.toBeChecked();
    };
    await creer("Frites", "Friteuse");
    await creer("Pain noir");
    const articles = page.getByRole("list", { name: "Liste des articles" });
    const tuile = (nom: string) => articles.getByRole("listitem").filter({ hasText: nom });
    await expect(tuile("Frites")).toContainText("Friteuse");
    await expect(tuile("Pain noir")).not.toContainText("Friteuse");

    // 2. La fiche retrouve les postes, les change, et la copie les garde.
    const fiche = page.getByRole("form", { name: "Article", exact: true });
    await page.getByRole("button", { name: "Modifier l'article Frites" }).click();
    await expect(fiche.getByLabel("Friteuse")).toBeChecked();
    await fiche.getByLabel("Grill").check();
    await fiche.getByRole("button", { name: "Enregistrer" }).click();
    await expect(fiche).toBeHidden();
    await expect(tuile("Frites")).toContainText("Grill");
    await page.getByRole("button", { name: "Modifier l'article Frites" }).click();
    await fiche.getByLabel("Grill").uncheck();
    await fiche.getByRole("button", { name: "Enregistrer" }).click();
    await expect(fiche).toBeHidden();
    await expect(tuile("Frites")).not.toContainText("Grill");
    await page.getByRole("button", { name: "Dupliquer l'article Frites" }).click();
    await expect(fiche.getByLabel("Friteuse")).toBeChecked();
    await expect(fiche.getByLabel("Grill")).not.toBeChecked();

    // 3. Une commande : 2 burgers avec des frites.
    const { data: enregistres } = await admin
      .from("ingredients")
      .select("id, nom")
      .eq("restaurant_id", restaurant.id);
    const article = (nom: string) => enregistres!.find((ligne) => ligne.nom === nom)!.id;
    const [pain, accompagnement] = await ajouter("etapes_composition", [
      { produit_id: burger, type: "composition", titre: "Pain", choix_max: 1, position: 1 },
      { produit_id: burger, type: "composition", titre: "Avec", choix_max: 1, position: 2 },
    ]);
    const choix = await ajouter("choix_composition", [
      { etape_id: pain, nom: "Pain noir", ingredient_id: article("Pain noir") },
      { etape_id: accompagnement, nom: "Frites", ingredient_id: article("Frites") },
    ]);
    const { error } = await (
      await clientConnecte(proprietaire)
    ).rpc("creer_commande", {
      restaurant: restaurant.id,
      contenu: {
        cle: `postes-${Date.now()}`,
        mode: "sur_place",
        lignes: [
          {
            produit_id: burger,
            quantite: 2,
            options: choix.map((id) => ({ choix_id: id, quantite: 1 })),
          },
        ],
      },
    });
    expect(error).toBeNull();

    // 4. La friteuse voit ce qui la concerne ; le grill garde le burger entier.
    const carte = page.getByRole("listitem", { name: "Commande S1" });
    await page.goto(`/ecran/${ecranGrill}`);
    await expect(carte).toContainText("2 × Burger maison");
    await expect(carte).not.toContainText("À préparer ici");
    await page.goto(`/ecran/${ecranFriteuse}`);
    await expect(carte).toContainText("2 × Burger maison");
    await expect(carte.getByText("À préparer ici").locator("..")).toHaveText(
      "À préparer iciFrites",
    );
    // Le bloc du poste se lit avant le nom du produit.
    await expect(carte).toContainText(/À préparer ici\s*Frites.*Burger maison.*Pain noir/s);
    await carte.getByRole("button", { name: "Frites de Burger maison prêt (commande S1)" }).click();
    const confirmation = page.getByRole("dialog", { name: "Confirmer que ce produit est prêt ?" });
    await expect(confirmation).toContainText("2 × Burger maison pour Frites");
    await confirmation.getByRole("button", { name: "Confirmer" }).click();
    await expect(carte).toContainText("2 / 2 prêt(s)");
    // La commande attend encore le grill.
    await page.goto(`/ecran/${ecranGrill}`);
    await expect(carte).toContainText("0 / 2 prêt(s)");
  });
});
