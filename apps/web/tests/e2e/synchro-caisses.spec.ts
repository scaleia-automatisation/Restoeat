import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  clientConnecte,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("caisses et écrans synchronisés", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("une commande prise et payée sur une caisse se met à jour partout", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Même code sur toutes les tailles d'écran");
    test.setTimeout(120_000);
    const proprietaire = await creerCompteConfirme("synchro", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Synchro ${Date.now()}`);
    const admin = clientAdmin();
    await admin
      .from("restaurants")
      .update({ fuseau_horaire: "Europe/Paris" })
      .eq("id", restaurant.id);
    const { data: produit } = await admin
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Burger", prix: 3000 })
      .select("id")
      .single();
    const { data: ecrans } = await admin
      .from("ecrans")
      .insert([
        { restaurant_id: restaurant.id, nom: "Cuisine", type: "toutes_commandes" },
        { restaurant_id: restaurant.id, nom: "Comptoir", type: "comptoir" },
      ])
      .select("id, nom");
    const idEcran = (nom: string) => ecrans!.find((ecran) => ecran.nom === nom)!.id;

    // Caisse 2, cuisine et comptoir restent ouverts : jamais rechargés à la main.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/commandes`);
    await expect(page.getByText("Aucune commande aujourd'hui.")).toBeVisible();
    const cuisine = await page.context().newPage();
    await cuisine.goto(`/ecran/${idEcran("Cuisine")}`);
    await expect(cuisine.getByText("Aucune commande en cours.")).toBeVisible();
    const comptoir = await page.context().newPage();
    await comptoir.goto(`/ecran/${idEcran("Comptoir")}`);
    await expect(comptoir.getByText("Aucune commande prête.")).toBeVisible();
    await page.bringToFront();
    // Le temps que les abonnements temps réel soient en place.
    await page.waitForTimeout(4_000);

    // Caisse 1 : la commande apparaît ailleurs bien avant le rechargement de secours (30 s).
    const caisse1 = await clientConnecte(proprietaire);
    const { data, error } = await caisse1.rpc("creer_commande", {
      restaurant: restaurant.id,
      contenu: {
        cle: `synchro-${Date.now()}`,
        mode: "sur_place",
        lignes: [{ produit_id: produit!.id, quantite: 1 }],
      },
    });
    expect(error).toBeNull();
    const commande = (data as { id: string }[])[0]!.id;
    const liste = page.getByRole("table", { name: "Liste des commandes" });
    await expect(liste).toContainText("Non payée", { timeout: 8_000 });
    // L'heure affichée est celle du restaurant (Paris), pas celle du serveur (UTC).
    const { data: enregistree } = await admin
      .from("commandes")
      .select("cree_le")
      .eq("id", commande)
      .single();
    await expect(liste).toContainText(
      new Intl.DateTimeFormat("fr-FR", { timeStyle: "short", timeZone: "Europe/Paris" }).format(
        new Date(enregistree!.cree_le as string),
      ),
    );
    await expect(cuisine.getByRole("list", { name: "Repères" })).toHaveText("Sur placeNon payé", {
      timeout: 8_000,
    });
    await expect(comptoir.getByRole("list", { name: "Commandes en cuisine" })).toContainText(
      "n° S1",
      { timeout: 8_000 },
    );

    // Caisse 1 (autre appareil) encaisse : la fiche ouverte sur la caisse 2 et la cuisine suivent.
    await page.goto(`/app/${restaurant.slug}/commandes/${commande}`);
    await expect(page.getByTestId("reste-a-payer")).toContainText("3");
    await page.waitForTimeout(3_000);
    const autreAppareil = await browser.newContext();
    const caisse = await autreAppareil.newPage();
    await seConnecter(caisse, proprietaire);
    await expect(caisse).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await caisse.goto(`/app/${restaurant.slug}/commandes/${commande}`);
    await caisse
      .getByRole("form", { name: "Nouvel encaissement" })
      .getByRole("button", { name: "Encaisser" })
      .click();
    await expect(caisse.getByRole("list", { name: "Encaissements" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Encaissements" })).toBeVisible({
      timeout: 8_000,
    });
    await expect(page.getByRole("form", { name: "Nouvel encaissement" })).toHaveCount(0);
    await expect(cuisine.getByRole("list", { name: "Repères" })).toHaveText("Sur placePayé", {
      timeout: 8_000,
    });
    await autreAppareil.close();
  });
});
