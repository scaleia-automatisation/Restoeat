#!/usr/bin/env node
/**
 * Lanceur « robuste » du serveur de dev (next dev) pour le poste local.
 *
 * - Verrou : un seul lanceur à la fois (fichier .next-dev.lock avec le PID).
 *   Si un autre lanceur tourne déjà, ou si le port est déjà pris, on s'arrête
 *   proprement au lieu de démarrer un second serveur.
 * - Relance automatique : si next dev s'arrête de lui-même (plantage Turbopack,
 *   erreur fatale…), il est relancé après une courte pause. Après un plantage
 *   interne de Turbopack, le cache .next/dev est effacé avant la relance.
 * - Garde-fou : au-delà de MAX_RELANCES relances en FENETRE_MS, on abandonne
 *   pour ne pas boucler sur une vraie erreur de code.
 *
 * Usage : pnpm dev:robuste   (port : variable PORT, 3000 par défaut)
 */
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT ?? 3000);
const VERROU = path.join(RACINE, ".next-dev.lock");
const CACHE_DEV = path.join(RACINE, ".next", "dev");
const MAX_RELANCES = 10;
const FENETRE_MS = 10 * 60 * 1000;
const PAUSE_MS = Number(process.env.DEV_ROBUSTE_PAUSE_MS ?? 2000);
const SIGNES_PANIQUE = /panicked at|turbo-tasks|internal panic|FATAL ERROR|Reached heap limit/i;

const log = (msg) => console.log(`[dev-robuste ${new Date().toLocaleTimeString("fr-FR")}] ${msg}`);

function processusVivant(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

function prendreVerrou() {
  try {
    const pid = Number(fs.readFileSync(VERROU, "utf8").trim());
    if (pid && pid !== process.pid && processusVivant(pid)) {
      log(`Un lanceur tourne déjà (PID ${pid}). Rien à faire.`);
      process.exit(0);
    }
  } catch {
    // pas de verrou, ou verrou illisible : on le remplace
  }
  fs.writeFileSync(VERROU, String(process.pid));
}

function libererVerrou() {
  try {
    if (fs.readFileSync(VERROU, "utf8").trim() === String(process.pid)) fs.unlinkSync(VERROU);
  } catch {
    // déjà supprimé
  }
}

function portLibre(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port);
  });
}

function tuerArbre(enfant) {
  if (!enfant || enfant.exitCode !== null) return;
  if (process.platform === "win32") {
    try {
      execFileSync("taskkill", ["/pid", String(enfant.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {
      // déjà arrêté
    }
  } else {
    enfant.kill("SIGTERM");
  }
}

const binNext = createRequire(path.join(RACINE, "package.json")).resolve("next/dist/bin/next");
let enfant = null;
let arretDemande = false;
const relances = [];

function arreter(code = 0) {
  arretDemande = true;
  tuerArbre(enfant);
  libererVerrou();
  process.exit(code);
}
process.on("SIGINT", () => arreter(0));
process.on("SIGTERM", () => arreter(0));
process.on("exit", libererVerrou);

function demarrer() {
  let panique = false;
  enfant = spawn(process.execPath, [binNext, "dev", "-p", String(PORT)], {
    cwd: RACINE,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const relayer = (flux, sortie) =>
    flux.on("data", (morceau) => {
      if (SIGNES_PANIQUE.test(morceau.toString())) panique = true;
      sortie.write(morceau);
    });
  relayer(enfant.stdout, process.stdout);
  relayer(enfant.stderr, process.stderr);

  enfant.on("exit", (code, signal) => {
    if (arretDemande) return;
    log(`next dev s'est arrêté (code ${code ?? signal}).`);
    const maintenant = Date.now();
    while (relances.length && maintenant - relances[0] > FENETRE_MS) relances.shift();
    if (relances.length >= MAX_RELANCES) {
      log(
        `${MAX_RELANCES} relances en ${FENETRE_MS / 60000} min : abandon, il y a sans doute une vraie erreur.`,
      );
      arreter(1);
      return;
    }
    relances.push(maintenant);
    if (panique) {
      log("Plantage interne détecté : effacement du cache .next/dev.");
      fs.rmSync(CACHE_DEV, { recursive: true, force: true });
    }
    log(`Relance dans ${PAUSE_MS / 1000} s…`);
    setTimeout(demarrer, PAUSE_MS);
  });
}

prendreVerrou();
if (!(await portLibre(PORT))) {
  log(
    `Le port ${PORT} est déjà utilisé : un serveur tourne sans doute déjà sur http://localhost:${PORT}.`,
  );
  libererVerrou();
  process.exit(0);
}
log(`Démarrage de next dev sur http://localhost:${PORT} (relance automatique active).`);
demarrer();
