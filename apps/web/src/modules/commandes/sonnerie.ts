import {
  choisirVoix,
  lireSonAlerte,
  phraseSonnerie,
  reserverAnnonce,
  type SonAlerte,
  type Sonnerie,
} from "./son-alerte";

/**
 * Sons du navigateur (bip et voix), communs à l'espace du restaurant et aux écrans.
 * Un navigateur refuse tout son tant que personne n'a touché la page depuis son ouverture.
 */

export type EtatVoix = "ok" | "absente" | "en_panne";

const CLE_ANNONCES = "restoeat_annonces";
const cleSon = (restaurantId: string) => `restoeat_son_${restaurantId}`;

const abonnes = new Set<() => void>();
const prevenir = () => abonnes.forEach((abonne) => abonne());

/** Une alerte manquée est rattrapée au premier contact, si elle est encore d'actualité. */
const RATTRAPAGE_MS = 2 * 60_000;

let toucheUneFois = false;
let voixRefusee = false;
let manquee: { restaurantId: string; sonnerie: Sonnerie; le: number } | null = null;
let etatVoix: EtatVoix = "ok";
let contexte: AudioContext | null = null;
/** Garde la phrase en cours : sans référence, Chrome peut la couper avant la fin. */
let phraseEnCours: SpeechSynthesisUtterance | null = null;
let file: Promise<void> = Promise.resolve();

/** Vrai si la page peut sonner : touchée une fois, ou son toujours autorisé pour le site. */
export const sonDebloque = () =>
  (navigator.userActivation?.hasBeenActive ?? toucheUneFois) ||
  (contexte?.state === "running" && !voixRefusee);
/** Vrai si une commande est arrivée pendant que la page ne pouvait pas sonner. */
export const alerteManquee = () => manquee !== null;
export const lireEtatVoix = () => etatVoix;
export const lireSon = (restaurantId: string) =>
  lireSonAlerte(window.localStorage.getItem(cleSon(restaurantId)));

/** Le choix vaut pour tout l'appareil : espace du restaurant et écrans, tous onglets confondus. */
export function enregistrerSon(restaurantId: string, son: SonAlerte) {
  window.localStorage.setItem(cleSon(restaurantId), son);
  changerEtatVoix("ok");
  prevenir();
}

function changerEtatVoix(etat: EtatVoix) {
  if (etat === etatVoix) return;
  etatVoix = etat;
  prevenir();
}

/** Le contexte audio démarre seul si le navigateur autorise déjà le son sur ce site. */
function contexteAudio() {
  if (!contexte) {
    contexte = new AudioContext();
    contexte.onstatechange = prevenir;
  }
  return contexte;
}

function rattraper() {
  if (!manquee) return;
  const { restaurantId, sonnerie, le } = manquee;
  manquee = null;
  if (Date.now() - le < RATTRAPAGE_MS) jouerSon(lireSon(restaurantId), sonnerie);
}

/** Suit le choix du son, l'état de la voix et le premier contact avec la page. */
export function abonnerSon(abonne: () => void) {
  const toucher = () => {
    toucheUneFois = true;
    if (contexte && contexte.state !== "running") void contexte.resume().catch(() => {});
    rattraper();
    abonne();
  };
  abonnes.add(abonne);
  window.addEventListener("storage", abonne);
  window.addEventListener("click", toucher);
  window.addEventListener("keydown", toucher);
  try {
    contexteAudio();
  } catch {
    // Pas de son sur ce navigateur : l'alerte affichée suffit.
  }
  // Chrome charge la liste des voix à la première lecture : elle sera prête pour l'annonce.
  if ("speechSynthesis" in window) window.speechSynthesis.getVoices();
  return () => {
    abonnes.delete(abonne);
    window.removeEventListener("storage", abonne);
    window.removeEventListener("click", toucher);
    window.removeEventListener("keydown", toucher);
  };
}

/** Bip court (sans fichier son). */
export function bip(frequence = 880) {
  try {
    const audio = contexteAudio();
    const demandeLe = Date.now();
    const lancer = () => {
      // Débloqué bien plus tard : un vieux bip n'a plus de sens.
      if (audio.state !== "running" || Date.now() - demandeLe > 1000) return;
      const oscillateur = audio.createOscillator();
      const volume = audio.createGain();
      oscillateur.frequency.value = frequence;
      volume.gain.value = 0.15;
      oscillateur.connect(volume).connect(audio.destination);
      oscillateur.start();
      oscillateur.stop(audio.currentTime + 0.25);
    };
    if (audio.state === "running") lancer();
    else void audio.resume().then(lancer, () => {});
  } catch {
    // Son indisponible : l'alerte affichée suffit.
  }
}

/** Voix de l'appareil ; la liste arrive parfois un peu après l'ouverture de la page. */
function voixDisponibles(): Promise<SpeechSynthesisVoice[]> {
  const synthese = window.speechSynthesis;
  const voix = synthese.getVoices();
  if (voix.length > 0) return Promise.resolve(voix);
  return new Promise((resoudre) => {
    const finir = () => {
      window.clearTimeout(minuterie);
      synthese.removeEventListener("voiceschanged", finir);
      resoudre(synthese.getVoices());
    };
    const minuterie = window.setTimeout(finir, 2000);
    synthese.addEventListener("voiceschanged", finir);
  });
}

/** Lit la phrase en français. Rend faux si rien n'a pu être dit. */
async function dire(phrase: string): Promise<boolean> {
  if (!("speechSynthesis" in window)) {
    changerEtatVoix("absente");
    return false;
  }
  const synthese = window.speechSynthesis;
  const voix = await voixDisponibles();
  const francaise = choisirVoix(voix);
  if (voix.length > 0 && !francaise) {
    changerEtatVoix("absente");
    return false;
  }
  const message = new SpeechSynthesisUtterance(phrase);
  message.lang = "fr-FR";
  if (francaise) message.voice = francaise;
  phraseEnCours = message;
  return new Promise((resoudre) => {
    let commencee = false;
    const finir = (dite: boolean) => {
      window.clearTimeout(minuterie);
      if (phraseEnCours === message) phraseEnCours = null;
      resoudre(dite);
    };
    const abandonner = () => {
      finir(false);
      changerEtatVoix("en_panne");
      synthese.cancel();
    };
    let minuterie = window.setTimeout(abandonner, 5000);
    message.onstart = () => {
      commencee = true;
      changerEtatVoix("ok");
      window.clearTimeout(minuterie);
      // Certains navigateurs n'annoncent jamais la fin : la suivante n'attend pas plus.
      minuterie = window.setTimeout(() => finir(true), 15_000);
    };
    message.onend = () => finir(true);
    message.onerror = (evenement) => {
      // « not-allowed » : personne n'a encore touché la page, la voix n'est pas en cause.
      if (!commencee && evenement.error === "not-allowed") {
        voixRefusee = true;
        prevenir();
      } else if (!commencee) changerEtatVoix("en_panne");
      finir(commencee);
    };
    synthese.resume();
    synthese.speak(message);
  });
}

/** Joue un son tout de suite ; à défaut de voix, un bip. Les phrases se suivent sans se couper. */
export function jouerSon(son: SonAlerte, sonnerie: Sonnerie) {
  if (son === "bip") bip();
  if (son !== "voix") return;
  file = file.then(async () => {
    if (!(await dire(phraseSonnerie(sonnerie)))) bip();
  });
}

function reserver(sonnerie: Sonnerie): Sonnerie {
  let registre: Record<string, number> = {};
  try {
    registre = JSON.parse(window.localStorage.getItem(CLE_ANNONCES) ?? "{}");
  } catch {
    // Registre illisible : on repart de zéro.
  }
  const reservation = reserverAnnonce(registre, sonnerie, Date.now());
  window.localStorage.setItem(CLE_ANNONCES, JSON.stringify(reservation.registre));
  return { ...sonnerie, commandes: reservation.restantes };
}

/**
 * Annonce des commandes avec le son choisi sur cet appareil. Plusieurs onglets ouverts sur le
 * même appareil (caisse et cuisine, par exemple) n'annoncent la commande qu'une fois.
 */
export async function sonner(restaurantId: string, sonnerie: Sonnerie) {
  const son = lireSon(restaurantId);
  if (son === "aucun") return;
  // Un onglet encore muet laisse la priorité à un onglet qui peut parler.
  if (!sonDebloque()) await new Promise((resoudre) => window.setTimeout(resoudre, 1500));
  const aAnnoncer = navigator.locks
    ? await navigator.locks.request("restoeat-annonces", () => reserver(sonnerie))
    : reserver(sonnerie);
  if (aAnnoncer.commandes.length === 0) return;
  if (sonDebloque()) return jouerSon(son, aAnnoncer);
  manquee = { restaurantId, sonnerie: aAnnoncer, le: Date.now() };
  prevenir();
}

/** Onglet en arrière-plan : son titre dit ce qui a sonné, jusqu'à ce qu'on y revienne. */
let titreInitial: string | null = null;
export function signalerDansOnglet(texte: string) {
  if (document.visibilityState === "visible") return;
  if (titreInitial === null) {
    titreInitial = document.title;
    const retablir = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", retablir);
      if (titreInitial !== null) document.title = titreInitial;
      titreInitial = null;
    };
    document.addEventListener("visibilitychange", retablir);
  }
  document.title = `🔔 ${texte}`;
}
