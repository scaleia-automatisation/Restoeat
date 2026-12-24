import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("QR codes de table et compte client", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("QR code imprimé, commande à table, suivi et historique du client", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(180_000);

    const proprietaire = await creerCompteConfirme("qr", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Table QR ${Date.now()}`);
    const admin = clientAdmin();
    // Vitrine seule : pas de commande en ligne, mais la commande à table par QR code reste possible.
    await admin
      .from("restaurants")
      .update({ presence_marketplace: "vitrine" })
      .eq("id", restaurant.id);
    await admin.from("horaires_restaurants").insert(
      [1, 2, 3, 4, 5, 6, 7].map((jour) => ({
        restaurant_id: restaurant.id,
        mode: "sur_place",
        jour_semaine: jour,
        heure_ouverture: "00:00",
        heure_fermeture: "23:59",
      })),
    );
    await admin
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Attiéké", prix: 2500 });
    const { data: table, error: erreurTable } = await admin
      .from("tables_restaurant")
      .insert({ restaurant_id: restaurant.id, nom: "4", zone: "Terrasse" })
      .select("qr_jeton")
      .single();
    expect(erreurTable).toBeNull();
    const jeton = (table as { qr_jeton: string }).qr_jeton;
    await admin
      .from("tables_restaurant")
      .insert(["10", "9"].map((nom) => ({ restaurant_id: restaurant.id, nom })));

    // 1. Le restaurant (essai Premium) trouve ses QR codes prêts à imprimer.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/tables`);
    // Tables triées par numéro, quelle que soit leur zone : 4, 9, 10.
    for (const liste of ["Plan des tables", "Tables"]) {
      await expect(
        page.getByRole("list", { name: liste, exact: true }).getByRole("listitem"),
      ).toContainText([/^4/, /^9/, /^10/]);
    }
    await page.getByRole("link", { name: "QR codes à imprimer" }).click();
    const codes = page.getByRole("list", { name: "QR codes" });
    await expect(codes.getByRole("listitem")).toContainText([/^Table 4/, /^Table 9/, /^Table 10/]);
    await expect(codes.getByRole("img", { name: "QR code Table 4" })).toBeVisible();
    await expect(codes.getByRole("link", { name: "Ouvrir le lien" }).first()).toHaveAttribute(
      "href",
      new RegExp(`/qr/${jeton}$`),
    );

    // 2. Un client connecté scanne le QR code : la table est déjà choisie.
    const email = await creerCompteConfirme("client-qr", "Fatou");
    const client = await (await browser.newContext()).newPage();
    await seConnecter(client, email);
    await client.waitForURL((url) => !url.pathname.startsWith("/connexion"));
    await client.goto(`/qr/${jeton}`);
    await expect(client).toHaveURL(new RegExp(`/restaurants/${restaurant.slug}$`));
    await expect(client.getByText("Vous êtes à : Table 4.", { exact: false })).toBeVisible();
    await client.getByRole("button", { name: "Ajouter Attiéké" }).click();
    await client.getByRole("link", { name: /Voir le panier/ }).click();
    await expect(client.getByText("Sur place · Table 4")).toBeVisible();

    // 3. Prénom suffit (téléphone facultatif), e-mail vérifié.
    const validation = client.getByRole("form", { name: "Valider la commande" });
    await validation.getByLabel("Prénom").fill("Fatou");
    await validation.getByLabel("E-mail (facultatif)").fill("fatou");
    await validation.getByRole("button", { name: /Valider la commande/ }).click();
    await expect(validation.getByText("Adresse e-mail invalide.")).toBeVisible();
    await validation.getByLabel("E-mail (facultatif)").fill("");
    await validation.getByRole("button", { name: /Valider la commande/ }).click();
    await expect(client).toHaveURL(/\/suivi\/[0-9a-f]{32}$/);
    await expect(client.getByText("Table 4", { exact: false }).first()).toBeVisible();

    // 4. Le restaurant voit la commande arriver à la table.
    await page.goto(`/app/${restaurant.slug}/caisse`);
    await page.getByRole("link", { name: "Encaisser la commande S1" }).click();
    await expect(page.getByText("Table 4").first()).toBeVisible();

    // 5. Le client retrouve sa commande dans son compte.
    await client.goto("/compte/commandes");
    const historique = client.getByRole("list", { name: "Mes commandes" });
    await expect(historique).toContainText("Table QR");
    await expect(historique).toContainText("Table 4");
    await historique.getByRole("link").first().click();
    await expect(client).toHaveURL(/\/suivi\/[0-9a-f]{32}$/);
  });
});
