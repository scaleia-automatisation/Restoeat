import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  seConnecter,
  supabaseDisponible,
  cliquerDansLeMenu,
} from "./outils";

test.describe("restaurants", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("création, espace restaurant, paramètres, isolation et suspension", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(90_000);

    // 1. Un nouveau compte arrive sur la création de son restaurant.
    const email = await creerCompteConfirme("proprietaire");
    await seConnecter(page, email);
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: "Créez votre restaurant" })).toBeVisible();

    await page.getByLabel("Nom du restaurant").fill("Chez Fatou");
    await page.getByRole("button", { name: "Créer mon restaurant" }).click();
    await expect(page.getByText("Choisissez un pays.")).toBeVisible();
    await expect(page.getByLabel("Nom du restaurant")).toHaveValue("Chez Fatou");

    // Les villes proposées sont celles du pays choisi.
    await page.getByLabel("Pays").selectOption("SN");
    await page.getByLabel("Ville").selectOption("Dakar");
    await page.getByRole("button", { name: "Créer mon restaurant" }).click();
    await expect(page).toHaveURL(/\/app\/chez-fatou(-\d+)?\/tableau-de-bord$/);
    const slug = new URL(page.url()).pathname.split("/")[2]!;
    await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
    await expect(page.getByText("franc CFA (Afrique de l'Ouest)")).toBeVisible();

    // 2. Le menu complet est visible et mène aux modules.
    const menu = page.getByRole("navigation", { name: "Menu du restaurant" });
    await cliquerDansLeMenu(menu, { name: "Clients" });
    await expect(page.getByRole("heading", { level: 1, name: "Clients" })).toBeVisible();

    // 3. Les informations du restaurant se modifient et sont conservées.
    await cliquerDansLeMenu(menu, { name: "Paramètres" });
    await page.getByLabel("E-mail de contact").fill("pas-un-email");
    await page
      .getByRole("form", { name: "Informations du restaurant" })
      .getByRole("button", { name: "Enregistrer" })
      .click();
    await expect(page.getByText("Cette adresse e-mail n'est pas valide.")).toBeVisible();
    await page.getByLabel("E-mail de contact").fill("contact@chez-fatou.test");
    await page.getByLabel("Raison sociale").fill("Chez Fatou SARL");
    await page.getByLabel("Monnaie").selectOption("euro");
    await page.getByLabel("Fuseau horaire").selectOption("Europe/Paris");
    await page
      .getByRole("form", { name: "Informations du restaurant" })
      .getByRole("button", { name: "Enregistrer" })
      .click();
    await expect(page.getByText("Informations enregistrées.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Raison sociale")).toHaveValue("Chez Fatou SARL");
    await expect(page.getByLabel("Monnaie")).toHaveValue("euro");
    await expect(page.getByLabel("Fuseau horaire")).toHaveValue("Europe/Paris");
    await expect(page.getByLabel("Pays")).toHaveValue("SN");
    await expect(page.getByLabel("Ville")).toHaveValue("Dakar");

    // Changer de pays propose ses villes et son fuseau ; la position doit correspondre à la ville.
    const infosRestaurant = page.getByRole("form", { name: "Informations du restaurant" });
    await page.getByLabel("Pays").selectOption("CI");
    await expect(page.getByLabel("Ville")).toHaveValue("");
    await expect(page.getByLabel("Fuseau horaire")).toHaveValue("Africa/Abidjan");
    await page.getByLabel("Ville").selectOption("Bouaké");
    await page.getByLabel("Latitude").fill("14,6928");
    await page.getByLabel("Longitude").fill("-17,4467");
    await infosRestaurant.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText(/Cette position est à .* km de Bouaké/)).toBeVisible();
    await expect(page.getByLabel("Pays")).toHaveValue("CI");
    await expect(page.getByLabel("Ville")).toHaveValue("Bouaké");

    // La position de l'appareil remplit les deux champs.
    await page.context().grantPermissions(["geolocation"]);
    await page.context().setGeolocation({ latitude: 7.69, longitude: -5.03 });
    await page.getByRole("button", { name: "Je suis au restaurant" }).click();
    await expect(page.getByLabel("Latitude")).toHaveValue("7.690000");
    await infosRestaurant.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Informations enregistrées.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Pays")).toHaveValue("CI");
    await expect(page.getByLabel("Ville")).toHaveValue("Bouaké");
    await expect(page.getByLabel("Fuseau horaire")).toHaveValue("Africa/Abidjan");
    await expect(page.getByLabel("Latitude")).toHaveValue("7.69");
    await expect(page.getByLabel("Longitude")).toHaveValue("-5.03");
    // En euro, les centimes se complètent en quittant le champ de prix.
    await page.goto(`/app/${slug}/catalogue/produits/nouveau`);
    const prix = page.getByLabel("Prix TTC (€)");
    for (const [saisie, complete] of [
      ["1", "1,00"],
      ["1.1", "1,10"],
      ["12,5", "12,50"],
    ] as const) {
      await prix.fill(saisie);
      await prix.blur();
      await expect(prix).toHaveValue(complete);
    }

    // 4. Isolation : un autre restaurateur ne peut pas ouvrir ce restaurant.
    const autreContexte = await browser.newContext();
    const autrePage = await autreContexte.newPage();
    await seConnecter(autrePage, await creerCompteConfirme("intrus", "Ibou"));
    await expect(autrePage).toHaveURL(/\/app$/);
    await autrePage.goto(`/app/${slug}/parametres`);
    await expect(autrePage.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
    await autreContexte.close();

    // 5. Suspension : l'espace est bloqué avec le motif.
    const admin = clientAdmin();
    const { error } = await admin
      .from("restaurants")
      .update({ statut: "suspendu", motif_suspension: "Abonnement impayé" })
      .eq("slug", slug);
    expect(error).toBeNull();
    await page.goto(`/app/${slug}/tableau-de-bord`);
    await expect(
      page.getByRole("heading", { name: "Service temporairement suspendu" }),
    ).toBeVisible();
    await expect(page.getByText("L'accès à l'espace de Chez Fatou est bloqué.")).toBeVisible();
    await expect(page.getByText("Motif : Abonnement impayé")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Menu du restaurant" })).toHaveCount(0);
  });

  test("création en Essentiel : 7 jours d'essai gratuit", async ({ page }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours testé sur ordinateur");
    const email = await creerCompteConfirme("essentiel");
    await seConnecter(page, email);
    await expect(page.getByRole("radio", { name: /^Premium/ })).toBeChecked();
    await page.getByRole("radio", { name: /^Essentiel/ }).check();
    await expect(page.getByText(/7 jours gratuits, puis 24\s900\sFCFA/)).toBeVisible();

    // Le choix est conservé après une erreur de saisie.
    await page.getByRole("button", { name: "Créer mon restaurant" }).click();
    await expect(page.getByText("Choisissez un pays.")).toBeVisible();
    await expect(page.getByRole("radio", { name: /^Essentiel/ })).toBeChecked();

    await page.getByLabel("Nom du restaurant").fill("Chez Essentiel");
    await page.getByLabel("Pays").selectOption("SN");
    await page.getByRole("button", { name: "Créer mon restaurant" }).click();
    await expect(page).toHaveURL(/\/app\/chez-essentiel(-\d+)?\/tableau-de-bord$/);
    await expect(page.getByRole("heading", { name: "Formule Essentiel" })).toBeVisible();
    await expect(page.getByText("Essai gratuit jusqu'au")).toBeVisible();
  });
});
