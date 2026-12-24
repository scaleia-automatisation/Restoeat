import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {
  clientAdmin,
  creerCompteConfirme,
  creerRestaurantPour,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("Alertes de nouvelles commandes", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("Une commande passée par QR code s'annonce dans l'espace du restaurant", async ({
    page,
  }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours testé sur ordinateur");
    test.setTimeout(120_000);

    const proprietaire = await creerCompteConfirme("alerte", "Awa");
    const restaurant = await creerRestaurantPour(proprietaire, `Alerte ${Date.now()}`);
    const admin = clientAdmin();
    // La commande par QR code demande une vitrine publique.
    await admin
      .from("restaurants")
      .update({ presence_marketplace: "vitrine" })
      .eq("id", restaurant.id);
    await admin.from("horaires_restaurants").insert(
      [1, 2, 3, 4, 5, 6, 7].map((jour) => ({
        restaurant_id: restaurant.id,
        mode: "sur_place",
        jour_semaine: jour,
        heure_ouverture: "00:00",
        heure_fermeture: "23:59",
      })),
    );
    const { data: produit } = await admin
      .from("produits")
      .insert({ restaurant_id: restaurant.id, nom: "Alloco", prix: 1500 })
      .select("id")
      .single();
    const { data: table } = await admin
      .from("tables_restaurant")
      .insert({ restaurant_id: restaurant.id, nom: "9" })
      .select("qr_jeton")
      .single();

    await seConnecter(page, proprietaire);
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}`));
    // Le son se choisit sur chaque appareil et reste en mémoire.
    await page.getByLabel("Son des nouvelles commandes").selectOption("voix");
    await page.reload();
    await expect(page.getByLabel("Son des nouvelles commandes")).toHaveValue("voix");

    // Un client anonyme commande à la table 9.
    const visiteur = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data: commande, error } = await visiteur.rpc("commander_par_qr", {
      jeton: (table as { qr_jeton: string }).qr_jeton,
      contenu: {
        cle: randomUUID(),
        client: { prenom: "Ibou" },
        lignes: [{ produit_id: (produit as { id: string }).id, quantite: 1 }],
      },
    });
    expect(error).toBeNull();
    const numero = (commande as { numero: number }).numero;

    const alerte = page.getByRole("status").filter({ hasText: "Nouvelle commande" });
    await expect(alerte).toContainText(`n° ${numero} · Sur place`, { timeout: 30_000 });
    await alerte.getByRole("link", { name: "Voir les commandes" }).click();
    await expect(page).toHaveURL(new RegExp(`/app/${restaurant.slug}/commandes`));
  });
});
