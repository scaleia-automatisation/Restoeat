import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

const CAPTURES = process.env.CAPTURES_DOSSIER;

test.describe("remises par profil et remises rapides", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("réglages, caisse, repas employé, fiche client et comptoir", async ({ page }, infos) => {
    test.skip(infos.project.name === "tablette", "Testé sur ordinateur et mobile");
    test.setTimeout(150_000);
    const capture = async (nom: string) => {
      if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/${nom}-${infos.project.name}.png` });
    };
    const proprietaire = await creerCompteConfirme("remise", "Awa");
    const restaurant = await creerRestaurantPour(
      proprietaire,
      `Remise ${infos.project.name} ${Date.now()}`,
    );
    const admin = clientAdmin();
    await admin.from("produits").insert({ restaurant_id: restaurant.id, nom: "Yassa", prix: 3000 });
    await admin.from("clients").insert({
      restaurant_id: restaurant.id,
      prenom: "Fatou",
      nom: "Diop",
      telephone: "771234567",
    });

    // 1. Paramètres : une remise par profil, enregistrée dès le choix, et les motifs.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/parametres`);
    const bloc = page.locator("#remises");
    const famille = bloc.getByRole("listitem", { name: "Profil Famille" });
    await expect(famille.getByText("Remise à choisir")).toBeVisible();
    await famille.getByRole("button", { name: "20 %" }).click();
    await expect(famille.getByRole("status")).toHaveText("Enregistré");
    await expect(famille.getByText("Remise à choisir")).toHaveCount(0);
    const employe = bloc.getByRole("listitem", { name: "Profil Employé" });
    await expect(employe.getByText("1 repas par employé et par jour")).toBeVisible();
    await employe.getByLabel("Autre remise").fill("50");
    await employe.getByLabel("Autre remise").blur();
    await expect(employe.getByRole("status")).toHaveText("Enregistré");
    const pro = bloc.getByRole("listitem", { name: "Profil Pro" });
    await pro.getByLabel("Autre remise").fill("150");
    await pro.getByLabel("Autre remise").blur();
    await expect(pro.getByRole("alert")).toHaveText(
      "Indiquez un pourcentage entier entre 1 et 100.",
    );
    await pro.getByLabel("En", { exact: true }).selectOption("montant");
    await pro.getByLabel("Autre remise").fill("500");
    await pro.getByLabel("Autre remise").blur();
    await expect(pro.getByRole("status")).toHaveText("Enregistré");
    await bloc.getByLabel("Autre profil (ex. Étudiant)").fill("Étudiant");
    await bloc.getByRole("button", { name: "Ajouter le profil" }).click();
    await expect(bloc.getByRole("listitem", { name: "Profil Étudiant" })).toBeVisible();
    await bloc.evaluate((element) => element.scrollIntoView());
    await capture("1-profils");
    await bloc.getByRole("tab", { name: "Motifs" }).click();
    await bloc.getByLabel("Autre motif").fill("Anniversaire");
    await bloc.getByRole("button", { name: "Ajouter le motif" }).click();
    await expect(bloc.getByRole("list", { name: "Motifs de remise" })).toContainText(
      "Anniversaire",
    );
    await bloc.evaluate((element) => element.scrollIntoView());
    await capture("2-motifs");

    // 2. Caisse : 10 % avec un motif, à la place du code promo.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    const panier = page.getByRole("region", { name: "Panier" });
    const fenetre = page.getByRole("dialog", { name: "Faire une remise" });
    await page.getByRole("button", { name: "Ajouter Yassa" }).click();
    await panier.getByRole("button", { name: "Remise", exact: true }).click();
    await expect(fenetre.getByRole("button", { name: /Étudiant/ })).toHaveCount(0);
    await capture("3-caisse-choix");
    await fenetre.getByRole("button", { name: "10 %", exact: true }).click();
    await capture("4-caisse-motif");
    await fenetre.getByRole("button", { name: "Anniversaire" }).click();
    await expect(panier.getByText("Remise (-10 %) · Anniversaire")).toBeVisible();
    await expect(panier.getByLabel("Code promo")).toHaveCount(0);
    await expect(page.getByTestId("total-panier")).toHaveText(/2\s700\sFCFA/);
    await page.getByTestId("total-panier").scrollIntoViewIfNeeded();
    await capture("5-caisse-panier");
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await expect(panier.getByText(/Commande n° S1 enregistrée/)).toBeVisible();

    // 3. Repas employé : un seul par jour.
    await page.getByRole("button", { name: "Ajouter Yassa" }).click();
    await panier.getByRole("button", { name: "Remise", exact: true }).click();
    await fenetre.getByRole("button", { name: /Employé/ }).click();
    await fenetre.getByRole("button", { name: /Awa/ }).click();
    await expect(page.getByTestId("total-panier")).toHaveText(/1\s500\sFCFA/);
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await expect(panier.getByText(/Commande n° S2 enregistrée/)).toBeVisible();
    await page.getByRole("button", { name: "Ajouter Yassa" }).click();
    await panier.getByRole("button", { name: "Remise", exact: true }).click();
    await fenetre.getByRole("button", { name: /Employé/ }).click();
    await expect(
      fenetre.getByRole("button", { name: /Awa.*Déjà pris aujourd'hui/ }),
    ).toBeDisabled();
    await capture("6-repas-employe");
    await fenetre.getByRole("button", { name: "Retour" }).click();
    await fenetre.getByRole("button", { name: "Fermer" }).click();

    // 4. Le profil choisi sur la fiche du client s'applique tout seul à la caisse.
    await page.goto(`/app/${restaurant.slug}/clients`);
    await page.getByRole("link", { name: /Fatou Diop/ }).click();
    await page.getByLabel("Profil de remise").selectOption({ label: "Famille (-20 %)" });
    await page
      .getByRole("form", { name: "Fiche client" })
      .getByRole("button", { name: "Enregistrer" })
      .click();
    await expect(page.getByText("Fiche client enregistrée.")).toBeVisible();
    await expect(page.getByLabel("Profil de remise").locator("option:checked")).toHaveText(
      "Famille (-20 %)",
    );
    await page.getByLabel("Profil de remise").scrollIntoViewIfNeeded();
    await capture("7-fiche-client");
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page.getByRole("button", { name: "Ajouter Yassa" }).click();
    await panier.getByLabel("Chercher un client").fill("fatou");
    await panier.getByRole("button", { name: /Fatou Diop/ }).click();
    await expect(panier.getByText("Remise Famille (-20 %)")).toBeVisible();
    await expect(page.getByTestId("total-panier")).toHaveText(/2\s400\sFCFA/);
    await panier.getByRole("button", { name: "Retirer le client" }).click();
    await expect(page.getByTestId("total-panier")).toHaveText(/3\s000\sFCFA/);
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await expect(panier.getByText(/Commande n° S3 enregistrée/)).toBeVisible();

    // 5. Fiche de la commande : remise après coup, lisible sur le ticket sans le motif.
    await panier.getByRole("link", { name: "Voir la commande" }).click();
    await page.getByRole("button", { name: "Faire une remise" }).click();
    await fenetre.getByRole("button", { name: "5 %", exact: true }).click();
    await fenetre.getByRole("button", { name: "Geste commercial" }).click();
    await expect(page.getByTestId("reste-a-payer")).toHaveText(/2\s850\sFCFA/);
    await expect(page.getByText("Remise (-5 %)", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Retirer la remise" }).click();
    await expect(page.getByTestId("reste-a-payer")).toHaveText(/3\s000\sFCFA/);

    // 6. Comptoir : la remise se fait au moment d'encaisser.
    await page.goto(`/app/${restaurant.slug}/ecrans`);
    const ecran = page.getByRole("form", { name: "Nouvel écran" });
    await ecran.getByLabel("Nom de l'écran").fill("Comptoir");
    await ecran.getByLabel("Type").selectOption("comptoir");
    await ecran.getByRole("button", { name: "Ajouter l'écran" }).click();
    await expect(page.getByRole("heading", { name: "Comptoir", exact: true })).toBeVisible();
    await page.goto(`/ecran/${page.url().split("/").pop()}`);
    await page.getByRole("button", { name: /^Encaisser.*S3/ }).click();
    const encaisser = page.getByRole("dialog", { name: /Encaisser la commande n° S3/ });
    await encaisser.getByRole("button", { name: "Remise", exact: true }).click();
    await encaisser.getByRole("button", { name: /^Pro/ }).click();
    await expect(page.getByTestId("reste-comptoir")).toHaveText(/2\s500\sFCFA/);
    await expect(encaisser.getByText(/Remise Pro : − 500\sFCFA/)).toBeVisible();
    await capture("8-comptoir");
    await encaisser.getByRole("button", { name: "Espèces" }).click();
    await encaisser.getByRole("button", { name: "Valider l'encaissement" }).click();
    await expect(encaisser).toHaveCount(0);
    const { data } = await admin
      .from("commandes")
      .select("remise, motif_remise, statut_paiement")
      .eq("restaurant_id", restaurant.id)
      .order("numero");
    expect(data).toEqual([
      { remise: 300, motif_remise: "Anniversaire (10 %)", statut_paiement: "non_payee" },
      {
        remise: 1500,
        motif_remise: "Profil Employé (50 %) · Awa Test",
        statut_paiement: "non_payee",
      },
      { remise: 500, motif_remise: "Profil Pro", statut_paiement: "payee" },
    ]);
  });
});
