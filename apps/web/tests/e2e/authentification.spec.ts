import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  codeRecu,
  creerCompteConfirme,
  emailUnique,
  lienRecu,
  MOT_DE_PASSE,
  seConnecter,
  seDeconnecterDeLaBarre,
  supabaseDisponible,
} from "./outils";

test.describe("authentification", () => {
  test.skip(!supabaseDisponible, "Base Supabase locale non démarrée");
  // Ces parcours envoient de vrais e-mails : un seul format d'écran suffit.
  test.beforeEach(({}, infos) => {
    test.skip(infos.project.name !== "ordinateur", "Parcours testé sur ordinateur");
  });

  test("inscription client : code par e-mail, choix du mot de passe, accueil connecté", async ({
    page,
  }) => {
    const email = emailUnique("inscription");

    await page.goto("/inscription");
    await page.getByLabel("Prénom").fill("Awa");
    await page.getByLabel("Nom", { exact: true }).fill("Ndiaye");
    // Indicatif et numéro sur la même ligne, Sénégal proposé par défaut.
    await expect(page.getByLabel("Indicatif du pays")).toHaveValue("SN");
    await page.getByLabel("Numéro de téléphone").fill("12ab");
    await page.getByLabel("E-mail").fill(email);
    await page.getByRole("button", { name: "Recevoir mon code" }).click();
    await expect(
      page.getByText("Le numéro ne peut contenir que des chiffres et des espaces."),
    ).toBeVisible();
    await expect(
      page.getByText("Acceptez les conditions d'utilisation et la politique de confidentialité."),
    ).toBeVisible();
    await expect(page.getByLabel("E-mail")).toHaveValue(email);

    await page.getByLabel("Indicatif du pays").selectOption("CI");
    await page.getByLabel("Numéro de téléphone").fill("07 00 00 00 00");
    await page.getByRole("checkbox", { name: /J'accepte les conditions d'utilisation/ }).check();
    await page.getByRole("button", { name: "Recevoir mon code" }).click();
    await expect(page).toHaveURL(/\/inscription\/code$/);
    await expect(page.getByRole("heading", { name: "Confirmez votre adresse" })).toBeVisible();

    const code = await codeRecu(email, "code de confirmation");
    await page.getByLabel("Code à 6 chiffres").fill(code === "000000" ? "111111" : "000000");
    await page.getByRole("button", { name: "Valider" }).click();
    await expect(page.getByText("Code incorrect.")).toBeVisible();
    await page.getByLabel("Code à 6 chiffres").fill(code);
    await page.getByRole("button", { name: "Valider" }).click();

    await expect(page).toHaveURL(/\/inscription\/mot-de-passe/);
    await expect(page.getByRole("heading", { name: "Choisis ton mot de passe" })).toBeVisible();
    await page.getByLabel("Mot de passe", { exact: true }).fill("court");
    await page.getByLabel("Confirmer le mot de passe").fill("court");
    await page.getByRole("button", { name: "Valider mon mot de passe" }).click();
    await expect(
      page.getByText("Le mot de passe doit contenir au moins 10 caractères."),
    ).toBeVisible();
    await page.getByLabel("Mot de passe", { exact: true }).fill(MOT_DE_PASSE);
    await page.getByLabel("Confirmer le mot de passe").fill(MOT_DE_PASSE);
    await page.getByRole("button", { name: "Valider mon mot de passe" }).click();

    // Arrivée sur l'accueil des restaurants, déjà connecté.
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/compte");
    await expect(page.getByRole("heading", { name: "Mon compte" })).toBeVisible();
    await expect(page.getByLabel("Prénom")).toHaveValue("Awa");
    await expect(page.getByLabel("Téléphone")).toHaveValue("+225 07 00 00 00 00");
    // La page du mot de passe ne sert plus une fois choisi.
    await page.goto("/inscription/mot-de-passe");
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/compte");
    await seDeconnecterDeLaBarre(page);
    await expect(page).toHaveURL(/\/connexion\?message=deconnecte$/);
    await seConnecter(page, email, "MauvaisMotDePasse1");
    await expect(page.getByText("Identifiant ou mot de passe incorrect.")).toBeVisible();
    await page.getByLabel("Mot de passe", { exact: true }).fill(MOT_DE_PASSE);
    await page.getByRole("button", { name: "Se connecter" }).click();
    // Un client revient sur l'accueil des restaurants.
    await expect(page).toHaveURL(/\/$/);

    // Un compte sans rôle Super Admin n'entre pas dans l'administration.
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/compte$/);
  });

  test("inscription d'un restaurateur : arrivée sur la création du restaurant", async ({
    page,
  }) => {
    const email = emailUnique("restaurateur");
    await page.goto("/inscription?suivant=/app");
    await page.getByLabel("Prénom").fill("Moussa");
    await page.getByLabel("Nom", { exact: true }).fill("Diop");
    await page.getByLabel("Numéro de téléphone").fill("77 000 00 00");
    await page.getByLabel("E-mail").fill(email);
    await page.getByRole("checkbox", { name: /J'accepte les conditions d'utilisation/ }).check();
    await page.getByRole("button", { name: "Recevoir mon code" }).click();
    await page.getByLabel("Code à 6 chiffres").fill(await codeRecu(email, "code de confirmation"));
    await page.getByRole("button", { name: "Valider" }).click();
    await page.getByLabel("Mot de passe", { exact: true }).fill(MOT_DE_PASSE);
    await page.getByLabel("Confirmer le mot de passe").fill(MOT_DE_PASSE);
    await page.getByRole("button", { name: "Valider mon mot de passe" }).click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: "Créez votre restaurant" })).toBeVisible();
  });

  test("une adresse déjà inscrite reçoit un avertissement et aucun compte en double", async ({
    page,
  }) => {
    const email = await creerCompteConfirme("deja-inscrit");
    await page.goto("/inscription");
    await page.getByLabel("Prénom").fill("Awa");
    await page.getByLabel("Nom", { exact: true }).fill("Ndiaye");
    await page.getByLabel("Numéro de téléphone").fill("77 000 00 00");
    await page.getByLabel("E-mail").fill(email);
    await page.getByRole("checkbox", { name: /J'accepte les conditions d'utilisation/ }).check();
    await page.getByRole("button", { name: "Recevoir mon code" }).click();
    // Même écran que pour une nouvelle adresse : la page ne révèle pas qui est inscrit.
    await expect(page).toHaveURL(/\/inscription\/code$/);
    await expect
      .poll(async () => {
        const recherche = await fetch(
          `${process.env.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
        );
        const { messages } = (await recherche.json()) as { messages: { Subject: string }[] };
        return messages.some((m) => m.Subject.includes("déjà un compte"));
      })
      .toBe(true);
    await page.getByLabel("Code à 6 chiffres").fill("123456");
    await page.getByRole("button", { name: "Valider" }).click();
    await expect(page.getByText("Code incorrect.")).toBeVisible();
  });

  test("mot de passe oublié puis nouveau mot de passe", async ({ page }) => {
    const email = emailUnique("oubli");
    const { error } = await clientAdmin().auth.admin.createUser({
      email,
      password: MOT_DE_PASSE,
      email_confirm: true,
      user_metadata: { prenom: "Moussa", nom: "Test" },
    });
    expect(error).toBeNull();

    await page.goto("/mot-de-passe-oublie");
    await page.getByLabel("E-mail").fill(email);
    await page.getByRole("button", { name: "Recevoir le lien" }).click();
    await expect(page.getByText("Si un compte existe avec cette adresse")).toBeVisible();

    await page.goto(await lienRecu(email, "Réinitialisation"));
    await expect(page).toHaveURL(/\/nouveau-mot-de-passe$/);
    await page.getByLabel("Nouveau mot de passe").fill("NouveauMotDePasse2027");
    await page.getByLabel("Confirmer le mot de passe").fill("NouveauMotDePasse2027");
    await page.getByRole("button", { name: "Enregistrer le mot de passe" }).click();
    await expect(page.getByText("Votre mot de passe a été modifié.")).toBeVisible();

    await seDeconnecterDeLaBarre(page);
    await seConnecter(page, email, MOT_DE_PASSE);
    await expect(page.getByText("Identifiant ou mot de passe incorrect.")).toBeVisible();
    await seConnecter(page, email, "NouveauMotDePasse2027");
    await expect(page).toHaveURL(/\/app$/);
  });

  test("un lien de confirmation invalide est refusé proprement", async ({ page }) => {
    await page.goto("/auth/confirmation?token_hash=faux&type=email");
    await expect(page.getByText("Ce lien n'est plus valide.")).toBeVisible();
  });

  test("les tentatives répétées sont bloquées", async ({ page }) => {
    const email = emailUnique("blocage");
    for (let essai = 0; essai < 5; essai++) {
      await seConnecter(page, email, `Mauvais${essai}motdepasse`);
      await expect(page.getByText("Identifiant ou mot de passe incorrect.")).toBeVisible();
    }
    await seConnecter(page, email, "EncoreUnEssai123");
    await expect(page.getByText("Trop de tentatives de connexion.")).toBeVisible();
  });

  test("le Super Admin valide un code reçu par e-mail à chaque connexion", async ({ page }) => {
    test.setTimeout(120_000);
    const email = emailUnique("superadmin");
    const admin = clientAdmin();
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: MOT_DE_PASSE,
      email_confirm: true,
      user_metadata: { prenom: "Super", nom: "Admin" },
    });
    expect(error).toBeNull();
    const { error: erreurRole } = await admin
      .from("utilisateurs_roles")
      .insert({ utilisateur_id: data.user!.id, role: "super_admin" });
    expect(erreurRole).toBeNull();

    // Connexion : un code part par e-mail, l'administration reste fermée sans lui.
    await seConnecter(page, email);
    await expect(page).toHaveURL(/\/connexion\/double-authentification/);
    await expect(page.getByText("Saisissez le code à 6 chiffres envoyé à")).toBeVisible();
    const premierCode = await codeRecu(email);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/connexion\/double-authentification/);

    await page.getByLabel("Code à 6 chiffres").fill(premierCode === "000000" ? "111111" : "000000");
    await page.getByRole("button", { name: "Valider" }).click();
    await expect(page.getByText("Code incorrect.")).toBeVisible();

    // Pas de renvoi en rafale, puis un nouveau code remplace l'ancien.
    await page.getByRole("button", { name: "Renvoyer un code" }).click();
    await expect(page.getByText("Patientez 30 secondes")).toBeVisible();
    await page.waitForTimeout(31_000);
    await page.getByRole("button", { name: "Renvoyer un code" }).click();
    await expect(page.getByText("Un nouveau code vient de vous être envoyé.")).toBeVisible();
    const nouveauCode = await codeRecu(email);
    if (nouveauCode !== premierCode) {
      // Le message « Code incorrect » est encore affiché depuis le premier essai : on attend la
      // réponse du serveur avant de saisir le bon code.
      await page.getByLabel("Code à 6 chiffres").fill(premierCode);
      await Promise.all([
        page.waitForResponse((reponse) => reponse.request().method() === "POST"),
        page.getByRole("button", { name: "Valider" }).click(),
      ]);
      await expect(page.getByText("Code incorrect.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Valider" })).toBeEnabled();
    }
    await page.getByLabel("Code à 6 chiffres").fill(nouveauCode);
    await page.getByRole("button", { name: "Valider" }).click();
    await expect(page).toHaveURL((adresse) => adresse.pathname === "/admin");
    await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();

    // Reconnexion : nouvelle session, nouveau code.
    await seDeconnecterDeLaBarre(page);
    await seConnecter(page, email);
    await expect(page).toHaveURL(/\/connexion\/double-authentification/);
    await page.getByLabel("Code à 6 chiffres").fill(await codeRecu(email));
    await page.getByRole("button", { name: "Valider" }).click();
    await expect(page).toHaveURL((adresse) => adresse.pathname === "/admin");

    // La connexion Super Admin est inscrite au journal.
    const { data: journal } = await admin
      .from("journaux_activite")
      .select("action")
      .eq("acteur_id", data.user!.id);
    expect(journal?.map((ligne) => ligne.action)).toEqual(
      expect.arrayContaining(["auth.connexion_super_admin"]),
    );
  });

  test("une connexion Super Admin inachevée n'enferme pas l'espace restaurant", async ({
    page,
  }) => {
    const email = emailUnique("superadmin-inacheve");
    const admin = clientAdmin();
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: MOT_DE_PASSE,
      email_confirm: true,
      user_metadata: { prenom: "Super", nom: "Admin" },
    });
    expect(error).toBeNull();
    await admin
      .from("utilisateurs_roles")
      .insert({ utilisateur_id: data.user!.id, role: "super_admin" });

    // Mot de passe saisi, code jamais saisi : « Espace restaurant » ouvre la page de connexion.
    await seConnecter(page, email);
    await expect(page).toHaveURL(/\/connexion\/double-authentification/);
    await page.goto("/app");
    await expect(page).toHaveURL((adresse) => adresse.pathname === "/connexion");
    await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible();

    // Sur l'écran du code, on peut abandonner pour se connecter avec un autre compte.
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/connexion\/double-authentification/);
    await page.getByRole("button", { name: "Se connecter avec un autre compte" }).click();
    await expect(page).toHaveURL((adresse) => adresse.pathname === "/connexion");
    await page.goto("/admin");
    await expect(page).toHaveURL((adresse) => adresse.pathname === "/connexion");
  });
});

// Le bouton « œil » ne dépend pas de la base : testé sur tous les formats d'écran.
test("l'œil affiche puis masque le mot de passe, au clic comme au clavier", async ({ page }) => {
  await page.goto("/connexion");
  const champ = page.getByLabel("Mot de passe", { exact: true });
  await champ.fill("MonSecret2026");
  await expect(champ).toHaveAttribute("type", "password");

  const afficher = page.getByRole("button", { name: "Afficher le mot de passe" });
  await expect(afficher).toHaveAttribute("aria-pressed", "false");
  await afficher.click();
  await expect(champ).toHaveAttribute("type", "text");
  await expect(champ).toHaveValue("MonSecret2026");

  const masquer = page.getByRole("button", { name: "Masquer le mot de passe" });
  await expect(masquer).toHaveAttribute("aria-pressed", "true");
  await masquer.focus();
  await page.keyboard.press("Enter");
  await expect(champ).toHaveAttribute("type", "password");
  // Le bouton ne soumet pas le formulaire.
  await expect(page).toHaveURL(/\/connexion/);
});
