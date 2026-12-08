# Restaurants de démonstration de la marketplace

Quatre restaurants fictifs, cohérents avec le marché visé, pour montrer la marketplace :

| Restaurant       | Ville   | Devise | Cuisines                        | Produit vedette (bannière)         |
| ---------------- | ------- | ------ | ------------------------------- | ---------------------------------- |
| Chez Fatou       | Dakar   | XOF    | Sénégalaise, Africaine          | Thiéboudienne, 3 500 FCFA          |
| Maquis Le Baobab | Abidjan | XOF    | Ivoirienne, Grillades, Poissons | Poisson braisé attiéké, 4 500 FCFA |
| Le Mboa          | Douala  | XAF    | Africaine, Grillades            | Poulet DG, 5 000 FCFA              |
| Le Cèdre de Lomé | Lomé    | XOF    | Libanaise, Fast-food, Grillades | Shawarma poulet, 2 500 FCFA        |

Chacun a son compte propriétaire (`@test.restoeat.local`), sa carte complète, son logo, sa couverture,
la photo de son produit vedette, la commande en ligne ouverte (7 h – 23 h 59), la mise en service faite
et une place « à la une » avec son produit vedette.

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

- `restaurants.mjs` : les restaurants, leurs cartes et leurs produits vedettes (source unique).
- `sql.mjs` : le bloc SQL de création (chaque action passe par le compte qui la ferait dans l'application).
- `effacer-demo.sql` : l'effacement de la démonstration seule.
- `generer-images.mjs` : génère `images/*.svg` et `images/*.png` (logos, couvertures, visuels). Les PNG
  sont versionnés ; à relancer seulement pour changer un visuel.
