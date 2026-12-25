import { expect, test, type Page } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

async function nouvelleCommande(page: Page, slug: string, numero: string) {
  await page.goto(`/app/${slug}/nouvelle-commande`);
  const panier = page.getByRole("region", { name: "Panier" });
  await page.getByRole("button", { name: "Ajouter Thiéboudienne" }).click();
  await panier.getByRole("button", { name: "Valider la commande" }).click();
  await expect(panier.getByText(`Commande n° ${numero} enregistrée.`)).toBeVisible();
  await panier.getByRole("link", { name: "Voir la commande" }).click();
}

test.describe("caisses, sessions et chiffre d'affaires", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("code employé, ouverture, clôture avec écart, caisse globale, impayée et ventes", async ({
    page,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(180_000);

    const proprietaire = await creerCompteConfirme("caisses", "Moussa");
    const restaurant = await creerRestaurantPour(proprietaire, `Caisses ${Date.now()}`);
    await clientAdmin()
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Thiéboudienne", prix: 5000 });

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));

    // 1. Le propriétaire attribue un code employé unique (ici, à lui-même).
    await page.goto(`/app/${restaurant.slug}/equipe`);
    const code = page.getByRole("form", { name: "Code employé de Moussa Test" });
    await code.getByLabel("Nouveau code").fill("12");
    await code.getByRole("button", { name: "Attribuer" }).click();
    await expect(code.getByText("Le code contient 4 à 6 chiffres.")).toBeVisible();
    await code.getByLabel("Nouveau code").fill("4821");
    await code.getByRole("button", { name: "Attribuer" }).click();
    await expect(code.getByText("Code enregistré.")).toBeVisible();

    // 2. Une caisse nommée : l'encaissement exige alors une caisse ouverte.
    await page.goto(`/app/${restaurant.slug}/caisse/caisses`);
    const nouvelle = page.getByRole("form", { name: "Nouvelle caisse" });
    await nouvelle.getByLabel("Nom de la caisse").fill("Comptoir");
    await nouvelle.getByLabel("Fond habituel").fill("10000");
    await nouvelle.getByRole("button", { name: "Ajouter la caisse" }).click();
    await expect(page.getByRole("list", { name: "Caisses" })).toContainText("Comptoir");

    await nouvelleCommande(page, restaurant.slug, "S1");
    const encaissement = page.getByRole("form", { name: "Nouvel encaissement" });
    await encaissement.getByRole("button", { name: "Encaisser" }).click();
    await expect(encaissement.getByText("Ouvrez votre caisse avant d'encaisser")).toBeVisible();

    // Dans le panier aussi : valider reste possible, encaisser attend l'ouverture de la caisse.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page
      .getByRole("button", { name: /^Ajouter / })
      .first()
      .click();
    const panier = page.getByRole("region", { name: "Panier" });
    await expect(panier.getByRole("button", { name: "Valider la commande" })).toBeEnabled();
    await expect(panier.getByRole("button", { name: "Encaisser la commande" })).toBeDisabled();
    await expect(panier.getByRole("link", { name: /ouvrez d'abord votre caisse/ })).toBeVisible();

    // 3. Ouverture avec le code employé (un mauvais code est refusé).
    await page.goto(`/app/${restaurant.slug}/caisse`);
    const ouvrir = page.getByRole("form", { name: "Ouvrir ma caisse" });
    await ouvrir.getByLabel("Code employé").fill("0000");
    await ouvrir.getByRole("button", { name: "Ouvrir ma caisse" }).click();
    await expect(ouvrir.getByRole("alert")).toBeVisible();
    await ouvrir.getByLabel("Code employé").fill("4821");
    await ouvrir.getByRole("button", { name: "Ouvrir ma caisse" }).click();
    await expect(page.getByText("Ma caisse : Comptoir")).toBeVisible();

    // 4. Encaissement de la commande 1 (5 000 en espèces) sur cette caisse.
    await page.getByRole("link", { name: "Encaisser la commande S1" }).click();
    const formulaire = page.getByRole("form", { name: "Nouvel encaissement" });
    await formulaire.getByLabel("Moyen").selectOption({ label: "Espèces" });
    await formulaire.getByLabel("Montant reçu").fill("5000");
    await formulaire.getByRole("button", { name: "Encaisser" }).click();
    await expect(page.getByTestId("reste-a-payer")).toHaveText(/^0\sFCFA$/);

    // 5. Commande 2 non payée : terminée à la main avec le code employé.
    await nouvelleCommande(page, restaurant.slug, "S2");
    const impayee = page.getByRole("form", { name: "Terminer la commande non payée" });
    await impayee.getByLabel("Commentaire (facultatif)").fill("Client parti");
    await impayee.getByLabel("Code employé").fill("4821");
    await impayee.getByRole("button", { name: "Terminer la commande" }).click();
    await expect(page.getByText("Annulée").first()).toBeVisible();
    await expect(page.getByText("Non payée : Client parti").first()).toBeVisible();

    // 6. Clôture : 14 000 comptés pour 15 000 attendus (fond 10 000 + 5 000).
    await page.goto(`/app/${restaurant.slug}/caisse`);
    await page.getByRole("link", { name: "Voir et clôturer ma caisse" }).click();
    const etat = page.getByRole("table", { name: "État de la caisse" });
    await expect(etat).toContainText(/15\s000\sFCFA/);
    const total = page.getByTestId("total-attendu");
    await expect(total).toHaveText(/^15\s000\sFCFAdont 10\s000\sFCFA de fond de caisse$/);
    if (process.env.CAPTURES) {
      await page.screenshot({ path: `${process.env.CAPTURES}/total-caisse.png` });
    }
    const cloture = page.getByRole("form", { name: "Clôturer ma caisse" });
    await cloture.getByLabel("Espèces compté").fill("14000");
    await cloture.getByLabel("Prénom").fill("Ibrahim");
    await cloture.getByLabel("Code employé").fill("4821");
    if (process.env.CAPTURES) {
      await cloture.screenshot({ path: `${process.env.CAPTURES}/cloture-prenom.png` });
    }
    await cloture.getByRole("button", { name: "Clôturer" }).click();
    await expect(page.getByTestId("ecart-total")).toContainText(/-1\s000\sFCFA · Ibrahim/);
    await expect(etat.getByRole("row").last()).toContainText(/14\s000\sFCFA-1\s000\sFCFA/);
    await expect(page.getByText("Clôturée", { exact: true })).toBeVisible();

    // 7. Responsable, puis caisse globale du jour avec envoi WhatsApp.
    await page.goto(`/app/${restaurant.slug}/responsables`);
    const responsable = page.getByRole("form", { name: "Nouveau responsable" });
    await responsable.getByLabel("Prénom").fill("Aïssatou");
    await responsable.getByLabel("Nom", { exact: true }).fill("Diallo");
    await responsable.getByLabel("WhatsApp").fill("+221771234567");
    await responsable.getByRole("button", { name: "Ajouter" }).click();
    await expect(page.getByRole("list", { name: "Responsables" })).toContainText("Aïssatou");

    await page.goto(`/app/${restaurant.slug}/caisse/caisses`);
    await expect(page.getByTestId("total-global")).toHaveText(/5\s000\sFCFA/);
    await expect(page.getByRole("table", { name: "Sessions de caisse" })).toContainText("Comptoir");
    const whatsapp = page.getByRole("link", { name: "Envoyer le chiffre par WhatsApp à Aïssatou" });
    await expect(whatsapp).toHaveAttribute("href", /^https:\/\/wa\.me\/221771234567\?text=/);

    // 8. Historique des ventes et chiffre d'affaires.
    await page.goto(`/app/${restaurant.slug}/caisse/ventes`);
    await expect(page.getByRole("table", { name: "Chiffre d'affaires" })).toContainText(
      /5\s000\sFCFA/,
    );
    const ventes = page.getByRole("table", { name: "Ventes du jour" });
    await expect(ventes).toContainText(/E-\d{6}/);
    await expect(ventes).toContainText("Espèces");
    await page.getByRole("link", { name: /Par mois/ }).click();
    await expect(page.getByRole("table", { name: "Chiffre d'affaires" })).toContainText(
      /5\s000\sFCFA/,
    );
  });
});
