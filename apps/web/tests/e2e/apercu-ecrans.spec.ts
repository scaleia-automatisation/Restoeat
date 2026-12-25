import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  clientConnecte,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("aperçu des écrans", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("chaque écran montre son aperçu, à jour et en lecture seule", async ({ page }) => {
    test.setTimeout(120_000);
    const proprietaire = await creerCompteConfirme("apercu", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Aperçu ${Date.now()}`);
    const admin = clientAdmin();
    const { data: ecrans, error } = await admin
      .from("ecrans")
      .insert([
        { restaurant_id: restaurant.id, nom: "Cuisine", type: "toutes_commandes" },
        { restaurant_id: restaurant.id, nom: "Comptoir", type: "comptoir" },
        { restaurant_id: restaurant.id, nom: "Salle", type: "statut_client" },
      ])
      .select("id, nom");
    expect(error).toBeNull();
    const { data: produit } = await admin
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Burger maison", prix: 3000 })
      .select("id")
      .single();
    await admin
      .from("modes_commande")
      .update({ actif: true })
      .eq("restaurant_id", restaurant.id)
      .eq("mode", "sur_place");
    const caisse = await clientConnecte(proprietaire);
    const commander = async (prenom: string) => {
      const { error: erreur } = await caisse.rpc("creer_commande", {
        restaurant: restaurant.id,
        contenu: {
          cle: `apercu-${prenom}-${Date.now()}`,
          mode: "sur_place",
          client: { prenom },
          lignes: [{ produit_id: produit!.id, quantite: 1 }],
        },
      });
      expect(erreur).toBeNull();
    };
    await commander("Awa");

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));

    // 1. Le bandeau des trois types d'écran ouvre l'aperçu de cet écran.
    for (const { id, nom } of ecrans!) {
      await page.goto(`/ecran/${id}`);
      await page.getByRole("button", { name: `Aperçu de l'écran ${nom}` }).click();
      const fenetre = page.getByRole("dialog", { name: `Aperçu : ${nom}` });
      const apercu = fenetre.frameLocator("iframe");
      await expect(apercu.getByText("Awa").first()).toBeVisible();
      // Comme sur l'appareil : ni sortie, ni aperçu dans l'aperçu, et rien d'utilisable.
      await expect(apercu.getByText("Retour", { exact: true })).toHaveCount(0);
      await expect(apercu.getByText("Aperçu", { exact: true })).toHaveCount(0);
      await expect(apercu.locator("button:not([inert] button)")).toHaveCount(0);
      // L'écran entier tient dans la fenêtre.
      const cadre = (await fenetre.locator("iframe").boundingBox())!;
      const zone = (await fenetre.boundingBox())!;
      expect(cadre.width).toBeGreaterThan(200);
      expect(cadre.x + cadre.width).toBeLessThanOrEqual(zone.x + zone.width);
      expect(cadre.y + cadre.height).toBeLessThanOrEqual(zone.y + zone.height);

      if (nom === "Cuisine") {
        // Toucher la croix d'une commande dans l'aperçu ne propose pas de la supprimer.
        const croix = apercu.getByRole("button", { name: /^Supprimer la commande/ }).first();
        await croix.click({ force: true });
        await expect(apercu.locator("dialog[open]")).toHaveCount(0);
        await commander("Kofi");
        await expect(apercu.getByText("Kofi").first()).toBeVisible({ timeout: 20_000 });
      }
      await fenetre.getByRole("button", { name: "Fermer" }).click();
      await expect(fenetre).toBeHidden();
    }

    // 2. « Réglages des écrans » : un aperçu par écran, sans l'ouvrir.
    await page.goto(`/app/${restaurant.slug}/ecrans`);
    await page.getByRole("button", { name: "Aperçu de l'écran Salle" }).click();
    const salle = page.getByRole("dialog", { name: "Aperçu : Salle" });
    await expect(salle.frameLocator("iframe").getByText("En préparation")).toBeVisible();
    await salle.getByRole("button", { name: "Fermer" }).click();

    // 3. La borne : aperçu dès que les clients peuvent commander.
    const borne = page.getByRole("button", { name: "Aperçu de l'écran Borne de commande" });
    await expect(page.getByText("L'aperçu sera disponible quand")).toBeVisible();
    await expect(borne).toHaveCount(0);
    await admin
      .from("restaurants")
      .update({ presence_marketplace: "commande" })
      .eq("id", restaurant.id);
    await admin
      .from("modes_commande")
      .update({ actif: true })
      .eq("restaurant_id", restaurant.id)
      .eq("mode", "click_collect");
    await page.reload();
    await borne.click();
    const contenuBorne = page
      .getByRole("dialog", { name: "Aperçu : Borne de commande" })
      .frameLocator("iframe");
    await expect(contenuBorne.getByText("Burger maison").first()).toBeVisible();
    await contenuBorne
      .getByRole("button", { name: "Ajouter Burger maison" })
      .click({ force: true });
    await expect(contenuBorne.getByText("Touchez un produit pour l'ajouter")).toBeVisible();
  });

  test("seules les pages d'aperçu s'affichent dans un cadre, et l'aperçu exige un compte", async ({
    request,
  }) => {
    const chemin = "/ecran/00000000-0000-4000-8000-000000000000";
    const entete = async (adresse: string) =>
      (await request.get(adresse, { maxRedirects: 0 })).headers()["x-frame-options"];
    expect(await entete(chemin)).toBe("DENY");
    expect(await entete(`${chemin}/apercu`)).toBe("SAMEORIGIN");
    const reponse = await request.get(`${chemin}/apercu`);
    expect(reponse.url()).toContain("/connexion");
  });
});
