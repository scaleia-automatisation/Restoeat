# Restaurants de démonstration de la marketplace

Quatre restaurants fictifs, cohérents avec le marché visé, pour montrer la marketplace :

| Restaurant       | Ville   | Devise | Cuisines                        | Produit vedette (bannière)         |
| ---------------- | ------- | ------ | ------------------------------- | ---------------------------------- |
| Chez Fatou       | Dakar   | XOF    | Sénégalaise, Africaine          | Thiéboudienne, 3 500 FCFA          |
| Maquis Le Baobab | Abidjan | XOF    | Ivoirienne, Grillades, Poissons | Poisson braisé attiéké, 4 500 FCFA |
| Le Mboa          | Douala  | XAF    | Africaine, Grillades            | Poulet DG, 5 000 FCFA              |
| Le Cèdre de Lomé | Lomé    | XOF    | Libanaise, Fast-food, Grillades | Shawarma poulet, 2 500 FCFA        |

Chacun a son compte propriétaire (`@test.restoeat.local`), sa carte complète, son image de profil, sa
bannière, une photo par produit, son produit vedette (choisi par le restaurant), la commande en ligne ouverte (7 h – 23 h 59), la mise en service faite
et une place « à la une » avec son produit vedette.

## Générer les visuels (une fois)

```
node scripts/donnees-test/demo/generer-photos.mjs <chemin vers restoeat.env> [--qualite=low|medium|high] [--remplacer] [--seulement=fatou]
```

Les images sont générées par l'API d'OpenAI (`OPENAI_API_KEY` de `restoeat.env`, jamais affichée), avec
le modèle d'image « mini » le plus récent du compte (le moins cher ; `--modele=<id>` ou
`OPENAI_IMAGE_MODEL` pour en imposer un). Profil 512 × 512, bannière 1200 × 400, plats 800 × 600, en
JPEG dans `images/<restaurant>/`, versionnés. Une image déjà présente n'est pas régénérée (ni refacturée)
sans `--remplacer`. Les descriptions envoyées sont dans `invites.mjs`.

## Créer ou recréer la démonstration

```
node scripts/donnees-test/demo/demo.mjs <chemin vers restoeat.env>
```

Rejouable : la démonstration précédente (restaurants, comptes, images) est d'abord effacée, et elle
seule. Les mots de passe sont régénérés et écrits dans `comptes-demo.txt`, `.csv` et `.html` à côté de
`restoeat.env`, jamais dans le dépôt. Si le Super Admin de test existe (`creer.mjs`), l'abonnement est
marqué payé un an (paiement fictif « TEST »), sinon il reste en essai de 14 jours.

Le script passe par l'API de gestion Supabase (`SUPABASE_ACCESS_TOKEN`) ou, si le jeton manque ou est
refusé, par la connexion directe `SUPABASE_DB_URL`. `scripts/donnees-test/effacer.mjs` efface aussi
la démonstration.

## Fichiers

- `restaurants.mjs` : les restaurants, leurs cartes, leurs produits vedettes et la liste de leurs visuels (source unique).
- `sql.mjs` : le bloc SQL de création (chaque action passe par le compte qui la ferait dans l'application).
- `effacer-demo.sql` : l'effacement de la démonstration seule.
- `generer-photos.mjs` et `invites.mjs` : génération des visuels avec OpenAI.
