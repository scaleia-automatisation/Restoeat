// Restaurants de DÉMONSTRATION de la marketplace (Dakar, Abidjan, Douala, Lomé).
// Une seule source pour le seed (demo.mjs), les visuels (generer-photos.mjs) et les tests.
// Les prix sont en unités de la devise : 3500 = 3 500 FCFA (le franc CFA n'a pas de centimes).
// « vedette » : le produit montré dans la bannière de la marketplace.

export const DOMAINE_DEMO = "test.restoeat.local";

export const RESTAURANTS_DEMO = [
  {
    cle: "fatou",
    nom: "Chez Fatou",
    accroche: "Le vrai goût du Sénégal",
    ville: "Dakar",
    pays: "SN",
    devise: "XOF",
    fuseau: "Africa/Dakar",
    adresse: "Rue Carnot, Plateau",
    telephone: "+221 33 000 00 01",
    latitude: 14.6712,
    longitude: -17.4329,
    couleur: "#0F766E",
    couleurClaire: "#FDE68A",
    tvaPdm: 1800,
    cuisines: ["senegalaise", "africaine"],
    description:
      "Cuisine sénégalaise familiale au cœur du Plateau : thiéboudienne du jour, yassa et mafé mijotés comme à la maison. Restaurant de démonstration Restoeat.",
    proprietaire: { prenom: "Fatou", nom: "Ndiaye", email: `fatou.ndiaye@${DOMAINE_DEMO}` },
    livraison: { frais: 1000, minimum: 5000, zone: "Plateau, Médina, Fann" },
    carte: [
      {
        categorie: "Entrées",
        produits: [
          ["Pastels au poisson", "Six chaussons frits, sauce tomate pimentée", 1500],
          ["Fataya à la viande", "Quatre beignets farcis au bœuf", 1000],
        ],
      },
      {
        categorie: "Plats",
        produits: [
          ["Thiéboudienne", "Riz rouge au poisson, légumes et sauce tomate", 3500, "vedette"],
          ["Yassa poulet", "Poulet mariné au citron et aux oignons, riz blanc", 3000],
          ["Mafé bœuf", "Bœuf mijoté à la sauce d'arachide, riz blanc", 3000],
          ["Thiébou yapp", "Riz à la viande d'agneau et légumes", 3500],
        ],
      },
      {
        categorie: "Desserts",
        produits: [
          ["Thiakry", "Couscous de mil au lait caillé sucré", 1000],
          ["Ngalakh", "Bouillie de mil à la pâte d'arachide et pain de singe", 1200],
        ],
      },
      {
        categorie: "Boissons",
        produits: [
          ["Jus de bissap", "Fleurs d'hibiscus, menthe (50 cl)", 500],
          ["Jus de bouye", "Pain de singe (50 cl)", 700],
          ["Café Touba", "Café épicé au poivre de Selim", 300],
        ],
      },
    ],
  },
  {
    cle: "baobab",
    nom: "Maquis Le Baobab",
    accroche: "Grillades et attiéké à Cocody",
    ville: "Abidjan",
    pays: "CI",
    devise: "XOF",
    fuseau: "Africa/Abidjan",
    adresse: "Rue des Jardins, Cocody Deux-Plateaux",
    telephone: "+225 27 00 00 00 02",
    latitude: 5.3633,
    longitude: -3.9967,
    couleur: "#C2410C",
    couleurClaire: "#FED7AA",
    tvaPdm: 1800,
    cuisines: ["ivoirienne", "grillades", "poissons"],
    description:
      "Le maquis des Deux-Plateaux : poisson braisé, poulet piqué, alloco et attiéké, sous le grand baobab. Restaurant de démonstration Restoeat.",
    proprietaire: { prenom: "Koffi", nom: "Kouassi", email: `koffi.kouassi@${DOMAINE_DEMO}` },
    livraison: { frais: 1000, minimum: 4000, zone: "Cocody, Deux-Plateaux, Riviera" },
    carte: [
      {
        categorie: "Braisés",
        produits: [
          ["Poisson braisé attiéké", "Carpe braisée, attiéké, tomates et oignons", 4500, "vedette"],
          ["Poulet braisé", "Demi-poulet braisé, alloco et piment", 4000],
          ["Brochettes de bœuf", "Trois brochettes, oignons et piment", 2500],
        ],
      },
      {
        categorie: "Plats",
        produits: [
          ["Kédjénou de poulet", "Poulet à l'étouffée aux légumes, attiéké", 3500],
          ["Garba", "Attiéké et thon frit, piment frais", 1000],
          ["Sauce graine", "Sauce de noix de palme, viande et foutou banane", 3500],
        ],
      },
      {
        categorie: "Accompagnements",
        produits: [
          ["Alloco", "Bananes plantains frites", 1000],
          ["Attiéké", "Semoule de manioc", 500],
        ],
      },
      {
        categorie: "Boissons",
        produits: [
          ["Gnamakoudji", "Jus de gingembre, citron et ananas (50 cl)", 500],
          ["Jus de bissap", "Fleurs d'hibiscus (50 cl)", 500],
          ["Eau minérale", "1,5 L", 500],
        ],
      },
    ],
  },
  {
    cle: "mboa",
    nom: "Le Mboa",
    accroche: "Saveurs du Cameroun à Bonapriso",
    ville: "Douala",
    pays: "CM",
    devise: "XAF",
    fuseau: "Africa/Douala",
    adresse: "Rue Njo-Njo, Bonapriso",
    telephone: "+237 6 00 00 00 03",
    latitude: 4.0311,
    longitude: 9.6942,
    couleur: "#B91C1C",
    couleurClaire: "#FDE047",
    tvaPdm: 1925,
    cuisines: ["africaine", "grillades"],
    description:
      "Cuisine camerounaise généreuse : poulet DG, ndolé aux crevettes, soya et poisson braisé façon Youpwé. Restaurant de démonstration Restoeat.",
    proprietaire: { prenom: "Brice", nom: "Mbarga", email: `brice.mbarga@${DOMAINE_DEMO}` },
    livraison: { frais: 1000, minimum: 5000, zone: "Bonapriso, Bonanjo, Akwa" },
    carte: [
      {
        categorie: "Entrées",
        produits: [
          ["Beignets haricots", "Beignets, haricots rouges et bouillie", 1000],
          ["Soya", "Brochettes de bœuf épicées au piment", 1500],
        ],
      },
      {
        categorie: "Plats",
        produits: [
          ["Poulet DG", "Poulet sauté aux plantains mûrs et légumes", 5000, "vedette"],
          ["Ndolé crevettes", "Feuilles de ndolé, arachides, crevettes, miondo", 4000],
          ["Poisson braisé Youpwé", "Bar braisé, bâtons de manioc et piment", 5500],
          ["Eru", "Légumes eru et waterleaf, viande fumée, garri", 3500],
        ],
      },
      {
        categorie: "Accompagnements",
        produits: [
          ["Plantains frits", "Plantains mûrs dorés", 1000],
          ["Miondo", "Bâtons de manioc", 500],
        ],
      },
      {
        categorie: "Boissons",
        produits: [
          ["Foléré", "Jus d'oseille de Guinée (50 cl)", 500],
          ["Jus de gingembre", "Gingembre frais pressé (50 cl)", 500],
        ],
      },
    ],
  },
  {
    cle: "cedre",
    nom: "Le Cèdre de Lomé",
    accroche: "Shawarmas et mezzés libanais",
    ville: "Lomé",
    pays: "TG",
    devise: "XOF",
    fuseau: "Africa/Lome",
    adresse: "Boulevard du 13 Janvier, Nyékonakpoè",
    telephone: "+228 22 00 00 04",
    latitude: 6.1319,
    longitude: 1.2123,
    couleur: "#166534",
    couleurClaire: "#BBF7D0",
    tvaPdm: 1800,
    cuisines: ["libanaise", "fast-food", "grillades"],
    description:
      "Snack libanais du boulevard : shawarmas grillés minute, falafels, houmous et assiettes mixtes. Restaurant de démonstration Restoeat.",
    proprietaire: { prenom: "Rami", nom: "Haddad", email: `rami.haddad@${DOMAINE_DEMO}` },
    livraison: { frais: 800, minimum: 3000, zone: "Nyékonakpoè, Tokoin, Bè" },
    carte: [
      {
        categorie: "Sandwichs",
        produits: [
          [
            "Shawarma poulet",
            "Pain libanais, poulet mariné, toum, frites et cornichons",
            2500,
            "vedette",
          ],
          ["Shawarma viande", "Pain libanais, bœuf mariné, tahina et persil", 3000],
          ["Falafel", "Pain libanais, falafels, tahina et crudités", 2000],
        ],
      },
      {
        categorie: "Mezzés",
        produits: [
          ["Houmous", "Purée de pois chiches, tahina et huile d'olive", 1500],
          ["Taboulé", "Persil, menthe, tomates et boulgour", 1500],
          ["Fattouch", "Salade croquante au pain grillé et sumac", 1500],
        ],
      },
      {
        categorie: "Assiettes",
        produits: [
          ["Assiette mixte grillades", "Chich taouk, kafta, riz et houmous", 6000],
          ["Assiette falafel", "Six falafels, houmous, taboulé", 4000],
        ],
      },
      {
        categorie: "Desserts et boissons",
        produits: [
          ["Baklava", "Trois pièces au miel et pistaches", 1000],
          ["Jus d'ananas frais", "Ananas pressé (50 cl)", 1000],
          ["Citronnade à la menthe", "Citron, menthe, fleur d'oranger (50 cl)", 1000],
        ],
      },
    ],
  },
];

/** Le produit vedette d'un restaurant (un et un seul par restaurant). */
export function produitVedette(restaurant) {
  const vedettes = restaurant.carte.flatMap((c) => c.produits.filter((p) => p[3] === "vedette"));
  if (vedettes.length !== 1) throw new Error(`${restaurant.nom} : un produit vedette attendu`);
  const [nom, description, prix] = vedettes[0];
  return { nom, description, prix };
}

/** Nom de fichier d'un produit : « Thiéboudienne » → « thieboudienne », « Jus d'ananas frais » → « jus-d-ananas-frais ». */
export function cleProduit(nom) {
  return nom
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/œ/g, "oe")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Visuels d'un restaurant de démonstration (fichiers JPEG de images/, générés par
 * generer-photos.mjs) : profil (logo), bannière (couverture) et une photo par produit.
 * « depot » est le chemin dans le stockage, sous le dossier du restaurant.
 */
export function visuelsDemo(restaurant) {
  return [
    { type: "profil", fichier: `${restaurant.cle}/profil.jpg`, depot: "profil.jpg" },
    { type: "banniere", fichier: `${restaurant.cle}/banniere.jpg`, depot: "banniere.jpg" },
    ...restaurant.carte.flatMap((categorie) =>
      categorie.produits.map(([nom, description]) => ({
        type: "produit",
        nom,
        description,
        categorie: categorie.categorie,
        fichier: `${restaurant.cle}/produits/${cleProduit(nom)}.jpg`,
        depot: `produits/${cleProduit(nom)}.jpg`,
      })),
    ),
  ];
}
