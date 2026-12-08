import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  cheminConfiguration,
  ecrireConfiguration,
  lireConfiguration,
  type ConfigurationPont,
} from "./config";
import { traiterFile, type Base, type TravailReserve } from "./traitement";
import type { ImprimantePont } from "./transports";

/**
 * Print Bridge Restoeat.
 *   restoeat-pont appairer <CODE> [--serveur https://app.restoeat.com]
 *   restoeat-pont            (démarre et imprime en continu)
 * Matériel réel non testé à ce stade (risque R4) : voir README.
 */

const INTERVALLE_MS = 5_000;

function journal(message: string) {
  console.log(`[${new Date().toLocaleString("fr-FR")}] ${message}`);
}

async function appairer(code: string, serveur: string): Promise<void> {
  const reponse = await fetch(new URL("/api/appareils/pont", serveur), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
  const resultat = (await reponse.json().catch(() => null)) as
    | { ok: false; message: string }
    | {
        ok: true;
        appareil: string;
        restaurant: string;
        supabaseUrl: string;
        clePublique: string;
        accessToken: string;
        refreshToken: string;
      }
    | null;
  if (!resultat || !resultat.ok) {
    throw new Error(resultat?.message ?? "Appairage impossible. Vérifiez l'adresse du serveur.");
  }
  await ecrireConfiguration({
    serveur,
    supabaseUrl: resultat.supabaseUrl,
    clePublique: resultat.clePublique,
    appareil: resultat.appareil,
    restaurant: resultat.restaurant,
    accessToken: resultat.accessToken,
    refreshToken: resultat.refreshToken,
  });
  journal(`Print Bridge appairé. Configuration : ${cheminConfiguration()}`);
}

function baseSupabase(client: SupabaseClient): Base {
  return {
    async travaux() {
      const { data, error } = await client.rpc("pont_travaux");
      if (error) throw new Error(error.message);
      return data as {
        imprimantes: ImprimantePont[];
        travaux: { id: string; imprimante_id: string }[];
      };
    },
    async reserver(id) {
      const { data, error } = await client.rpc("reserver_travail", { travail: id });
      if (error) throw new Error(error.message);
      return (data as TravailReserve | null) ?? null;
    },
    async terminer(id, succes, erreur) {
      const { error } = await client.rpc("terminer_travail", {
        travail: id,
        succes,
        erreur: erreur ?? null,
      });
      if (error) throw new Error(error.message);
    },
  };
}

async function demarrer(configuration: ConfigurationPont): Promise<void> {
  const client = createClient(configuration.supabaseUrl, configuration.clePublique, {
    auth: { autoRefreshToken: true, persistSession: false, detectSessionInUrl: false },
  });
  // Le jeton de rafraîchissement change à chaque renouvellement : il est réenregistré aussitôt.
  client.auth.onAuthStateChange((evenement, session) => {
    if (session && (evenement === "TOKEN_REFRESHED" || evenement === "SIGNED_IN")) {
      client.realtime.setAuth(session.access_token);
      void ecrireConfiguration({
        ...configuration,
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
      }).catch(() => journal("Impossible d'enregistrer la session"));
    }
  });
  const { error } = await client.auth.setSession({
    access_token: configuration.accessToken ?? "",
    refresh_token: configuration.refreshToken,
  });
  if (error) {
    throw new Error("Session expirée ou appareil révoqué : appairez de nouveau le Print Bridge.");
  }

  const { data: demarrage, error: erreurDemarrage } = await client.rpc("pont_demarrage");
  if (erreurDemarrage) throw new Error(erreurDemarrage.message);
  const aVerifier = (demarrage as { a_verifier: number }).a_verifier;
  if (aVerifier > 0) {
    journal(`${aVerifier} impression(s) interrompue(s) à vérifier dans l'espace restaurant.`);
  }
  journal("Print Bridge démarré. Laissez cette fenêtre ouverte.");

  const base = baseSupabase(client);
  let enCours = false;
  let encore = false;
  const tour = async () => {
    if (enCours) {
      encore = true;
      return;
    }
    enCours = true;
    try {
      do {
        encore = false;
        await traiterFile(base, journal);
      } while (encore);
    } catch (erreur) {
      journal(
        `Connexion au serveur impossible : ${erreur instanceof Error ? erreur.message : erreur}`,
      );
    } finally {
      enCours = false;
    }
  };

  // Temps réel pour réagir tout de suite, et interrogation régulière en secours (et signe de vie).
  const {
    data: { session },
  } = await client.auth.getSession();
  if (session) client.realtime.setAuth(session.access_token);
  client
    .channel(`pont-${configuration.appareil}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "files_impression",
        filter: `restaurant_id=eq.${configuration.restaurant}`,
      },
      () => void tour(),
    )
    .subscribe();
  await tour();
  setInterval(() => void tour(), INTERVALLE_MS);
}

async function principal(argv: string[]): Promise<void> {
  const [commande, ...reste] = argv;
  if (commande === "appairer") {
    const code = reste.find((a) => !a.startsWith("--"));
    const indexServeur = reste.indexOf("--serveur");
    const serveur =
      (indexServeur >= 0 ? reste[indexServeur + 1] : undefined) ??
      process.env.RESTOEAT_SERVEUR ??
      "https://app.restoeat.com";
    if (!code) throw new Error("Indiquez le code affiché dans l'espace restaurant.");
    await appairer(code, serveur);
    return;
  }
  const configuration = await lireConfiguration();
  if (!configuration) {
    throw new Error("Print Bridge non appairé : lancez « restoeat-pont appairer <CODE> ».");
  }
  await demarrer(configuration);
}

principal(process.argv.slice(2)).catch((erreur: unknown) => {
  journal(erreur instanceof Error ? erreur.message : String(erreur));
  process.exitCode = 1;
});
