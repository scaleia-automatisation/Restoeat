import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  clientConnecte,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("écran cuisine", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("repères, paiement en direct, blocs de même taille, pages et suppression", async ({
    page,
  }, infos) => {
    test.setTimeout(120_000);
    const proprietaire = await creerCompteConfirme("ecran", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Cuisine ${Date.now()}`);
    const admin = clientAdmin();
    const { data: produits } = await admin
      .from("produits")
      .insert([
        { restaurant_id: restaurant.id, nom: "Burger maison", prix: 3000 },
        { restaurant_id: restaurant.id, nom: "Jus de bissap", prix: 500 },
      ])
      .select("id, nom");
    const idProduit = (nom: string) => produits!.find((produit) => produit.nom === nom)!.id;
    const { data: etapes } = await admin
      .from("etapes_composition")
      .insert(
        ["Cuisson", "Sauce"].map((titre, rang) => ({
          restaurant_id: restaurant.id,
          produit_id: idProduit("Burger maison"),
          type: "composition",
          titre,
          position: rang + 1,
        })),
      )
      .select("id, titre");
    const idEtape = (titre: string) => etapes!.find((etape) => etape.titre === titre)!.id;
    const { data: choix, error: erreurChoix } = await admin
      .from("choix_composition")
      .insert([
        { restaurant_id: restaurant.id, etape_id: idEtape("Cuisson"), nom: "À point" },
        { restaurant_id: restaurant.id, etape_id: idEtape("Sauce"), nom: "Mayo" },
        { restaurant_id: restaurant.id, etape_id: idEtape("Sauce"), nom: "Ketchup" },
      ])
      .select("id, nom");
    expect(erreurChoix).toBeNull();
    const idChoix = (nom: string) => choix!.find((candidat) => candidat.nom === nom)!.id;
    const { data: ecran } = await admin
      .from("ecrans")
      .insert({ restaurant_id: restaurant.id, nom: "Cuisine" })
      .select("id")
      .single();
    await admin
      .from("modes_commande")
      .update({ actif: true })
      .eq("restaurant_id", restaurant.id)
      .in("mode", ["sur_place", "emporter", "click_collect"]);

    // Dix commandes, numérotées par mode.
    const numeros = ["S1", "E1", "E2", "S2", "E3", "E4", "S3", "E5", "E6", "S4"];
    const caisse = await clientConnecte(proprietaire);
    const modes = ["sur_place", "emporter", "click_collect"];
    const commandes: string[] = [];
    for (let rang = 0; rang < 10; rang++) {
      const { data, error } = await caisse.rpc("creer_commande", {
        restaurant: restaurant.id,
        contenu: {
          cle: `cuisine-${rang}-${Date.now()}`,
          mode: modes[rang % 3],
          client: { prenom: ["Awa", "Kofi", "Fatou"][rang % 3] },
          lignes: [
            {
              produit_id: idProduit("Burger maison"),
              quantite: (rang % 2) + 1,
              options: ["Ketchup", "Mayo", "À point"].map((nom) => ({
                choix_id: idChoix(nom),
                quantite: 1,
              })),
            },
            { produit_id: idProduit("Jus de bissap"), quantite: 1 },
          ],
        },
      });
      expect(error).toBeNull();
      commandes.push((data as { id: string }[])[0]!.id);
    }
    const modifier = async (rang: number, valeurs: object) => {
      const { error } = await admin.from("commandes").update(valeurs).eq("id", commandes[rang]!);
      expect(error).toBeNull();
    };
    await modifier(2, { origine: "marketplace", statut_paiement: "payee" });
    await modifier(4, { origine: "marketplace", mode: "livraison" });
    // Heures demandées, dans deux jours pour ne pas dépendre de l'heure du test.
    const demandee = new Date(Date.now() + 2 * 86_400_000).toISOString();
    await modifier(1, { heure_souhaitee: demandee });
    await modifier(4, { heure_souhaitee: demandee, adresse_livraison: "Rue 12, Médina" });

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    await page.goto(`/ecran/${ecran!.id}`);

    // 1. Les plus anciennes d'abord, dans l'ordre : 2 rangées de 3 sur tablette, 8 commandes ailleurs.
    const parPage = infos.project.name === "tablette" ? 6 : 8;
    const reste = 10 - parPage;
    const liste = page.getByRole("list", { name: "Commandes en préparation" });
    const cartes = liste.getByRole("listitem", { name: /^Commande [LES]\d+$/ });
    await expect(cartes).toHaveCount(parPage);
    await expect(cartes.first()).toHaveAccessibleName("Commande S1");
    await expect(cartes.last()).toHaveAccessibleName(`Commande ${numeros[parPage - 1]}`);
    await expect(page.getByText("Page 1 sur 2")).toBeVisible();
    // Tous les blocs ont la même taille ; ils tiennent sur 2 rangées dès la tablette.
    const blocs = await cartes.evaluateAll((elements) =>
      elements.map((element) => {
        const { top, width, height } = element.getBoundingClientRect();
        return { haut: Math.round(top), taille: `${Math.round(width)} × ${Math.round(height)}` };
      }),
    );
    expect(new Set(blocs.map((bloc) => bloc.taille)).size).toBe(1);
    expect(new Set(blocs.map((bloc) => bloc.haut)).size).toBe(
      infos.project.name === "mobile" ? parPage : 2,
    );
    // Le contenu défile dans son bloc, vers le bas puis vers le haut (sur téléphone, tout tient).
    if (infos.project.name !== "mobile") {
      const contenu = page.getByRole("group", { name: "Contenu de la commande E1", exact: true });
      const descendre = cartes.nth(1).getByRole("button", { name: "Voir la suite de la commande" });
      const remonter = cartes.nth(1).getByRole("button", { name: "Remonter dans la commande" });
      const dernierProduit = contenu.getByRole("button", { name: /^Jus de bissap prêt/ });
      await expect(remonter).toBeDisabled();
      while (await descendre.isEnabled()) {
        await descendre.click();
        await page.waitForTimeout(500);
      }
      await expect(dernierProduit).toBeInViewport();
      while (await remonter.isEnabled()) {
        await remonter.click();
        await page.waitForTimeout(500);
      }
      await expect(contenu.getByText("Kofi", { exact: true })).toBeInViewport({ ratio: 1 });
    }
    const debord = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(debord).toBeLessThanOrEqual(0);

    // 2. Repères : mode, marketplace, paiement. Choix dans l'ordre des étapes.
    const carte = (numero: string) =>
      liste.getByRole("listitem", { name: `Commande ${numero}`, exact: true });
    const reperes = (numero: string) => carte(numero).getByRole("list", { name: "Repères" });
    await expect(reperes("S1")).toHaveText("Sur placeNon payé");
    await expect(reperes("E1")).toHaveText("À emporterNon payé");
    await expect(reperes("E2")).toHaveText("Market placeÀ emporterPayé");
    await expect(reperes("E3")).toHaveText("Market placeLivraisonNon payé");
    await expect(carte("S1").getByRole("list", { name: "Choix pour Burger maison" })).toHaveText(
      "À pointKetchup, Mayo",
    );
    await page.screenshot({ path: infos.outputPath("page-1.png"), fullPage: true });

    await expect(carte("S1").getByText(/^(Retrait|Livraison) (à|le) /)).toHaveCount(0);
    await expect(carte("E1").getByText(/^Retrait le /)).toBeVisible();
    await expect(carte("E3").getByText(/^Livraison le /)).toBeVisible();
    await expect(page.getByText("Rue 12, Médina")).toHaveCount(0);

    // 3. Le paiement passe au vert sans recharger la page.
    await modifier(0, { statut_paiement: "payee" });
    await expect(reperes("S1")).toHaveText("Sur placePayé", { timeout: 20_000 });

    // 4. Page suivante, puis retour.
    await page.getByRole("button", { name: `Commandes suivantes (${reste})` }).click();
    await expect(cartes).toHaveCount(reste);
    await expect(cartes.first()).toHaveAccessibleName(`Commande ${numeros[parPage]}`);
    // Une page presque vide garde la même taille de bloc.
    const seul = (await cartes.first().boundingBox())!;
    expect(`${Math.round(seul.width)} × ${Math.round(seul.height)}`).toBe(blocs[0]!.taille);
    await page.getByRole("button", { name: `Commandes précédentes (${parPage})` }).click();
    await expect(cartes).toHaveCount(parPage);

    // 5. Agrandir une commande, valider un produit, puis refermer : l'écran revient comme avant.
    await page.getByRole("button", { name: `Commandes suivantes (${reste})` }).click();
    await page.getByRole("button", { name: "Agrandir la commande E6", exact: true }).click();
    const grande = page
      .getByRole("list", { name: "Commande agrandie" })
      .getByRole("listitem", { name: "Commande E6", exact: true });
    await expect(grande).toBeVisible();
    await expect(liste).toHaveCount(0);
    await expect(page.getByText("9 autres commandes en attente")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Supprimer la commande/ })).toHaveCount(0);
    await grande.getByRole("button", { name: "Jus de bissap prêt (commande E6)" }).click();
    await page.getByRole("button", { name: "Confirmer", exact: true }).click();
    await expect(grande.getByText("Prêt", { exact: true })).toBeVisible();
    await page.screenshot({ path: infos.outputPath("agrandie.png"), fullPage: true });
    await grande.getByRole("button", { name: "Refermer la commande E6" }).click();
    await expect(grande).toHaveCount(0);
    await expect(cartes).toHaveCount(reste);
    await page.getByRole("button", { name: `Commandes précédentes (${parPage})` }).click();

    // 6. La croix demande confirmation ; la commande suivante prend la place libre.
    await page.getByRole("button", { name: "Supprimer la commande S1", exact: true }).click();
    const fenetre = page.getByRole("dialog", { name: "Supprimer la commande n° S1 ?" });
    await expect(fenetre).toContainText("Le client a déjà payé");
    await page.screenshot({ path: infos.outputPath("confirmation.png") });
    await fenetre.getByRole("button", { name: "Non, garder" }).click();
    await expect(carte("S1")).toBeVisible();
    await page.getByRole("button", { name: "Supprimer la commande S1", exact: true }).click();
    await fenetre.getByRole("button", { name: "Oui, supprimer" }).click();
    await expect(carte("S1")).toHaveCount(0);
    await expect(cartes.last()).toHaveAccessibleName(`Commande ${numeros[parPage]}`);
    const { data: annulee } = await admin
      .from("commandes")
      .select("statut")
      .eq("id", commandes[0]!)
      .single();
    expect(annulee!.statut).toBe("annulee");
  });
});
