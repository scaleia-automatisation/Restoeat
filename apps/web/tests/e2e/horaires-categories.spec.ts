import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

const BIENTOT = "Bientôt de retour";

test.describe("horaires des catégories", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");
  // Même sur un appareil réglé en anglais, les heures se saisissent et s'affichent sur 24 h.
  test.use({ locale: "en-US" });

  test("réglage, fermeture, ouverture automatique et ruptures", async ({
    page,
    browser,
  }, infos) => {
    test.skip(infos.project.name === "tablette", "Vérifié sur ordinateur et sur téléphone");
    test.setTimeout(150_000);

    const proprietaire = await creerCompteConfirme("horaires", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Maquis Horaires ${Date.now()}`);
    const admin = clientAdmin();
    await admin
      .from("restaurants")
      .update({ presence_marketplace: "commande" })
      .eq("id", restaurant.id);
    await admin
      .from("modes_commande")
      .update({ actif: true })
      .eq("restaurant_id", restaurant.id)
      .eq("mode", "click_collect");
    const { data: categories } = await admin
      .from("categories")
      .insert([
        { restaurant_id: restaurant.id, nom: "Menu étudiant", position: 0 },
        { restaurant_id: restaurant.id, nom: "Grillades du chef", position: 1 },
      ])
      .select("id, nom");
    const etudiant = categories!.find(({ nom }) => nom === "Menu étudiant")!.id;
    const grillades = categories!.find(({ nom }) => nom === "Grillades du chef")!.id;
    const { data: produits } = await admin
      .from("produits")
      .insert([
        { restaurant_id: restaurant.id, categorie_id: etudiant, nom: "Formule midi", prix: 1500 },
        { restaurant_id: restaurant.id, categorie_id: grillades, nom: "Yassa", prix: 3000 },
        { restaurant_id: restaurant.id, categorie_id: grillades, nom: "Capitaine", prix: 4000 },
      ])
      .select("id, nom");
    const idProduit = (nom: string) => produits!.find((produit) => produit.nom === nom)!.id;

    // 1. Réglage dans le catalogue : du lundi au samedi, 12:00 – 14:00, puis un seul autre jour.
    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/catalogue`);
    const ligne = page
      .getByRole("listitem")
      .filter({ has: page.getByLabel("Nom de la catégorie Menu étudiant") });
    await expect(ligne.getByText("Toujours ouverte")).toBeVisible();
    await ligne.getByRole("button", { name: "Horaires de Menu étudiant" }).click();
    const fenetre = page.getByRole("dialog", { name: "Horaires : Menu étudiant" });
    // Les sept jours et les deux heures tiennent dans la fenêtre, même sur un téléphone.
    await expect(fenetre.getByRole("button", { name: "Dimanche" })).toBeInViewport({ ratio: 1 });
    expect(
      await fenetre
        .getByRole("group", { name: "Créneau 1" })
        .evaluate((bloc) => bloc.parentElement!.scrollWidth - bloc.parentElement!.clientWidth),
    ).toBeLessThanOrEqual(0);
    await fenetre.getByLabel("Ouvre à").fill("12");
    await fenetre.getByLabel("Ferme à").fill("14h");
    await fenetre.getByLabel("Ouvre à").click();
    await expect(fenetre.getByLabel("Ferme à")).toHaveValue("14:00");
    await fenetre.getByRole("button", { name: "Enregistrer les horaires" }).click();
    await expect(fenetre).toHaveCount(0);
    await expect(ligne.getByText("Du lundi au samedi, 12:00 – 14:00")).toBeVisible();

    // Fermée à coup sûr : seulement dans deux jours (Abidjan est à l'heure UTC).
    const jours = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
    const jourOuvert = jours[(((new Date().getUTCDay() + 6) % 7) + 2) % 7]!;
    await ligne.getByRole("button", { name: "Horaires de Menu étudiant" }).click();
    for (const jour of jours) {
      const bouton = fenetre.getByRole("button", { name: jour });
      const choisi = (await bouton.getAttribute("aria-pressed")) === "true";
      if (choisi !== (jour === jourOuvert)) await bouton.click();
    }
    await fenetre.getByLabel("Ouvre à").fill("26:00");
    await fenetre.getByRole("button", { name: "Enregistrer les horaires" }).click();
    await expect(fenetre.getByText("Heure invalide (ex. 11:30).")).toBeVisible();
    await fenetre.getByLabel("Ouvre à").fill("0000");
    await fenetre.getByLabel("Ferme à").fill("24h00");
    await fenetre.getByRole("button", { name: "Enregistrer les horaires" }).click();
    await expect(ligne.getByText(`${jourOuvert}, 00:00 – 00:00`)).toBeVisible();
    await expect(ligne.getByText("Fermée maintenant")).toBeVisible();

    // Un produit en rupture a le même voile.
    await admin.from("ruptures_stock").insert({
      restaurant_id: restaurant.id,
      cible_type: "produit",
      cible_id: idProduit("Capitaine"),
      motif: "Plus de poisson",
    });

    // 2. Caisse : la catégorie ouverte est choisie d'office, la fermée ne se vend pas.
    await page.goto(`/app/${restaurant.slug}/nouvelle-commande`);
    const onglets = page.getByRole("navigation", { name: "Catégories" });
    await expect(onglets.getByRole("button", { name: /Menu étudiant/ })).toContainText(BIENTOT);
    await expect(page.getByRole("button", { name: `Capitaine : ${BIENTOT}` })).toBeDisabled();
    await page.getByRole("button", { name: "Ajouter Yassa" }).click();
    await onglets.getByRole("button", { name: /Menu étudiant/ }).click();
    await expect(page.getByRole("button", { name: `Formule midi : ${BIENTOT}` })).toBeDisabled();

    // 3. Menu en ligne et borne.
    const client = await (await browser.newContext()).newPage();
    await client.goto(`/restaurants/${restaurant.slug}`);
    await expect(client.getByText(BIENTOT)).toHaveCount(2);
    await expect(client.getByRole("button", { name: "Ajouter Formule midi" })).toBeDisabled();
    await expect(client.getByRole("button", { name: "Ajouter Capitaine" })).toBeDisabled();
    await expect(client.getByRole("button", { name: "Ajouter Yassa" })).toBeEnabled();
    await client.goto(`/restaurants/${restaurant.slug}/produits/${idProduit("Formule midi")}`);
    await expect(client.getByText(BIENTOT, { exact: true })).toBeVisible();
    await expect(client.getByRole("button", { name: "Ajouter au panier" })).toHaveCount(0);
    await client.goto(`/restaurants/${restaurant.slug}/commander`);
    const rubriques = client.getByRole("navigation", { name: "Rubriques" });
    await expect(client.getByRole("button", { name: "Ajouter Yassa" })).toBeEnabled();
    await expect(client.getByRole("button", { name: `Capitaine : ${BIENTOT}` })).toBeDisabled();
    await expect(rubriques.getByRole("button", { name: /Menu étudiant/ })).toContainText(BIENTOT);
    await rubriques.getByRole("button", { name: /Menu étudiant/ }).click();
    await expect(client.getByRole("button", { name: `Formule midi : ${BIENTOT}` })).toBeDisabled();

    // 4. Les écrans restés ouverts se rouvrent tout seuls à l'heure dite, sans perdre le panier.
    await admin.from("disponibilites_produits").delete().eq("categorie_id", etudiant);
    const ouverture = new Date(Date.now() + 15_000);
    await admin.from("disponibilites_produits").insert({
      restaurant_id: restaurant.id,
      categorie_id: etudiant,
      jours_semaine: [1, 2, 3, 4, 5, 6, 7],
      heure_debut: ouverture.toISOString().slice(11, 19),
      heure_fin: new Date(ouverture.getTime() + 3_600_000).toISOString().slice(11, 19),
    });
    await client.reload();
    await rubriques.getByRole("button", { name: /Menu étudiant/ }).click();
    await expect(client.getByRole("button", { name: `Formule midi : ${BIENTOT}` })).toBeDisabled();
    await expect(client.getByRole("button", { name: "Ajouter Formule midi" })).toBeEnabled({
      timeout: 30_000,
    });
    await expect(rubriques.getByText(BIENTOT)).toHaveCount(0);
  });
});
