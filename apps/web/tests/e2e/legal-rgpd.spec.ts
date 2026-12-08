import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  connecterSuperAdmin,
  creerCompteConfirme,
  emailUnique,
  seConnecter,
  supabaseDisponible,
} from "./outils";

test.describe("Pages légales", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("Les pages légales sont accessibles depuis le pied de page", async ({ page }) => {
    await page.goto("/");
    const liens = page.getByRole("navigation", { name: "Informations légales" });
    await liens.getByRole("link", { name: "Mentions légales" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Mentions légales" })).toBeVisible();
    for (const [lien, titre] of [
      ["Conditions d'utilisation", "Conditions générales d'utilisation"],
      [
        "Conditions de vente (restaurants)",
        "Conditions générales de vente (abonnements restaurants)",
      ],
      ["Confidentialité", "Politique de confidentialité"],
      ["Cookies", "Cookies et consentement"],
      ["Mes données personnelles", "Exercer mes droits sur mes données"],
    ] as const) {
      await page
        .getByRole("navigation", { name: "Informations légales" })
        .getByRole("link", { name: lien, exact: true })
        .click();
      await expect(page.getByRole("heading", { level: 1, name: titre })).toBeVisible();
    }
  });
});

test.describe("Droits sur les données", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");

  test("Demande d'un visiteur traitée par le Super Admin", async ({ page, browser }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours testé sur ordinateur");
    test.setTimeout(120_000);
    const email = emailUnique("rgpd");

    const visiteur = await (await browser.newContext()).newPage();
    await visiteur.goto("/donnees-personnelles");
    await visiteur.getByLabel("Type de demande").selectOption("acces");
    await visiteur.getByLabel("Précisez votre demande").fill("Quelles données avez-vous sur moi ?");
    await visiteur.getByRole("button", { name: "Envoyer ma demande" }).click();
    await expect(visiteur.getByText("Indiquez votre adresse e-mail")).toBeVisible();
    await expect(visiteur.getByLabel("Précisez votre demande")).toHaveValue(
      "Quelles données avez-vous sur moi ?",
    );
    await visiteur.getByLabel("Votre e-mail").fill(email);
    await visiteur.getByRole("button", { name: "Envoyer ma demande" }).click();
    await expect(visiteur.getByText("Votre demande est enregistrée.")).toBeVisible();

    await connecterSuperAdmin(page);
    await page.goto("/admin/donnees-personnelles");
    const demande = page
      .getByRole("list", { name: "Demandes à traiter" })
      .getByRole("listitem")
      .filter({ hasText: email });
    await expect(demande.getByText("Quelles données avez-vous sur moi ?")).toBeVisible();
    await demande.getByLabel("Statut").selectOption("refusee");
    await demande.getByRole("button", { name: "Enregistrer" }).click();
    await expect(demande.getByText("Expliquez le motif du refus.")).toBeVisible();
    await demande.getByLabel("Statut").selectOption("traitee");
    await demande.getByLabel(/Réponse envoyée/).fill("Export envoyé par e-mail.");
    await demande.getByRole("button", { name: "Enregistrer" }).click();
    // Traitée, la demande quitte la liste à traiter et passe dans les demandes clôturées.
    await expect(
      page.getByRole("list", { name: "Demandes à traiter" }).getByText(email),
    ).toHaveCount(0);
    await expect(
      page
        .getByRole("list", { name: "Demandes clôturées" })
        .getByRole("listitem")
        .filter({ hasText: email }),
    ).toContainText("Traitée");
  });

  test("Un client télécharge ses données puis supprime son compte", async ({ page }, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours testé sur ordinateur");
    test.setTimeout(120_000);
    const email = await creerCompteConfirme("supprime", "Fatou");

    await seConnecter(page, email);
    await page.waitForURL((url) => !url.pathname.startsWith("/connexion"));
    await page.goto("/compte");
    await page.getByRole("link", { name: "Gérer mes données" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Mes données" })).toBeVisible();

    // Compte créé sans case cochée : la nouvelle version des CGU est proposée.
    await page.getByRole("button", { name: "J'accepte les nouvelles conditions" }).click();
    await expect(page.getByText(/Vous avez accepté la version de/)).toBeVisible();

    const telechargement = page.waitForEvent("download");
    await page.getByRole("link", { name: "Télécharger mes données" }).click();
    const fichier = await telechargement;
    expect(fichier.suggestedFilename()).toMatch(/^mes-donnees-restoeat-\d{4}-\d{2}-\d{2}\.json$/);
    const contenu = JSON.parse((await (await fichier.createReadStream()).toArray()).join("")) as {
      compte: { email: string; prenom: string };
    };
    expect(contenu.compte).toMatchObject({ email, prenom: "Fatou" });

    await page.getByRole("button", { name: "Supprimer définitivement mon compte" }).click();
    await expect(page.getByText("Recopiez le mot SUPPRIMER pour confirmer.")).toBeVisible();
    await page.getByLabel("Pour confirmer, écrivez SUPPRIMER").fill("supprimer");
    await page.getByRole("button", { name: "Supprimer définitivement mon compte" }).click();
    await expect(page).toHaveURL(/\/connexion\?message=compte-supprime/);
    await expect(page.getByText("Votre compte est supprimé.")).toBeVisible();

    // Plus de connexion possible, et le profil est anonymisé.
    await seConnecter(page, email);
    await expect(page.getByText("Identifiant ou mot de passe incorrect.")).toBeVisible();
    const { data } = await clientAdmin()
      .from("utilisateurs")
      .select("nom, supprime_le")
      .eq("prenom", "")
      .eq("nom", "Compte supprimé")
      .not("supprime_le", "is", null)
      .limit(1);
    expect(data?.length).toBe(1);
  });
});
