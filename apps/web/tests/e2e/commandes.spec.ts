import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
  cliquerDansLeMenu,
} from "./outils";

test.describe("prise de commande", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("panier, composition, validation, statuts, annulation et journée", async ({
    page,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(120_000);

    const proprietaire = await creerCompteConfirme("caisse", "Aminata");
    const restaurant = await creerRestaurantPour(proprietaire, `Fast ${Date.now()}`);
    const admin = clientAdmin();
    const { data: burger } = await admin
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Burger", prix: 3000 })
      .select("id")
      .single();
    await admin.from("produits").insert({ restaurant_id: restaurant.id, nom: "Bissap", prix: 500 });
    await admin
      .from("variantes_produits")
      .insert({ restaurant_id: restaurant.id, produit_id: burger!.id, nom: "Double", prix: 4200 });
    const { data: etape } = await admin
      .from("etapes_composition")
      .insert({
        restaurant_id: restaurant.id,
        produit_id: burger!.id,
        type: "supplements",
        titre: "Suppléments",
        position: 1,
      })
      .select("id")
      .single();
    await admin.from("choix_composition").insert({
      restaurant_id: restaurant.id,
      etape_id: etape!.id,
      nom: "Bacon",
      prix_supplement: 300,
      quantite_max: 3,
    });
    await admin.from("tables_restaurant").insert({ restaurant_id: restaurant.id, nom: "T1" });
    await admin
      .from("parametres_restaurants")
      .update({ tables_actives: true })
      .eq("restaurant_id", restaurant.id);

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await cliquerDansLeMenu(page.getByRole("navigation", { name: "Menu du restaurant" }), {
      name: "Nouvelle commande",
    });
    await expect(page.getByRole("heading", { name: "Nouvelle commande" })).toBeVisible();

    // 1. Produit simple ajouté deux fois : une ligne, quantité 2.
    const panier = page.getByRole("region", { name: "Panier" });
    // Panier vide : rien à valider. Le total et « Valider » apparaissent au premier ajout.
    await expect(panier.getByText("Le panier est vide.")).toBeVisible();
    await expect(panier.getByRole("button", { name: "Valider la commande" })).toHaveCount(0);
    await page.getByRole("button", { name: "Ajouter Bissap" }).click();
    await page.getByRole("button", { name: "Ajouter Bissap" }).click();
    await expect(panier.getByRole("listitem")).toHaveCount(1);
    await expect(page.getByTestId("total-panier")).toHaveText(/1\s000\sFCFA/);

    // 2. Burger double avec 2 bacons.
    await page.getByRole("button", { name: "Ajouter Burger" }).click();
    const fenetre = page.getByRole("dialog", { name: "Burger" });
    await fenetre.getByLabel("Double").check();
    await fenetre.getByRole("button", { name: "Suivant" }).click();
    await fenetre.getByLabel("Bacon").check();
    await fenetre.getByRole("button", { name: "Plus de Bacon" }).click();
    await fenetre.getByRole("button", { name: "Suivant" }).click();
    await fenetre.getByRole("button", { name: /Ajouter au panier/ }).click();
    await expect(fenetre).toBeHidden();
    await expect(panier.getByText("Burger · Double")).toBeVisible();
    await expect(panier.getByText("2 × Bacon")).toBeVisible();
    await expect(page.getByTestId("total-panier")).toHaveText(/5\s800\sFCFA/);

    // 3. Sur place à la table T1, pour Moussa, puis validation.
    await panier.getByLabel("Table").selectOption({ label: "T1" });
    await panier.getByText("Client et instructions").click();
    await panier.getByLabel("Prénom du client").fill("Moussa");
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await expect(panier.getByText("Commande n° S1 enregistrée.")).toBeVisible();
    await expect(page.getByTestId("total-panier")).toHaveCount(0);
    await expect(panier.getByRole("link", { name: "Encaisser la commande" })).toHaveAttribute(
      "href",
      /\/commandes\/[0-9a-f-]{36}#encaissement$/,
    );

    // 4. « Encaisser » mène au paiement ; la fiche montre aussi le détail et les statuts.
    await panier.getByRole("link", { name: "Encaisser la commande" }).click();
    await expect(page.getByRole("form", { name: "Nouvel encaissement" })).toBeInViewport();
    await expect(page.getByRole("heading", { name: "Commande n° S1" })).toBeVisible();
    await expect(page.getByText("Sur place · Table T1")).toBeVisible();
    await expect(page.getByText("Moussa")).toBeVisible();
    const produits = page.getByRole("list", { name: "Produits de la commande" });
    await expect(produits).toContainText("1 × Burger · Double");
    // Les choix sans le titre de leur étape.
    await expect(produits.getByText(/^2 × Bacon/)).toBeVisible();
    await expect(produits).not.toContainText("Suppléments");
    await expect(produits).toContainText("2 × Bissap");
    await page.getByRole("button", { name: "En préparation" }).click();
    await expect(page.getByRole("button", { name: "Prête" })).toBeVisible();
    await page.getByRole("button", { name: "Servie" }).click();
    await expect(page.getByRole("button", { name: "Servie" })).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Historique de la commande" })).toContainText(
      "Nouvelle → En préparation",
    );

    // 5. Deuxième commande à emporter, puis annulation avec motif.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page.getByRole("button", { name: "Ajouter Bissap" }).click();
    await panier.getByText("À emporter", { exact: true }).click();
    await expect(panier.getByLabel("Table")).toHaveCount(0);
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await expect(panier.getByText("Commande n° E1 enregistrée.")).toBeVisible();
    await panier.getByRole("link", { name: "Voir la commande" }).click();
    const annulation = page.getByRole("form", { name: "Annuler la commande" });
    await annulation.getByRole("button", { name: "Annuler la commande" }).click();
    await expect(annulation.getByText("Indiquez le motif de l'annulation.").first()).toBeVisible();
    await annulation.getByLabel("Motif de l'annulation").fill("Client parti");
    await annulation.getByRole("button", { name: "Annuler la commande" }).click();
    await expect(page.getByText("Client parti").first()).toBeVisible();
    await expect(page.getByText("Annulée", { exact: true }).first()).toBeVisible();

    // 6. Liste du jour et tableau de bord. La page s'ouvre sur « Toutes ».
    await page.goto(`/app/${restaurant.slug}/commandes`);
    const filtre = page.getByRole("navigation", { name: "Filtre des commandes" });
    await expect(filtre.locator('[aria-current="page"]')).toHaveText("Toutes (2)");
    await expect(page.getByRole("table").getByRole("row")).toHaveCount(3);
    // Le montant total suit l'onglet et ne compte pas la commande annulée.
    await expect(page.getByTestId("total-commandes")).toHaveText(/^5\s800\sFCFA$/);
    if (process.env.CAPTURES) {
      await page.screenshot({ path: `${process.env.CAPTURES}/total-commandes.png` });
    }
    await page.getByRole("link", { name: "En cours (0)" }).click();
    await expect(filtre.locator('[aria-current="page"]')).toHaveText("En cours (0)");
    await expect(page.getByTestId("total-commandes")).toHaveText(/^0\sFCFA$/);
    await page.goto(`/app/${restaurant.slug}/tableau-de-bord`);
    const resume = page.getByRole("definition").first();
    await expect(resume).toHaveText("1");
    await expect(page.getByText(/5\s800\sFCFA/).first()).toBeVisible();

    // 7. « Encaisser la commande » depuis le panier : validée et payée d'un coup, monnaie calculée.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page.getByRole("button", { name: "Ajouter Bissap" }).click();
    await panier.getByRole("button", { name: "Encaisser la commande" }).click();
    const paiement = page.getByRole("dialog", { name: "Encaisser la commande" });
    await paiement.getByText("Espèces", { exact: true }).click();
    await paiement.getByLabel("Somme reçue").fill("400");
    await expect(paiement.getByText(/Il manque 100\sFCFA/)).toBeVisible();
    await expect(paiement.getByRole("button", { name: /^Encaisser/ })).toBeDisabled();
    await paiement.getByLabel("Somme reçue").fill("1000");
    await expect(paiement.getByTestId("monnaie-a-rendre")).toHaveText(/500\sFCFA/);
    await paiement.getByRole("button", { name: /^Encaisser/ }).click();
    await expect(paiement).toHaveCount(0);
    await expect(panier.getByText("Commande n° S2 validée et payée.")).toBeVisible();
    await expect(panier.getByText(/500\sFCFA/)).toBeVisible();
    await expect(panier.getByRole("link", { name: "Encaisser la commande" })).toHaveCount(0);
    await panier.getByRole("link", { name: "Voir la commande" }).click();
    await expect(page.getByText("Payée", { exact: true }).first()).toBeVisible();
    await expect(page.getByTestId("reste-a-payer")).toHaveText(/^0\sFCFA$/);

    // 8. À emporter : une heure de retrait. « À emporter » n'apparaît qu'une fois (R8.2, R8.11).
    await admin
      .from("modes_commande")
      .update({ actif: true })
      .eq("restaurant_id", restaurant.id)
      .in("mode", ["click_collect", "livraison"]);
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page.getByRole("button", { name: "Ajouter Bissap" }).click();
    await expect(panier.getByLabel("Heure de retrait")).toHaveCount(0);
    await expect(panier.getByText("À emporter", { exact: true })).toHaveCount(1);
    await panier.getByText("À emporter", { exact: true }).click();
    const retrait = panier.getByLabel("Heure de retrait");
    await expect(retrait.getByRole("option").first()).toHaveText("Dès que possible");
    // Jour et heure sont facultatifs ; un autre jour propose midi. Le client est noté au même endroit.
    await panier.getByLabel("Prénom du client").fill("Awa");
    await panier.getByLabel("Nom du client", { exact: true }).fill("Diop");
    await panier.getByLabel("Téléphone du client").fill("77 765 43 21");
    await panier.getByLabel("Instructions pour la commande").fill("Bien chaud");
    await panier.getByLabel("Jour de retrait").selectOption({ label: "Demain" });
    await expect(retrait.locator("option:checked")).toHaveText("12:00");
    await retrait.selectOption({ label: "18:30" });
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await panier.getByRole("link", { name: "Voir la commande" }).click();
    await expect(page.getByText("Retrait prévu")).toBeVisible();
    await expect(page.getByRole("definition").filter({ hasText: "18:30" })).toHaveCount(1);
    await expect(page.getByText(/Awa Diop · 77 765 43 21/)).toBeVisible();
    await expect(page.getByText("Bien chaud")).toBeVisible();
    await expect(page.getByText("En attente", { exact: true }).first()).toBeVisible();
    // Prise la veille, elle reste dans la liste tant qu'elle n'est pas terminée.
    await admin
      .from("commandes")
      .update({ jour_service: "2026-01-01" })
      .eq("restaurant_id", restaurant.id)
      .eq("instructions", "Bien chaud");
    await page.goto(`/app/${restaurant.slug}/commandes`);
    await expect(page.getByRole("table").getByRole("cell", { name: "Awa" })).toBeVisible();

    // 9. Livraison : l'adresse est demandée avant de valider, puis visible sur la fiche.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    await page.getByRole("button", { name: "Ajouter Bissap" }).click();
    await panier.getByText("Livraison", { exact: true }).click();
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await expect(panier.getByText("Indiquez l'adresse de livraison.")).toBeVisible();
    await panier.getByRole("button", { name: "Encaisser la commande" }).click();
    await expect(paiement).toHaveCount(0);
    await panier.getByLabel("Adresse de livraison").fill("12 rue Carnot, Plateau");
    await panier.getByLabel("Repère (facultatif)").fill("2e étage");
    await panier.getByLabel("Téléphone du client").fill("77 123 45 67");
    await expect(panier.getByRole("group", { name: "Instructions du client" })).toBeVisible();
    await panier.getByLabel("Heure de livraison").selectOption({ index: 1 });
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await panier.getByRole("link", { name: "Voir la commande" }).click();
    await expect(page.getByText("Livraison prévue")).toBeVisible();
    await expect(page.getByText("12 rue Carnot, Plateau · 2e étage")).toBeVisible();
    await expect(page.getByText(/77 123 45 67/)).toBeVisible();
  });
});
