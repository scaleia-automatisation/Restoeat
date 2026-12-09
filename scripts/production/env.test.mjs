import assert from "node:assert/strict";
import { test } from "node:test";
import { analyserEnv, verifierProduction } from "./env.mjs";

test("analyse un fichier de clés avec commentaires et guillemets", () => {
  assert.deepEqual(
    analyserEnv("# commentaire\nA=1\nB=\"deux = 2\"\n\nexport C='x'\nmauvaise ligne"),
    {
      A: "1",
      B: "deux = 2",
      C: "x",
    },
  );
});

test("accepte aussi « CLE : valeur »", () => {
  assert.deepEqual(analyserEnv("SUPABASE_PROJECT_URL : https://abc.supabase.co\nA:b"), {
    SUPABASE_PROJECT_URL: "https://abc.supabase.co",
    A: "b",
  });
});

test("signale les clés manquantes sans afficher de valeur", () => {
  const secret = "sk_test_ne_doit_pas_apparaitre";
  const { problemes } = verifierProduction({
    STRIPE_SECRET_KEY: secret,
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  });
  assert.ok(problemes.some((p) => p.startsWith("NEXT_PUBLIC_SUPABASE_URL est absente")));
  assert.ok(problemes.some((p) => p.includes("mode réel")));
  assert.ok(problemes.some((p) => p.startsWith("NEXT_PUBLIC_APP_URL doit")));
  assert.ok(problemes.every((p) => !p.includes(secret)));
});

test("accepte une configuration de production complète", () => {
  const { problemes, avertissements } = verifierProduction({
    NEXT_PUBLIC_SUPABASE_URL: "https://abcdefgh.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
    SUPABASE_SECRET_KEY: "sb_secret_x",
    NEXT_PUBLIC_APP_URL: "https://restoeat.app",
    RESEND_API_KEY: "re_x",
    EMAIL_FROM: "Restoeat <bonjour@eatresto.com>",
  });
  assert.deepEqual(problemes, []);
  assert.ok(avertissements.length > 0);
});

test("EMAIL_FROM doit être sur le domaine des e-mails", () => {
  const base = {
    NEXT_PUBLIC_SUPABASE_URL: "https://abcdefgh.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
    SUPABASE_SECRET_KEY: "sb_secret_x",
    NEXT_PUBLIC_APP_URL: "https://eatresto.com",
    RESEND_API_KEY: "re_x",
  };
  assert.deepEqual(verifierProduction(base).problemes, []);
  assert.ok(
    verifierProduction({ ...base, EMAIL_FROM: "Restoeat <bonjour@autre.com>" }).problemes.some(
      (p) => p.startsWith("EMAIL_FROM n'utilise pas"),
    ),
  );
  assert.deepEqual(
    verifierProduction({ ...base, EMAIL_DOMAINE: "autre.com", EMAIL_FROM: "bonjour@autre.com" })
      .problemes,
    [],
  );
  assert.ok(
    verifierProduction({ ...base, EMAIL_FROM: "onboarding@resend.dev" }).problemes.some((p) =>
      p.startsWith("EMAIL_FROM doit"),
    ),
  );
});
