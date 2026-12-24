import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
  cliquerDansLeMenu,
} from "./outils";

test.describe("imprimantes et Print Bridge", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("imprimante, règle, appairage du Bridge, impression et duplicata", async ({
    page,
    request,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(180_000);

    const proprietaire = await creerCompteConfirme("impression", "Fatou");
    const restaurant = await creerRestaurantPour(proprietaire, `Impression ${Date.now()}`);
    await clientAdmin()
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Burger", prix: 3000 });

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    const menu = page.getByRole("navigation", { name: "Menu du restaurant" });
    await cliquerDansLeMenu(menu, { name: /Imprimantes/ });
    await expect(page.getByRole("heading", { name: "Imprimantes", exact: true })).toBeVisible();

    // 1. Une imprimante réseau : l'adresse est obligatoire.
    const nouvelle = page.getByRole("form", { name: "Nouvelle imprimante" });
    await nouvelle.getByLabel("Nom", { exact: true }).fill("Caisse");
    await nouvelle.getByRole("button", { name: "Ajouter l'imprimante" }).click();
    await expect(nouvelle.getByText("Indiquez l'adresse IP de l'imprimante.")).toBeVisible();
    await nouvelle.getByLabel("Adresse IP (réseau ou ePOS)").fill("192.168.1.50");
    await nouvelle.getByRole("button", { name: "Ajouter l'imprimante" }).click();
    await expect(page.getByRole("list", { name: "Imprimantes" })).toContainText("Caisse");
    await expect(page.getByText("Aucun Print Bridge connecté")).toBeVisible();

    // 1 bis. Une imprimante d'étiquettes (B16) : TSPL, format 50 × 30 mm.
    await nouvelle.getByLabel("Nom", { exact: true }).fill("Étiquettes");
    await nouvelle.getByLabel("Adresse IP (réseau ou ePOS)").fill("192.168.1.60");
    await nouvelle.getByLabel("Usage").selectOption("etiquette");
    await nouvelle.getByLabel("Langage").selectOption("tspl");
    await nouvelle.getByRole("button", { name: "Ajouter l'imprimante" }).click();
    await expect(page.getByRole("list", { name: "Imprimantes" })).toContainText(
      "étiquettes 50 × 30 mm (TSPL)",
    );

    // 2. Sortie « impression et affichage » et bon client automatique.
    const sortie = page.getByRole("form", { name: "Sortie des commandes" });
    await sortie.getByLabel("Sortie des commandes").selectOption("impression_et_affichage");
    await sortie.getByRole("button", { name: "Enregistrer la sortie" }).click();
    await expect(sortie.getByText("Réglage enregistré.")).toBeVisible();
    const regle = page.getByRole("form", { name: "Nouvelle règle d'impression" });
    await regle.getByLabel("Document").selectOption("ticket_client");
    await regle.getByRole("button", { name: "Ajouter la règle" }).click();
    await expect(page.getByRole("list", { name: "Règles d'impression" })).toContainText(
      "Bon de commande client sur Caisse",
    );

    // 3. Impression de test : elle attend le Print Bridge.
    await page.getByRole("button", { name: "Imprimer un test sur Caisse" }).click();
    await expect(page.getByText("Impression de test envoyée.")).toBeVisible();
    const historique = page.getByRole("list", { name: "Historique des impressions" });
    await expect(historique).toContainText("Impression de test");
    await expect(historique).toContainText("En attente");

    // 4. Appairage du Print Bridge par son adresse dédiée, comme le fait le programme.
    await page.getByRole("button", { name: "Créer un code pour le Print Bridge" }).click();
    const code = (await page.getByTestId("code-pont").textContent())!.trim();
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    const refus = await request.post("/api/appareils/pont", { data: { code: "ZZZZZZZZ" } });
    expect(refus.status()).toBe(400);
    const reponse = await request.post("/api/appareils/pont", { data: { code } });
    expect(reponse.ok()).toBe(true);
    const appairage = (await reponse.json()) as {
      ok: boolean;
      supabaseUrl: string;
      clePublique: string;
      accessToken: string;
      refreshToken: string;
    };
    expect(appairage.ok).toBe(true);
    expect(JSON.stringify(appairage)).not.toContain(process.env.SUPABASE_SECRET_KEY!);
    const reutilise = await request.post("/api/appareils/pont", { data: { code } });
    expect(reutilise.status()).toBe(400);

    // 5. Le Bridge imprime : réservation atomique puis confirmation.
    const pont = createClient(appairage.supabaseUrl, appairage.clePublique, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await pont.auth.setSession({
      access_token: appairage.accessToken,
      refresh_token: appairage.refreshToken,
    });
    expect((await pont.rpc("pont_demarrage")).error).toBeNull();
    const { data: file } = await pont.rpc("pont_travaux");
    const travaux = (file as { travaux: { id: string }[] }).travaux;
    expect(travaux).toHaveLength(1);
    const { data: reserve } = await pont.rpc("reserver_travail", { travail: travaux[0]!.id });
    expect((reserve as { contenu: { document: string } }).contenu.document).toBe("test");
    expect((await pont.rpc("reserver_travail", { travail: travaux[0]!.id })).data).toBeNull();
    expect(
      (await pont.rpc("terminer_travail", { travail: travaux[0]!.id, succes: true })).error,
    ).toBeNull();
    // Le Bridge ne lit pas les règles du restaurant.
    expect((await pont.from("regles_impression").select("id")).data).toEqual([]);

    await page.reload();
    await expect(page.getByRole("list", { name: "Print Bridges" })).toContainText("Connecté");
    await expect(historique).toContainText("Imprimé");

    // 6. Une commande : bon client automatique, puis réimpression en DUPLICATA.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    const panier = page.getByRole("region", { name: "Panier" });
    await page.getByRole("button", { name: "Ajouter Burger" }).click();
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await expect(panier.getByText("Commande n° S1 enregistrée.")).toBeVisible();
    await panier.getByRole("link", { name: "Voir la commande" }).click();
    const impressions = page.getByRole("list", { name: "Impressions de la commande" });
    await expect(impressions).toContainText("Bon de commande client");
    const manuel = page.getByRole("form", { name: "Imprimer un document" });
    await manuel.getByRole("button", { name: "Imprimer" }).click();
    await expect(manuel.getByText("Envoyé à l'imprimante.")).toBeVisible();
    await page.reload();
    await expect(impressions.getByText("Duplicata")).toHaveCount(1);

    // 7. Révocation : le Bridge est coupé immédiatement.
    await page.goto(`/app/${restaurant.slug}/imprimantes`);
    await page.getByRole("button", { name: "Révoquer Print Bridge" }).click();
    await expect(page.getByRole("list", { name: "Print Bridges" })).toHaveCount(0);
    expect((await pont.rpc("pont_travaux")).error).not.toBeNull();

    // 8. L'aperçu montre exactement le ticket qui sort sur papier.
    await page.getByText("Aperçu").first().click();
    await expect(page.locator("pre").first()).toContainText("N° S1");
  });
});
