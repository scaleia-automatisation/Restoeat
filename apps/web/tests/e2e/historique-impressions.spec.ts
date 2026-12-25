import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("historique des impressions", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("un jour à la fois, et réimpression depuis un jour passé", async ({ page }) => {
    test.setTimeout(120_000);
    const proprietaire = await creerCompteConfirme("histo-impression", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Impressions ${Date.now()}`);
    const admin = clientAdmin();
    // La journée commence à 4 h : un ticket de 2 h du matin appartient à la veille.
    await admin
      .from("restaurants")
      .update({ heure_debut_journee: "04:00" })
      .eq("id", restaurant.id);
    const { data: aujourdhui } = await admin.rpc("jour_service", { restaurant: restaurant.id });
    const jour = (decalage: number) =>
      new Date(Date.parse(`${aujourdhui}T00:00:00Z`) + decalage * 86_400_000)
        .toISOString()
        .slice(0, 10);
    const { data: imprimante } = await admin
      .from("imprimantes")
      .insert({ restaurant_id: restaurant.id, nom: "Caisse", adresse_ip: "192.168.1.50" })
      .select("id")
      .single();
    const { data: commandes, error: erreurCommandes } = await admin
      .from("commandes")
      .insert(
        [0, -1, -3].map((decalage, index) => ({
          restaurant_id: restaurant.id,
          numero: index + 1,
          jour_service: jour(decalage),
          mode: "emporter",
          statut: "recuperee",
          statut_paiement: "payee",
          total: 3000,
          total_tva: 0,
          remise: 0,
          montant_paye: 3000,
          cle_idempotence: `impression-${index + 1}`,
        })),
      )
      .select("id, numero");
    expect(erreurCommandes).toBeNull();
    const impression = (numero: number, creeLe: string, statut = "imprime") => ({
      restaurant_id: restaurant.id,
      imprimante_id: imprimante!.id,
      commande_id: commandes!.find((commande) => commande.numero === numero)?.id ?? null,
      document: "ticket_client",
      contenu: {
        document: "ticket_client",
        restaurant: "Chez Awa",
        fuseau: "Africa/Abidjan",
        devise: "XOF",
        numero,
        numero_affiche: "E1",
        mode: "emporter",
        cree_le: creeLe,
        lignes: [{ quantite: 1, nom: `Burger ${numero}` }],
        total: 3000,
      },
      cle_unicite: `e2e:${restaurant.id}:${numero}`,
      statut,
      cree_le: creeLe,
    });
    const { error } = await admin
      .from("files_impression")
      .insert([
        impression(1, new Date().toISOString()),
        impression(2, `${jour(-1)}T12:10:00Z`),
        impression(50, `${jour(0)}T02:00:00Z`),
        impression(3, `${jour(-3)}T13:00:00Z`, "a_verifier"),
        ...Array.from({ length: 51 }, (_, i) =>
          impression(100 + i, `${jour(-2)}T12:${String(i).padStart(2, "0")}:00Z`),
        ),
      ]);
    expect(error).toBeNull();

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/app/${restaurant.slug}/imprimantes`);
    const liste = page.getByRole("list", { name: "Historique des impressions" });
    const lignes = liste.locator(":scope > li");
    const jours = page.getByRole("navigation", { name: "Jour des impressions" });
    const capture = async (nom: string) => {
      if (!process.env.CAPTURES) return;
      await page.setViewportSize({ width: page.viewportSize()!.width, height: 2000 });
      await page.locator("#historique-impressions").screenshot({
        path: `${process.env.CAPTURES}/${nom}-${test.info().project.name}.png`,
      });
    };

    // Aujourd'hui par défaut, sans jour suivant.
    await expect(lignes).toHaveCount(1);
    await expect(liste).toContainText("Bon de commande client n° E1");
    await expect(page.getByRole("link", { name: "Jour suivant" })).toHaveCount(0);
    await expect(page.getByText(/1 impression à vérifier le/)).toBeVisible();
    await capture("1-aujourdhui");

    // Hier : le ticket de 2 h du matin en fait partie.
    await page.getByRole("link", { name: "Jour précédent" }).click();
    await expect(page.getByRole("heading", { name: /^Hier, / })).toBeVisible();
    await expect(lignes).toHaveCount(2);
    await lignes.last().getByText("Aperçu").click();
    await expect(lignes.last().locator("pre")).toContainText("Burger 2");

    // Réimprimer depuis hier : confirmation sur place, duplicata rangé aujourd'hui.
    await lignes
      .last()
      .getByRole("button", { name: /^Réimprimer/ })
      .click();
    await expect(lignes.last()).toContainText("Réimpression envoyée.");
    await expect(lignes).toHaveCount(2);
    await capture("2-hier");
    await jours.getByRole("link", { name: "Aujourd'hui" }).click();
    await expect(lignes).toHaveCount(2);
    await expect(lignes.first()).toContainText("Duplicata");
    await lignes.first().getByText("Aperçu").click();
    await expect(lignes.first().locator("pre")).toContainText("DUPLICATA");
    await expect(lignes.first().locator("pre")).toContainText("Burger 2");

    // Une journée chargée se lit page par page.
    await jours.getByRole("link", { name: "Avant-hier" }).click();
    await expect(page.getByText("51 impressions", { exact: true })).toBeVisible();
    await expect(lignes).toHaveCount(50);
    await page.getByRole("link", { name: "Page 2", exact: true }).click();
    await expect(lignes).toHaveCount(1);

    // Une date au choix, puis un jour vide.
    const date = page.getByRole("form", { name: "Choisir le jour des impressions" });
    await date.getByLabel("Choisir une date").fill(jour(-3));
    await date.getByRole("button", { name: "Voir" }).click();
    await expect(lignes).toHaveCount(1);
    await expect(liste).toContainText("À vérifier");
    await page.getByRole("link", { name: "Jour précédent" }).click();
    await expect(page.getByText("Aucune impression ce jour-là.")).toBeVisible();
  });
});
