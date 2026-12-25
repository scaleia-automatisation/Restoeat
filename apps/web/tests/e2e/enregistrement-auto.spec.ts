import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("enregistrement automatique des réglages", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("clics rapides, coupure d'internet, refus et plage de vente", async ({ page }, infos) => {
    test.skip(infos.project.name === "tablette", "Testé sur ordinateur et mobile");
    test.setTimeout(120_000);

    const proprietaire = await creerCompteConfirme("auto", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Auto ${Date.now()}`);
    const admin = clientAdmin();
    const { data: produit } = await admin
      .from("produits")
      .insert({
        restaurant_id: restaurant.id,
        nom: "Bissap",
        prix: 500,
        temps_preparation_minutes: 12,
      })
      .select("id")
      .single();
    await admin.from("postes_preparation").insert(
      ["Cuisine", "Bar", "Froid"].map((nom, position) => ({
        restaurant_id: restaurant.id,
        nom,
        position,
        couleur: "#2563eb",
      })),
    );
    await admin.from("disponibilites_produits").insert({
      restaurant_id: restaurant.id,
      produit_id: produit!.id,
      jours_semaine: [1, 2],
      heure_debut: "07:00",
      heure_fin: "11:00",
    });
    const postesEnBase = async () => {
      const { data } = await admin
        .from("produits_postes")
        .select("postes_preparation(nom)")
        .eq("produit_id", produit!.id);
      return (data as unknown as { postes_preparation: { nom: string } }[])
        .map((ligne) => ligne.postes_preparation.nom)
        .sort();
    };

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    const fiche = `/app/${restaurant.slug}/catalogue/produits/${produit!.id}`;
    await page.goto(fiche);

    // Un temps réglé hors des tranches de la liste reste choisi et survit à l'enregistrement.
    const formulaireProduit = page.getByRole("form", { name: "Produit", exact: true });
    const temps = formulaireProduit.getByLabel("Temps de préparation");
    await expect(temps).toHaveValue("12");
    await expect(temps.getByRole("option")).toHaveText([
      "Par défaut",
      ...[5, 10, 12, 15, 20, 25, 30].map((minutes) => `${minutes} min`),
    ]);
    await formulaireProduit.getByRole("button", { name: "Enregistrer le produit" }).click();
    await expect(formulaireProduit.getByRole("status")).toBeVisible();
    const tempsEnBase = async () => {
      const { data } = await admin
        .from("produits")
        .select("temps_preparation_minutes")
        .eq("id", produit!.id)
        .single();
      return data!.temps_preparation_minutes as number | null;
    };
    expect(await tempsEnBase()).toBe(12);
    await temps.selectOption("Par défaut");
    await formulaireProduit.getByRole("button", { name: "Enregistrer le produit" }).click();
    await expect.poll(tempsEnBase).toBeNull();

    // 1. Des clics qui se suivent sans attendre : le dernier état gagne.
    const postes = page.getByRole("form", { name: "Postes du produit" });
    await expect(postes.getByRole("button")).toHaveCount(0);
    await postes.getByLabel("Cuisine").check();
    await postes.getByLabel("Bar").check();
    await postes.getByLabel("Froid").check();
    await postes.getByLabel("Cuisine").uncheck();
    await expect(postes.getByText("Enregistré.")).toBeVisible();
    expect(await postesEnBase()).toEqual(["Bar", "Froid"]);
    await expect(postes.getByLabel("Cuisine")).not.toBeChecked();
    await expect(postes.getByLabel("Froid")).toBeChecked();

    // 2. Sans internet : l'échec est dit, puis « Réessayer » enregistre.
    await page.context().setOffline(true);
    await postes.getByLabel("Bar").uncheck();
    await expect(postes.getByText("Non enregistré. Vérifiez internet.")).toBeVisible();
    await page.context().setOffline(false);
    await postes.getByRole("button", { name: "Réessayer" }).click();
    await expect(postes.getByText("Enregistré.", { exact: true })).toBeVisible();
    expect(await postesEnBase()).toEqual(["Froid"]);

    // 3. Plage de vente existante : jour au clic, heure en quittant le champ, erreur signalée.
    const plage = page
      .getByRole("list", { name: "Plages de vente" })
      .getByRole("form")
      .filter({ has: page.getByLabel("Lundi") });
    await plage.getByLabel("Mercredi").check();
    await expect(plage.getByText("Enregistré.")).toBeVisible();
    await plage.getByLabel("À", { exact: true }).fill("14");
    await plage.getByLabel("À", { exact: true }).blur();
    const plageEnBase = async () => {
      const { data } = await admin
        .from("disponibilites_produits")
        .select("jours_semaine, heure_debut, heure_fin")
        .eq("produit_id", produit!.id)
        .single();
      return data;
    };
    await expect
      .poll(plageEnBase)
      .toEqual({ jours_semaine: [1, 2, 3], heure_debut: "07:00:00", heure_fin: "14:00:00" });
    for (const jour of ["Lundi", "Mardi", "Mercredi"]) await plage.getByLabel(jour).uncheck();
    await expect(plage.getByText("Choisissez au moins un jour.")).toBeVisible();
    await plage.getByLabel("Dimanche").check();
    await expect(plage.getByText("Enregistré.", { exact: true })).toBeVisible();
    await page.reload();
    await expect(plage.getByRole("checkbox", { checked: true })).toHaveCount(1);
    await expect(plage.getByLabel("Dimanche")).toBeChecked();
    await page.getByRole("button", { name: "Supprimer la plage 07:00 – 14:00" }).click();
    await expect(page.getByRole("list", { name: "Plages de vente" })).toHaveCount(0);

    // 4. Réglages d'un écran : un texte part tout seul, une valeur refusée est expliquée.
    const { data: ecran } = await admin
      .from("ecrans")
      .insert({ restaurant_id: restaurant.id, nom: "Cuisine", type: "statut_client" })
      .select("id")
      .single();
    await page.goto(`/app/${restaurant.slug}/ecrans/${ecran!.id}`);
    const reglages = page.getByRole("form", { name: "Réglages de l'écran" });
    await reglages.getByLabel("Nom", { exact: true }).fill("Salle");
    await expect(page.getByRole("heading", { name: "Salle", exact: true })).toBeVisible();
    await reglages.getByLabel("Orange après").selectOption("30");
    await expect(
      reglages.getByText("Le seuil de retard doit dépasser le seuil d'alerte."),
    ).toBeVisible();
    await reglages.getByLabel("Rouge après").selectOption("40");
    await expect(reglages.getByText("Enregistré.", { exact: true })).toBeVisible();
    await reglages.getByRole("slider", { name: /cercle des teintes/ }).click();
    await expect(reglages.getByText("Enregistrement…")).toBeVisible({ timeout: 5_000 });
    await expect(reglages.getByText("Enregistré.", { exact: true })).toBeVisible();
    const { data: enregistre } = await admin
      .from("ecrans")
      .select("nom, parametres")
      .eq("id", ecran!.id)
      .single();
    expect(enregistre).toMatchObject({
      nom: "Salle",
      parametres: { seuilAlerte: 30, seuilRetard: 40, couleur: expect.stringMatching(/^#/) },
    });
  });
});
