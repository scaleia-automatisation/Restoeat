import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
  cliquerDansLeMenu,
} from "./outils";

test.describe("écran comptoir, écran public et temps de préparation", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("temps, mode rush, écran public et remise au comptoir", async ({ page }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours complet testé sur ordinateur");
    test.setTimeout(180_000);

    const proprietaire = await creerCompteConfirme("comptoir", "Ibrahim");
    const restaurant = await creerRestaurantPour(proprietaire, `Comptoir ${Date.now()}`);
    await clientAdmin().from("produits").insert({
      restaurant_id: restaurant.id,
      nom: "Burger",
      prix: 3000,
      temps_preparation_minutes: 12,
    });

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    const menu = page.getByRole("navigation", { name: "Menu du restaurant" });

    // 1. Temps global et choix d'afficher le temps estimé.
    await cliquerDansLeMenu(menu, { name: "Temps de préparation" });
    const global = page.getByRole("form", { name: "Temps global" });
    await global.getByLabel("Temps global (min)").fill("20");
    await global.getByRole("button", { name: "Enregistrer" }).click();
    await expect(global.getByText("Temps global enregistré.")).toBeVisible();
    await expect(page.getByRole("form", { name: "Temps par mode de commande" })).toBeVisible();

    // 2. Mode rush lancé puis arrêté depuis la page Cuisine.
    await cliquerDansLeMenu(menu, { name: "ECRANS" });
    const rush = page.getByRole("form", { name: "Lancer le mode rush" });
    await rush.getByLabel("Valeur").fill("500");
    await rush.getByRole("button", { name: "Lancer le mode rush" }).click();
    await expect(rush.getByText("120 minutes ou 200 % au maximum.")).toBeVisible();
    await rush.getByLabel("Valeur").fill("5");
    await rush.getByRole("button", { name: "Lancer le mode rush" }).click();
    await expect(page.getByText(/Rush en cours jusqu'à .* \+5 min sur tout/)).toBeVisible();
    await page.getByRole("button", { name: "Arrêter le rush" }).click();
    await expect(page.getByRole("form", { name: "Lancer le mode rush" })).toBeVisible();

    // 3. Écran comptoir et écran public (Premium).
    const idsEcrans: string[] = [];
    for (const [nom, type] of [
      ["Comptoir", "comptoir"],
      ["Salle", "statut_client"],
    ] as const) {
      await page.goto(`/app/${restaurant.slug}/ecrans`);
      const nouvelEcran = page.getByRole("form", { name: "Nouvel écran" });
      await nouvelEcran.getByLabel("Nom de l'écran").fill(nom);
      await nouvelEcran.getByLabel("Type").selectOption(type);
      await nouvelEcran.getByRole("button", { name: "Ajouter l'écran" }).click();
      await expect(page.getByRole("heading", { name: nom, exact: true })).toBeVisible();
      idsEcrans.push(page.url().split("/").pop()!);
    }
    const reglages = page.getByRole("form", { name: "Réglages de l'écran" });
    await expect(reglages.getByLabel("Commande prête affichée (min)")).toHaveValue("10");

    const comptoir = await page.context().newPage();
    await comptoir.goto(`/ecran/${idsEcrans[0]}`);
    await expect(comptoir.getByText("Aucune commande prête.")).toBeVisible();
    const salle = await page.context().newPage();
    await salle.goto(`/ecran/${idsEcrans[1]}`);
    await expect(salle.getByRole("heading", { name: "En préparation" })).toBeVisible();
    await expect(salle.getByRole("heading", { name: "Prêtes" })).toBeVisible();

    // 4. Une commande pour Moussa : visible en préparation avec son temps estimé.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    const panier = page.getByRole("region", { name: "Panier" });
    await page.getByRole("button", { name: "Ajouter Burger" }).click();
    await panier.getByText("Client et instructions").click();
    await panier.getByLabel("Prénom du client").fill("Moussa");
    await panier.getByLabel("Nom du client", { exact: true }).fill("Diop");
    await panier.getByLabel("Instructions pour la commande").fill("Client pressé");
    await panier.getByRole("button", { name: "Valider la commande" }).click();
    await expect(panier.getByText("Commande n° S1 enregistrée.")).toBeVisible();
    const lienCommande = await panier
      .getByRole("link", { name: "Voir la commande" })
      .getAttribute("href");

    const enPreparation = salle.getByRole("list", { name: "Commandes en préparation" });
    await expect(enPreparation).toContainText("Moussa", { timeout: 20_000 });
    await expect(enPreparation).toContainText(/~1[0-2] min/);
    await expect(salle.getByText("Diop")).toHaveCount(0);
    await expect(comptoir.getByRole("list", { name: "Commandes en cuisine" })).toContainText(
      "n° S1",
      { timeout: 20_000 },
    );
    // Au comptoir : le temps passé depuis l'enregistrement, pas le temps restant.
    await expect(comptoir.getByRole("list", { name: "Commandes en cuisine" })).toContainText(
      /Reçue il y a \d+ MN/,
    );

    // Toucher la commande ouvre son contenu ; le nom de famille n'y figure pas.
    await comptoir.getByRole("button", { name: /n° S1/ }).click();
    const contenu = comptoir.getByRole("dialog", { name: "Commande n° S1" });
    await expect(contenu.getByRole("list", { name: "Produits de la commande" })).toContainText(
      "1 × Burger",
    );
    await expect(contenu).toContainText("Sur place");
    await expect(contenu).toContainText("Client pressé");
    await expect(contenu).toContainText(/\d{2}:\d{2}/);
    await expect(contenu).not.toContainText("Diop");
    await contenu.getByRole("button", { name: "Fermer" }).first().click();
    await expect(contenu).toBeHidden();

    // « Voir » ouvre le même contenu ; « Encaisser » demande le moyen et calcule la monnaie (R11.22).
    const ligne = comptoir.getByRole("listitem", { name: "Commande S1" });
    await ligne.getByRole("button", { name: "Voir la commande S1" }).click();
    await expect(contenu).toContainText("1 × Burger");
    await contenu.getByRole("button", { name: "Fermer" }).first().click();
    await expect(ligne).toContainText("Non payé");
    await expect(ligne).toContainText("En préparation");
    await expect(ligne).not.toContainText("Nouvelle");
    // Au-delà de 20 minutes, le temps passe en retard (R11.24).
    await clientAdmin()
      .from("commandes")
      .update({ validee_le: new Date(Date.now() - 271 * 60_000).toISOString() })
      .eq("restaurant_id", restaurant.id);
    await expect(ligne).toContainText(/En retard, reçue il y a 4h3\d/, { timeout: 20_000 });
    if (process.env.CAPTURES) {
      await comptoir.screenshot({ path: `${process.env.CAPTURES}/actions-ordinateur.png` });
    }
    await ligne.getByRole("button", { name: "Encaisser la commande S1" }).click();
    const encaissement = comptoir.getByRole("dialog", { name: "Encaisser la commande n° S1" });
    await expect(encaissement).toContainText(/3\s000/);
    // En plusieurs fois : la fenêtre reste ouverte avec le nouveau reste.
    const reste = encaissement.getByTestId("reste-comptoir");
    await encaissement.getByRole("button", { name: "Wave" }).click();
    await encaissement.getByLabel("Somme reçue").fill("1000");
    await expect(encaissement).toContainText(/Il restera 2\s000\sFCFA à payer/);
    await encaissement.getByRole("button", { name: "Valider l'encaissement" }).click();
    await expect(reste).toHaveText(/^2\s000\sFCFA$/);
    await expect(encaissement.getByRole("list", { name: "Paiements" })).toContainText(
      /Acompte : Wave 1\s000\sFCFA/,
    );
    await expect(
      encaissement.getByRole("button", { name: "Valider l'encaissement" }),
    ).toBeDisabled();
    if (process.env.CAPTURES) {
      await comptoir.screenshot({ path: `${process.env.CAPTURES}/encaisser-reste.png` });
    }
    await encaissement.getByRole("button", { name: "Espèces" }).click();
    await encaissement.getByLabel("Somme reçue").fill("5000");
    await expect(encaissement).toContainText(/À rendre : 3\s000/);
    if (process.env.CAPTURES) {
      await comptoir.screenshot({ path: `${process.env.CAPTURES}/encaisser-ordinateur.png` });
    }
    await encaissement.getByRole("button", { name: "Valider l'encaissement" }).click();
    await expect(encaissement).toBeHidden();
    await expect(ligne).toContainText("Payé");
    await expect(ligne).not.toContainText("Non payé");
    await expect(ligne.getByRole("button", { name: "Encaisser la commande S1" })).toHaveCount(0);

    // Comment elle a été payée : au comptoir, dans « Commandes », l'historique et la fiche (R9.20).
    const paye =
      /Acompte : Wave 1\s000\sFCFA.*Solde : Espèces 2\s000\sFCFA.*\d{2}:\d{2} · par Ibrahim · reçu 5\s000\sFCFA, rendu 3\s000\sFCFA/;
    await ligne.getByRole("button", { name: "Voir la commande S1" }).click();
    await expect(contenu.getByRole("list", { name: "Paiements" })).toContainText(paye);
    if (process.env.CAPTURES) {
      await comptoir.screenshot({ path: `${process.env.CAPTURES}/voir-paiement.png` });
    }
    await contenu.getByRole("button", { name: "Fermer" }).first().click();
    await page.goto(`/app/${restaurant.slug}/commandes`);
    await expect(page.getByRole("list", { name: "Paiements" })).toContainText(paye);
    if (process.env.CAPTURES) {
      await page.screenshot({ path: `${process.env.CAPTURES}/commandes-paiement.png` });
    }
    const { data: aujourdhui } = await clientAdmin().rpc("jour_service", {
      restaurant: restaurant.id,
    });
    await page.goto(`/app/${restaurant.slug}/commandes/historique?jour=${aujourdhui}`);
    await expect(page.getByRole("list", { name: "Paiements" })).toContainText(paye);
    if (process.env.CAPTURES) {
      await page.screenshot({ path: `${process.env.CAPTURES}/historique-paiement.png` });
    }
    await page.goto(lienCommande!);
    await expect(page.getByRole("list", { name: "Encaissements" })).toContainText("par Ibrahim");

    // 5. La commande est prête : elle passe à droite sur l'écran public.
    await page.goto(lienCommande!);
    await page.getByRole("button", { name: "En préparation" }).click();
    await page.getByRole("button", { name: "Prête", exact: true }).click();
    const pretes = salle.getByRole("list", { name: "Commandes prêtes" });
    await expect(pretes).toContainText("Moussa", { timeout: 20_000 });
    await expect(pretes).toContainText("À récupérer");

    // 6. Remise au client depuis le comptoir.
    const aRemettre = comptoir.getByRole("listitem", { name: "Commande S1" });
    await expect(aRemettre).toContainText("Prête", { timeout: 20_000 });
    await aRemettre.getByRole("button", { name: "Servie" }).click();
    await expect(comptoir.getByText("Aucune commande prête.")).toBeVisible();
    await expect(pretes).not.toContainText("Moussa", { timeout: 20_000 });

    // 7. Onglets par jour : hier garde ses commandes en cours et déjà remises (R11.20).
    const remises = comptoir.getByRole("list", { name: "Commandes déjà remises" });
    await expect(remises).toContainText("Moussa");
    await expect(remises).toContainText("Remise");
    const { data: jourService } = await clientAdmin().rpc("jour_service", {
      restaurant: restaurant.id,
    });
    const hier = new Date(Date.parse(`${jourService}T00:00:00Z`) - 86_400_000);
    const commandeHier = (numero: number, statut: string, prenom: string) => ({
      restaurant_id: restaurant.id,
      numero,
      jour_service: hier.toISOString().slice(0, 10),
      mode: "emporter",
      statut,
      prenom_client: prenom,
      total: 3000,
      total_tva: 0,
      cle_idempotence: `hier-000${numero}`,
      // Prise hier : une commande de moins de 3 heures resterait dans « Aujourd'hui » (R11.20).
      validee_le: hier.toISOString(),
      terminee_le: statut === "recuperee" ? hier.toISOString() : null,
    });
    const { error } = await clientAdmin()
      .from("commandes")
      .insert([commandeHier(1, "prete", "Fatou"), commandeHier(2, "recuperee", "Awa")]);
    expect(error).toBeNull();
    const ongletHier = comptoir.getByRole("button", { name: "Hier (1)" });
    await expect(ongletHier).toBeVisible({ timeout: 20_000 });
    await expect(comptoir.getByText("Aucune commande prête.")).toBeVisible();
    await ongletHier.click();
    await expect(ongletHier).toHaveAttribute("aria-pressed", "true");
    await expect(comptoir.getByRole("list", { name: "Commandes à remettre" })).toContainText(
      "Fatou",
    );
    await expect(remises).toContainText("Awa");
    await expect(remises).not.toContainText("Moussa");
    if (process.env.CAPTURES) {
      await comptoir.screenshot({ path: `${process.env.CAPTURES}/comptoir-ordinateur.png` });
      await comptoir.setViewportSize({ width: 390, height: 844 });
      await comptoir.screenshot({ path: `${process.env.CAPTURES}/comptoir-mobile.png` });
    }
    await comptoir.getByRole("button", { name: "Remise au client" }).click();
    await expect(remises).toContainText("Fatou");
    await comptoir.getByRole("button", { name: /^Aujourd'hui/ }).click();
    await expect(remises).toContainText("Moussa");

    // 8. Onglet « Programmées » : trié par heure demandée, avec remise si elle est prête (R11.21).
    const programmee = (numero: number, statut: string, prenom: string, heures: number) => ({
      restaurant_id: restaurant.id,
      numero,
      jour_service: jourService,
      mode: numero === 11 ? "livraison" : "emporter",
      statut,
      prenom_client: prenom,
      total: 3000,
      total_tva: 0,
      cle_idempotence: `programmee-${numero}`,
      programmee_pour: new Date(Date.now() + heures * 3_600_000).toISOString(),
    });
    const ajout = await clientAdmin()
      .from("commandes")
      .insert([programmee(11, "en_attente", "Khady", 48), programmee(12, "prete", "Omar", 0.5)]);
    expect(ajout.error).toBeNull();
    await comptoir.getByRole("button", { name: "Programmées (2)" }).click({ timeout: 20_000 });
    const programmees = comptoir.getByRole("list", { name: "Commandes programmées" });
    await expect(programmees.getByRole("listitem").first()).toContainText("Omar");
    await expect(programmees.getByRole("listitem").last()).toContainText(/Livraison · Khady/);
    if (process.env.CAPTURES) {
      await comptoir.screenshot({ path: `${process.env.CAPTURES}/programmees-mobile.png` });
      await comptoir.setViewportSize({ width: 1280, height: 720 });
      await comptoir.screenshot({ path: `${process.env.CAPTURES}/programmees-ordinateur.png` });
    }
    await programmees.getByRole("button", { name: "Remise au client" }).click();
    await expect(programmees).not.toContainText("Omar");
    await expect(programmees).toContainText("Khady");
  });

  test("épurer puis vider l'écran", async ({ page }, infos) => {
    test.skip(infos.project.name === "tablette", "Vérifié sur ordinateur et mobile");
    const proprietaire = await creerCompteConfirme("vider", "Ibrahim");
    const restaurant = await creerRestaurantPour(proprietaire, `Vider ${Date.now()}`);
    const admin = clientAdmin();
    const { data: ecran } = await admin
      .from("ecrans")
      .insert({ restaurant_id: restaurant.id, nom: "Comptoir", type: "comptoir" })
      .select("id")
      .single();
    const { data: jourService } = await admin.rpc("jour_service", { restaurant: restaurant.id });
    const commande = (
      numero: number,
      prenom: string,
      statutPaiement: string,
      statut = "servie",
    ) => ({
      restaurant_id: restaurant.id,
      numero,
      jour_service: jourService,
      mode: "sur_place",
      statut,
      statut_paiement: statutPaiement,
      prenom_client: prenom,
      total: 3000,
      total_tva: 0,
      cle_idempotence: `vider-000${numero}`,
      validee_le: new Date(Date.now() - 600_000).toISOString(),
      terminee_le: statut === "servie" ? new Date(Date.now() - 60_000).toISOString() : null,
    });
    const { error } = await admin
      .from("commandes")
      .insert([
        commande(1, "Moussa", "payee"),
        commande(2, "Fatou", "payee"),
        commande(3, "Awa", "non_payee"),
        commande(4, "Omar", "payee", "prete"),
        commande(5, "Khady", "non_payee", "en_preparation"),
      ]);
    expect(error).toBeNull();

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/ecran/${ecran!.id}`);
    const remises = page.getByRole("list", { name: "Commandes déjà remises" });
    await expect(remises.getByRole("listitem")).toHaveCount(3);
    const capture = async (nom: string) => {
      if (!process.env.CAPTURES) return;
      await page.screenshot({
        path: `${process.env.CAPTURES}/${nom}-${infos.project.name}.png`,
        fullPage: nom !== "3-confirmation",
      });
    };
    await capture("1-bouton");

    // Épurer : un seul geste, seulement les commandes remises et payées.
    const epurer = page.getByRole("button", { name: /^Épurer l'écran/ });
    await expect(epurer).toContainText("Remises et payées (2)");
    await epurer.click();
    await expect(remises.getByRole("listitem")).toHaveCount(1);
    await expect(remises).toContainText("Awa");
    await expect(epurer).toBeDisabled();
    await expect(page.getByRole("list", { name: "Commandes à remettre" })).toContainText("Omar");
    await capture("2-epure");

    // Vider : l'alerte dit ce qui est encore en cours ; refuser ne change rien.
    const bouton = page.getByRole("button", { name: /^Vider l'écran/ });
    await bouton.click();
    const fenetre = page.getByRole("dialog", { name: "Vider tout l'écran ?" });
    await expect(fenetre).toContainText("3 commandes d'aujourd'hui et d'hier vont disparaître");
    await expect(fenetre).toContainText("1 commande à remettre au client");
    await expect(fenetre).toContainText("1 commande en cuisine");
    await expect(fenetre).toContainText("2 commandes pas entièrement payées");
    await capture("3-confirmation");
    await fenetre.getByRole("button", { name: "Non, garder" }).click();
    await expect(remises.getByRole("listitem")).toHaveCount(1);

    await bouton.click();
    await fenetre.getByRole("button", { name: "Oui, vider" }).click();
    await expect(page.getByText("Aucune commande remise.")).toBeVisible();
    await expect(page.getByText("Aucune commande prête.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "En cuisine (0)" })).toBeVisible();
    await expect(bouton).toBeDisabled();
    await capture("4-vide");

    // L'écran reste vidé après rechargement, et les commandes sont toujours en base.
    await page.reload();
    await expect(page.getByText("Aucune commande remise.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "En cuisine (0)" })).toBeVisible();
    const { count } = await admin
      .from("commandes")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", restaurant.id);
    expect(count).toBe(5);
  });
});
