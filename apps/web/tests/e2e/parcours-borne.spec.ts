import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  supabaseDisponible,
} from "./outils";

/** Dossier des captures d'écran, seulement quand on les demande. */
const captures = process.env.CAPTURES;

const ECRANS = [
  ["borne", 1080, 1920],
  ["ordinateur", 1440, 900],
  ["mobile", 390, 844],
] as const;

/** Une image par taille d'écran ; la borne y reste une colonne en portrait, centrée. */
async function capturer(page: Page, nom: string) {
  for (const [appareil, width, height] of captures ? ECRANS : []) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${captures}/${nom}-${appareil}.png` });
  }
  await page.setViewportSize({ width: 1080, height: 1920 });
}

async function preparer(nom: string) {
  const proprietaire = await creerCompteConfirme("parcours-borne", "Awa");
  const restaurant = await creerRestaurantPour(proprietaire, `${nom} ${Date.now()}`);
  const admin = clientAdmin();
  const photo = await readFile(
    "../../scripts/donnees-test/demo/images/baobab/produits/brochettes-de-boeuf.jpg",
  );
  const image = `${restaurant.id}/burger.jpg`;
  await admin.storage.from("images").upload(image, photo, { contentType: "image/jpeg" });
  const { data: rubriques } = await admin
    .from("categories")
    .select("id, nom")
    .eq("restaurant_id", restaurant.id);
  const rubrique = (cherchee: string) => rubriques!.find(({ nom }) => nom === cherchee)!.id;
  const { data: produits, error } = await admin
    .from("produits")
    .insert([
      {
        restaurant_id: restaurant.id,
        nom: "Burger maison",
        prix: 4500,
        description: "Pain burger maison, salade, tomates, oignons, cheddar fondu",
        image_chemin: image,
        categorie_id: rubrique("Burgers"),
      },
      ...["Poulet rôti", "Assiette de brochettes royale"].map((plat) => ({
        restaurant_id: restaurant.id,
        nom: plat,
        description: "Avec légumes de saison",
        prix: 4000,
        image_chemin: image,
        categorie_id: rubrique("Burgers"),
      })),
      {
        restaurant_id: restaurant.id,
        nom: "Bissap",
        prix: 500,
        categorie_id: rubrique("Boissons"),
      },
    ])
    .select("id, nom");
  expect(error).toBeNull();
  const { error: erreurVariante } = await admin.from("variantes_produits").insert(
    ["Simple", "Double"].map((variante, ordre) => ({
      restaurant_id: restaurant.id,
      produit_id: produits!.find(({ nom }) => nom === "Burger maison")!.id,
      nom: variante,
      prix: 4500 + ordre * 1500,
      position: ordre,
    })),
  );
  expect(erreurVariante).toBeNull();
  const { data: etape } = await admin
    .from("etapes_composition")
    .insert({
      restaurant_id: restaurant.id,
      produit_id: produits!.find(({ nom }) => nom === "Burger maison")!.id,
      type: "supplements",
      titre: "Suppléments",
      position: 1,
    })
    .select("id")
    .single();
  const { error: erreurChoix } = await admin.from("choix_composition").insert({
    restaurant_id: restaurant.id,
    etape_id: etape!.id,
    nom: "Fromage",
    prix_supplement: 500,
    quantite_max: 3,
  });
  expect(erreurChoix).toBeNull();
  await admin
    .from("modes_commande")
    .update({ actif: true })
    .eq("restaurant_id", restaurant.id)
    .in("mode", ["sur_place", "emporter", "livraison"]);
  await admin.from("horaires_restaurants").insert(
    ["sur_place", "emporter"].flatMap((mode) =>
      [1, 2, 3, 4, 5, 6, 7].map((jour) => ({
        restaurant_id: restaurant.id,
        mode,
        jour_semaine: jour,
        heure_ouverture: "00:00",
        heure_fermeture: "23:59",
      })),
    ),
  );
  await admin
    .from("restaurants")
    .update({ presence_marketplace: "vitrine", pays: "SN" })
    .eq("id", restaurant.id);
  const { data: borne } = await admin
    .from("bornes")
    .select("jeton")
    .eq("restaurant_id", restaurant.id)
    .single();
  return { admin, restaurant, jeton: borne!.jeton as string };
}

test.describe("parcours du client à la borne", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");
  test.use({ actionTimeout: 8_000 });
  test.beforeEach(({}, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Le test choisit lui-même la taille d'écran");
  });

  test("de l'accueil au ticket : téléphone, carte de fidélité, panier modifié, comptoir", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const { admin, restaurant, jeton } = await preparer("Borne");
    await admin
      .from("moyens_paiement")
      .update({ actif: true })
      .eq("restaurant_id", restaurant.id)
      .in("code", ["especes", "ticket_restaurant", "wave", "carte_bancaire"]);
    const { data: imprimante } = await admin
      .from("imprimantes")
      .insert({ restaurant_id: restaurant.id, nom: "Borne", adresse_ip: "192.168.1.50" })
      .select("id")
      .single();
    await admin.from("appareils").insert({
      restaurant_id: restaurant.id,
      type: "pont_impression",
      nom: "Bridge",
      derniere_activite_le: new Date().toISOString(),
    });

    // Sans la clé de la borne, l'appareil ne commande pas.
    await page.goto(`/restaurants/${restaurant.slug}/commander?borne=1`);
    await expect(page.getByText("Borne non activée")).toBeVisible();

    // 1. Accueil : une colonne en portrait, centrée sur un écran large ; pas de livraison.
    await page.goto(`/borne/${jeton}`);
    await expect(page.getByRole("heading", { name: "Bienvenue" })).toBeVisible();
    const modes = page.getByRole("group", { name: "Où souhaitez-vous manger ?" });
    await expect(modes.getByRole("button")).toHaveCount(2);
    for (const [, width, height] of [...ECRANS, ["petit", 320, 568], ["plat", 844, 390]] as const) {
      await page.setViewportSize({ width, height });
      const cadre = (await page.locator("main").first().boundingBox())!;
      expect(Math.abs(cadre.x * 2 + cadre.width - width)).toBeLessThanOrEqual(1);
      expect(cadre.width).toBeLessThanOrEqual(Math.max(height, 384));
      expect(cadre.height).toBe(height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    }
    await capturer(page, "1-accueil");
    await modes.getByRole("button", { name: "Sur place" }).click();

    // 2. Identification : 9 chiffres au Sénégal, au pavé de la borne.
    await expect(page.getByRole("heading", { name: "Identifiez-vous" })).toBeVisible();
    await page.getByRole("button", { name: "Continuer" }).click();
    await expect(page.getByText("Le numéro a 9 chiffres.")).toBeVisible();
    const pave = page.getByRole("group", { name: "Pavé numérique" });
    for (const chiffre of "7725424259")
      await pave.getByRole("button", { name: chiffre, exact: true }).click();
    await expect(page.getByLabel("Numéro de téléphone")).toHaveValue("77 254 24 25");
    await capturer(page, "2-identification");
    await page.getByRole("button", { name: "Continuer" }).click();

    // 3. Menu : la fenêtre de composition reste dans la colonne.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: "Composer Burger maison" }).click();
    const composition = page.getByRole("dialog", { name: "Burger maison" });
    const fenetre = (await composition.boundingBox())!;
    expect(fenetre.width).toBeLessThanOrEqual(900 * 0.5625 + 1);
    expect(Math.abs(fenetre.x * 2 + fenetre.width - 1440)).toBeLessThanOrEqual(2);
    await capturer(page, "3-composition");
    await composition.getByRole("radio", { name: /Simple/ }).check();
    const suivant = composition.getByRole("button", { name: "Suivant" });
    await suivant.click();
    await composition.getByRole("checkbox", { name: /Fromage/ }).check();
    // « Un de plus » est un vrai bouton ; le prix n'est écrit qu'une fois.
    await composition.getByRole("button", { name: /Un de plus : \+ 500\sFCFA/ }).click();
    await expect(composition.getByTestId("prix-en-cours")).toHaveText(/5\s500\sFCFA/);
    await capturer(page, "3-supplement");
    await composition.getByRole("button", { name: "Moins de Fromage" }).click();
    await expect(composition.getByText("Votre prix")).toHaveCount(0);
    await suivant.click();
    await composition.getByRole("button", { name: /^Ajouter à ma commande/ }).click();
    // Les flèches mènent d'une rubrique à l'autre et s'éteignent aux deux bouts.
    const precedente = page.getByRole("button", { name: "Rubrique précédente" });
    await expect(precedente).toBeDisabled();
    await page.getByRole("button", { name: "Rubrique suivante" }).click();
    await expect(page.getByRole("button", { name: "Rubrique suivante" })).toBeDisabled();
    await page.getByRole("button", { name: "Ajouter Bissap" }).click();
    await precedente.click();
    await capturer(page, "4-menu");
    await page.getByRole("button", { name: "Voir ma commande" }).click();

    // 4. Carte de fidélité, puis panier : modifier, ajouter, enlever.
    await expect(page.getByRole("heading", { name: "Carte de fidélité" })).toBeVisible();
    await page.getByLabel("Numéro de carte").fill("fid 1234");
    await capturer(page, "5-fidelite");
    await page.getByRole("button", { name: "Valider ma carte" }).click();
    await expect(page.getByText("Carte FID 1234")).toBeVisible();
    await expect(page.getByTestId("total-borne")).toContainText(/5\s500/);
    await page.getByRole("button", { name: "Modifier Burger maison" }).click();
    await capturer(page, "6-recapitulatif");
    await composition.getByRole("button", { name: "Modifier mes choix" }).click();
    await composition.getByRole("radio", { name: /Double/ }).check();
    await suivant.click();
    await suivant.click();
    await composition.getByRole("button", { name: /^Enregistrer/ }).click();
    await expect(page.getByTestId("total-borne")).toContainText(/7\s000/);
    await page.getByRole("button", { name: "Ajouter un Burger maison" }).click();
    await expect(page.getByTestId("total-borne")).toContainText(/13\s500/);
    await capturer(page, "6-panier");
    await page.getByRole("button", { name: "Enlever Bissap" }).click();
    await expect(page.getByTestId("total-borne")).toContainText(/13\s000/);
    await page.getByRole("button", { name: "Payer la commande" }).click();

    // 5. Paiement au comptoir : le ticket part tout de suite, puis l'accueil revient seul.
    await expect(page.getByText("Espèces, ticket resto ou mobile money")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Carte bancaire/ })).toBeVisible();
    await capturer(page, "7-paiement");
    await page.getByRole("button", { name: /^Au comptoir/ }).click();
    await expect(page.getByRole("heading", { name: "Prenez votre ticket" })).toBeVisible();
    await expect(page.getByText("Présentez-vous au comptoir pour payer.")).toBeVisible();
    await expect(page.getByTestId("numero-borne")).toContainText("S1");
    const debut = Date.now();
    await capturer(page, "8-ticket");
    await expect(page.getByRole("heading", { name: "Bienvenue" })).toBeVisible({ timeout: 12_000 });
    expect(Date.now() - debut).toBeGreaterThan(7_000);

    const { data: commande } = await admin
      .from("commandes")
      .select("id, origine, mode, statut, paiement_prevu, telephone_client, total")
      .eq("restaurant_id", restaurant.id)
      .single();
    expect(commande).toMatchObject({
      origine: "borne",
      mode: "sur_place",
      statut: "en_attente",
      paiement_prevu: "comptoir",
      telephone_client: "772542425",
      total: 13000,
    });
    const { data: tickets } = await admin
      .from("files_impression")
      .select("imprimante_id, document")
      .eq("commande_id", commande!.id);
    expect(tickets).toEqual([{ imprimante_id: imprimante!.id, document: "ticket_client" }]);

    // 6. Rien du client précédent ne reste.
    await modes.getByRole("button", { name: "À emporter" }).click();
    await expect(page.getByLabel("Numéro de téléphone")).toHaveValue("");
    await page.getByRole("button", { name: "Ne pas s'identifier" }).click();
    await page.getByRole("button", { name: "Boissons" }).click();
    await expect(page.getByRole("button", { name: "Ajouter Bissap" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Voir ma commande" })).toHaveCount(0);
  });

  test("sans s'identifier, sans fidélité ni carte bancaire, puis client parti", async ({
    page,
  }) => {
    const { admin, restaurant, jeton } = await preparer("Borne simple");
    await admin
      .from("moyens_paiement")
      .update({ actif: false })
      .eq("restaurant_id", restaurant.id)
      .neq("code", "especes");
    const { error } = await admin
      .from("parametres_restaurants")
      .update({ fidelite_depuis: null })
      .eq("restaurant_id", restaurant.id);
    expect(error).toBeNull();
    await page.clock.install();
    await page.goto(`/borne/${jeton}`);
    await page.getByRole("button", { name: "À emporter" }).click();
    await page.getByRole("button", { name: "E-mail" }).click();
    await page.getByLabel("Adresse e-mail").fill("pas-un-email");
    await page.getByRole("button", { name: "Continuer" }).click();
    await expect(page.getByText("Vérifiez votre adresse e-mail.")).toBeVisible();
    await page.getByRole("button", { name: "Ne pas s'identifier" }).click();
    await page.getByRole("button", { name: "Boissons" }).click();
    await page.getByRole("button", { name: "Ajouter Bissap" }).click();
    await page.getByRole("button", { name: "Voir ma commande" }).click();
    await expect(page.getByRole("heading", { name: "Ma commande" })).toBeVisible();
    await expect(page.getByText("Ajouter ma carte de fidélité")).toHaveCount(0);
    await page.getByRole("button", { name: "Payer la commande" }).click();
    await expect(page.getByRole("button", { name: /^Carte bancaire/ })).toHaveCount(0);

    // Sans geste, la borne demande si le client est là, puis repart de l'accueil.
    await page.clock.runFor(91_000);
    await expect(page.getByRole("dialog", { name: "Vous êtes toujours là ?" })).toBeVisible();
    await page.clock.runFor(21_000);
    await expect(page.getByRole("heading", { name: "Bienvenue" })).toBeVisible();
    const { count } = await admin
      .from("commandes")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", restaurant.id);
    expect(count).toBe(0);
  });
});
