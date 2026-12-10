import { expect, test } from "@playwright/test";
import {
  clientAdmin,
  codeRecu,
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

  test("inscription, confirmation par e-mail, profil, déconnexion et reconnexion", async ({
    page,
  }) => {
    const email = emailUnique("inscription");

    await page.goto("/inscription");
    await page.getByLabel("Prénom").fill("Awa");
    await page.getByLabel("Nom", { exact: true }).fill("Ndiaye");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Mot de passe", { exact: true }).fill("court");
    await page.getByLabel("Confirmer le mot de passe").fill("court");
    await page.getByRole("button", { name: "Créer mon compte" }).click();
    await expect(
      page.getByText("Le mot de passe doit contenir au moins 10 caractères."),
    ).toBeVisible();
    await expect(page.getByLabel("E-mail")).toHaveValue(email);

    await page.getByLabel("Mot de passe", { exact: true }).fill(MOT_DE_PASSE);
    await page.getByLabel("Confirmer le mot de passe").fill(MOT_DE_PASSE);
    await expect(
      page.getByText("Acceptez les conditions d'utilisation et la politique de confidentialité."),
    ).toBeVisible();
    await page.getByRole("checkbox", { name: /J'accepte les conditions d'utilisation/ }).check();
    await page.getByRole("button", { name: "Créer mon compte" }).click();
    await expect(page.getByText(`Un e-mail de confirmation a été envoyé à ${email}`)).toBeVisible();

    // Avant confirmation, la connexion est refusée avec un message clair.
    await seConnecter(page, email);
    await expect(page.getByText("Votre adresse e-mail n'est pas encore confirmée")).toBeVisible();

    await page.goto(await lienRecu(email, "Confirmez"));
    await expect(page).toHaveURL(/\/compte$/);
    await expect(page.getByRole("heading", { name: "Mon compte" })).toBeVisible();
    await expect(page.getByLabel("Prénom")).toHaveValue("Awa");

    await page.getByLabel("Téléphone").fill("+221 77 000 00 00");
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Profil enregistré.")).toBeVisible();

    await seDeconnecterDeLaBarre(page);
    await expect(page).toHaveURL(/\/connexion\?message=deconnecte$/);
    await page.goto("/compte");
    await expect(page).toHaveURL(/\/connexion\?suivant=%2Fcompte$/);

    await seConnecter(page, email, "MauvaisMotDePasse1");
    await expect(page.getByText("Identifiant ou mot de passe incorrect.")).toBeVisible();
    await page.getByLabel("Mot de passe", { exact: true }).fill(MOT_DE_PASSE);
    await page.getByRole("button", { name: "Se connecter" }).click();
    // Sans restaurant, l'arrivée se fait sur la création du restaurant.
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: "Créez votre restaurant" })).toBeVisible();
    await page.goto("/compte");
    await expect(page.getByLabel("Téléphone")).toHaveValue("+221 77 000 00 00");

    // Un compte sans rôle Super Admin n'entre pas dans l'administration.
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/compte$/);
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
    await expect(page.getByText("Patientez une minute")).toBeVisible();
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
