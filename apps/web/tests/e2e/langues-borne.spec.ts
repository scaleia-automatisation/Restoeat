import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

/** Dossier des captures d'écran, seulement quand on les demande. */
const captures = process.env.CAPTURES;

async function capturer(page: Page, nom: string) {
  if (!captures) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${captures}/${nom}.png` });
}

test.describe("langues de la borne", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");
  test.use({ actionTimeout: 8_000, viewport: { width: 1080, height: 1920 } });
  test.beforeEach(({}, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Le test choisit lui-même la taille d'écran");
  });

  test("le restaurant choisit les langues, le client commande dans la sienne", async ({ page }) => {
    test.setTimeout(60_000);
    const proprietaire = await creerCompteConfirme("langues-borne", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Langues ${Date.now()}`);
    const admin = clientAdmin();
    const photo = await readFile(
      "../../scripts/donnees-test/demo/images/baobab/produits/brochettes-de-boeuf.jpg",
    );
    const image = `${restaurant.id}/brochettes.jpg`;
    await admin.storage.from("images").upload(image, photo, { contentType: "image/jpeg" });
    const { data: produit, error } = await admin
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Brochettes", prix: 4500, image_chemin: image })
      .select("id")
      .single();
    expect(error).toBeNull();
    const { data: etape } = await admin
      .from("etapes_composition")
      .insert({
        restaurant_id: restaurant.id,
        produit_id: produit!.id,
        type: "supplements",
        titre: "Sauce",
        position: 1,
        obligatoire: true,
        choix_min: 1,
        choix_max: 1,
      })
      .select("id")
      .single();
    await admin
      .from("choix_composition")
      .insert({ restaurant_id: restaurant.id, etape_id: etape!.id, nom: "Moutarde" });
    await admin
      .from("modes_commande")
      .update({ actif: true })
      .eq("restaurant_id", restaurant.id)
      .in("mode", ["sur_place", "emporter"]);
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

    // 1. Au Sénégal, les trois langues sont là sans rien régler ; la borne commence en français.
    await page.goto(`/borne/${borne!.jeton}`);
    await expect(page.getByRole("heading", { name: "Bienvenue" })).toBeVisible();
    const choix = page.getByRole("group", { name: /Choisissez votre langue|Choose|Tànnal/ });
    await expect(choix.getByRole("button")).toHaveText(["FR", "EN", "WO"]);
    await expect(choix.getByRole("button", { name: "FR" })).toHaveAttribute("aria-pressed", "true");
    await capturer(page, "1-accueil-francais");
    await choix.getByRole("button", { name: "WO" }).click();
    await expect(page.getByRole("heading", { name: "Dalal ak jàmm" })).toBeVisible();
    await capturer(page, "2-accueil-wolof");
    await choix.getByRole("button", { name: "EN" }).click();

    // 2. Tout le parcours en anglais ; les noms du restaurant ne changent pas.
    await capturer(page, "3-accueil-anglais");
    await page.getByRole("button", { name: "Eat in" }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByText("The number must have 9 digits.")).toBeVisible();
    await page.getByRole("button", { name: "Continue as a guest" }).click();
    await page.getByRole("button", { name: "Customise Brochettes" }).click();
    const composer = page.getByRole("dialog", { name: "Brochettes" });
    await composer.getByRole("button", { name: "Add to my order" }).click();
    const alerte = page.getByRole("dialog", { name: "Make a choice" });
    await expect(alerte).toContainText("Choose at least 1 item in “Sauce” to continue.");
    await alerte.getByRole("button", { name: "Got it" }).click();
    await expect(composer.getByText("“Sauce”: make a choice.")).toBeVisible();
    await composer.getByRole("radio", { name: /Moutarde/ }).click();
    await composer.getByRole("button", { name: "Add to my order" }).click();
    await page.getByRole("button", { name: "View my order" }).click();
    const sansCarte = page.getByRole("button", { name: "Continue without a card" });
    await expect(sansCarte.or(page.getByRole("heading", { name: "My order" }))).toBeVisible();
    if (await sansCarte.isVisible()) await sansCarte.click();
    await page.getByRole("button", { name: "I have a promo code" }).click();
    await page.getByLabel("Promo code").fill("9999");
    await expect(page.getByText("Unknown promo code.")).toBeVisible();
    await page.getByLabel("Promo code").fill("");
    await page.getByRole("button", { name: "Pay for my order" }).click();
    await expect(page.getByRole("heading", { name: "How would you like to pay?" })).toBeVisible();
    // Aucun mot du parcours français ne reste à l'écran.
    await expect(page.locator("body")).not.toContainText(/Retour|comptoir|payer/i);
    await page.getByRole("button", { name: /^At the counter/ }).click();
    await expect(page.getByText("Please go to the counter to pay.")).toBeVisible();

    // 3. Le client suivant repart en français.
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("heading", { name: "Bienvenue" })).toBeVisible();

    // 4. En wolof, jusqu'au paiement.
    await choix.getByRole("button", { name: "WO" }).click();
    await page.getByRole("button", { name: "Yóbbu" }).click();
    await capturer(page, "4-identification-wolof");
    await page.getByRole("button", { name: "Wéyal te bul bind dara" }).click();
    await expect(page.getByRole("heading", { name: "Yeneen" })).toBeVisible();
    await capturer(page, "5-menu-wolof");
    await page.getByRole("button", { name: "Defar Brochettes" }).click();
    await composer.getByRole("radio", { name: /Moutarde/ }).click();
    await capturer(page, "6-produit-wolof");
    await composer.getByRole("button", { name: "Yokk ci sama komànd" }).click();
    await page.getByRole("button", { name: "Xool sama komànd" }).click();
    const amumaKart = page.getByRole("button", { name: "Amuma kàrt" });
    await expect(amumaKart.or(page.getByRole("heading", { name: "Sama komànd" }))).toBeVisible();
    if (await amumaKart.isVisible()) await amumaKart.click();
    await capturer(page, "7-panier-wolof");
    await page.getByRole("button", { name: "Fey komànd bi" }).click();
    await expect(page.getByRole("heading", { name: "Naka ngay feye ?" })).toBeVisible();
    await capturer(page, "8-paiement-wolof");

    // 5. Le restaurant retire l'anglais, puis ne garde que le français.
    await page.setViewportSize({ width: 1280, height: 900 });
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/parametres`);
    const reglage = page.getByRole("form", { name: "Langues de la borne" });
    await reglage.scrollIntoViewIfNeeded();
    await expect(reglage.getByRole("checkbox", { checked: true })).toHaveCount(3);
    await capturer(page, "9-parametres");
    await reglage.getByRole("checkbox", { name: "English" }).uncheck();
    await reglage.getByRole("button", { name: "Enregistrer" }).click();
    await expect(reglage.getByText("Langues de la borne enregistrées.")).toBeVisible();
    await expect(reglage.getByRole("checkbox", { name: "Wolof" })).toBeChecked();
    await expect(reglage.getByRole("checkbox", { name: "English" })).not.toBeChecked();
    await page.goto(`/borne/${borne!.jeton}`);
    await expect(choix.getByRole("button")).toHaveText(["FR", "WO"]);
    // Un téléphone étroit garde tout à l'écran.
    await page.setViewportSize({ width: 320, height: 568 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );

    await page.goto(`/app/${restaurant.slug}/parametres`);
    await reglage.getByRole("checkbox", { name: "Wolof" }).uncheck();
    await reglage.getByRole("checkbox", { name: "Français" }).uncheck();
    await reglage.getByRole("button", { name: "Enregistrer" }).click();
    await expect(reglage.getByText("Gardez au moins une langue pour la borne.")).toBeVisible();
    await reglage.getByRole("checkbox", { name: "Français" }).check();
    await reglage.getByRole("button", { name: "Enregistrer" }).click();
    await expect(reglage.getByText("Langues de la borne enregistrées.")).toBeVisible();
    await page.goto(`/borne/${borne!.jeton}`);
    await expect(page.getByRole("heading", { name: "Bienvenue" })).toBeVisible();
    await expect(choix).toHaveCount(0);
  });
});
