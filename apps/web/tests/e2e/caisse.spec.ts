import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
  cliquerDansLeMenu,
} from "./outils";

test.describe("caisse", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("encaissements partagés, rendu monnaie, annulation, remise et ticket", async ({
    page,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(120_000);

    const proprietaire = await creerCompteConfirme("encaisse", "Khady");
    const restaurant = await creerRestaurantPour(proprietaire, `Grill ${Date.now()}`);
    await clientAdmin().from("produits").insert({
      restaurant_id: restaurant.id,
      nom: "Brochette",
      prix: 3000,
      tva_sur_place_pdm: 1800,
    });

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    for (let fois = 0; fois < 3; fois += 1) {
      await page.getByRole("button", { name: "Ajouter Brochette" }).click();
    }
    const panier = page.getByRole("region", { name: "Panier" });
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await expect(panier.getByText("Commande n° S1 enregistrée.")).toBeVisible();

    // 1. La commande attend son encaissement dans la Caisse.
    await cliquerDansLeMenu(page.getByRole("navigation", { name: "Menu du restaurant" }), {
      name: "Caisse",
    });
    await page.getByRole("link", { name: "Encaisser la commande S1" }).click();
    const reste = page.getByTestId("reste-a-payer");
    await expect(reste).toHaveText(/9\s000\sFCFA/);

    // 2. Personne 1 paie 4 000 par Wave, personne 2 donne 10 000 en espèces.
    const formulaire = page.getByRole("form", { name: "Nouvel encaissement" });
    await formulaire.getByLabel("Moyen").selectOption({ label: "Wave" });
    await formulaire.getByLabel("Montant reçu").fill("4000");
    await formulaire.getByLabel("Payeur (facultatif)").fill("Personne 1");
    await formulaire.getByRole("button", { name: "Encaisser" }).click();
    await expect(reste).toHaveText(/5\s000\sFCFA/);
    await expect(page.getByText("Partiellement payée").first()).toBeVisible();

    const suivant = page.getByRole("form", { name: "Nouvel encaissement" });
    await suivant.getByLabel("Moyen").selectOption({ label: "Espèces" });
    await suivant.getByLabel("Montant reçu").fill("10000");
    await suivant.getByRole("button", { name: "Encaisser" }).click();
    await expect(reste).toHaveText(/^0\sFCFA$/);
    await expect(page.getByText(/reçu 10\s000\sFCFA, rendu 5\s000\sFCFA/)).toBeVisible();
    await expect(page.getByText("Payée", { exact: true }).first()).toBeVisible();

    // 3. Suppression de l'encaissement en espèces par contre-passation.
    const especes = page
      .getByRole("list", { name: "Encaissements" })
      .getByRole("listitem")
      .filter({ hasText: "reçu" });
    await especes.getByRole("button", { name: "Supprimer" }).click();
    const annulation = page.getByRole("form", { name: "Supprimer l'encaissement Espèces" });
    await annulation.getByLabel("Motif").fill("Erreur de moyen");
    await annulation.getByRole("button", { name: "Confirmer la suppression" }).click();
    await expect(reste).toHaveText(/5\s000\sFCFA/);
    await expect(page.getByText("Corrigé", { exact: true })).toBeVisible();
    await page.getByText("Voir les corrections").click();
    await expect(page.getByText("Annulation : Erreur de moyen")).toBeVisible();

    // 4. Remise de 10 % : le reste passe à 4 100.
    const remise = page.getByRole("form", { name: "Remise" });
    await remise.getByLabel("Remise (500 ou 10 %)").fill("10 %");
    await remise.getByLabel("Motif de la remise").fill("Client fidèle");
    await remise.getByRole("button", { name: "Appliquer la remise" }).click();
    await expect(reste).toHaveText(/4\s100\sFCFA/);

    // 5. Ticket puis duplicata.
    await page.getByRole("button", { name: "Imprimer le ticket" }).click();
    const ticket = page.getByRole("article", { name: "Ticket n° 1" });
    await expect(ticket).toContainText("3 × Brochette");
    await expect(ticket).toContainText("TVA 18 %");
    await expect(ticket).not.toContainText("DUPLICATA");
    await page.getByRole("button", { name: "Retour" }).click();
    await page.getByRole("button", { name: "Réimprimer le ticket (duplicata)" }).click();
    await expect(page.getByRole("article", { name: "Ticket n° 1" })).toContainText("DUPLICATA");

    // 6. Totaux du jour par moyen.
    await page.goto(`/app/${restaurant.slug}/caisse`);
    const totaux = page.getByRole("definition").last();
    await expect(totaux).toHaveText(/4\s000\sFCFA/);
  });

  test("une ligne de la liste ouvre la commande, à encaisser puis payée", async ({
    page,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(120_000);

    const proprietaire = await creerCompteConfirme("liste", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Liste ${Date.now()}`);
    await clientAdmin()
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Thiéboudienne", prix: 3000 });
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page.getByRole("button", { name: "Ajouter Thiéboudienne" }).click();
    const panier = page.getByRole("region", { name: "Panier" });
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await expect(panier.getByText("Commande n° S1 enregistrée.")).toBeVisible();

    // 1. Un clic n'importe où sur la ligne ouvre la fiche.
    const liste = `/app/${restaurant.slug}/commandes`;
    const table = page.getByRole("table", { name: "Liste des commandes" });
    await page.goto(liste);
    await table.getByText("Sur place").click();
    await expect(page.getByRole("heading", { name: "Commande n° S1" })).toBeVisible();

    // 2. « Encaisser » mène droit au formulaire, prérempli avec le reste à payer.
    await page.goto(liste);
    await table.getByRole("link", { name: "Encaisser la commande S1" }).click();
    await expect(page).toHaveURL(/#encaissement$/);
    const formulaire = page.getByRole("form", { name: "Nouvel encaissement" });
    await formulaire.getByLabel("Moyen").selectOption({ label: "Espèces" });
    await formulaire.getByRole("button", { name: "Encaisser" }).click();
    await expect(page.getByTestId("reste-a-payer")).toHaveText(/^0\sFCFA$/);
    await expect(page.getByText("Tout est réglé")).toBeVisible();
    await expect(formulaire).toHaveCount(0);

    // 3. Payée, la commande s'ouvre toujours, sans proposer d'encaisser.
    await page.goto(liste);
    await expect(table.getByText("Payée", { exact: true })).toBeVisible();
    await expect(table.getByRole("link", { name: /^Encaisser/ })).toHaveCount(0);
    await table.getByText("Sur place").click();
    const encaissements = page.getByRole("list", { name: "Encaissements" });
    await expect(encaissements).toContainText("Espèces");

    // 4. Modifier : 1 000 par Wave au lieu de 3 000 en espèces.
    const reste = page.getByTestId("reste-a-payer");
    await encaissements.getByRole("button", { name: "Modifier" }).click();
    const modification = page.getByRole("form", { name: "Modifier l'encaissement Espèces" });
    await modification.getByLabel("Nouveau moyen").selectOption({ label: "Wave" });
    await modification.getByLabel("Nouveau montant").fill("1000");
    await modification.getByRole("button", { name: "Enregistrer la modification" }).click();
    await expect(reste).toHaveText(/^2\s000\sFCFA$/);
    await expect(encaissements).toContainText("Wave");
    await expect(encaissements).not.toContainText("Espèces");

    // 5. Supprimer : la commande redevient non payée, avec son montant initial.
    await encaissements.getByRole("button", { name: "Supprimer" }).click();
    await page
      .getByRole("form", { name: "Supprimer l'encaissement Wave" })
      .getByRole("button", { name: "Confirmer la suppression" })
      .click();
    await expect(reste).toHaveText(/^3\s000\sFCFA$/);
    await expect(page.getByText("Non payée", { exact: true })).toBeVisible();
  });
});
