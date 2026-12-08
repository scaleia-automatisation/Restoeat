# Stratégie de tests

Un bloc n'est **validé** que si tous ses tests passent, en local et dans la CI GitHub, sans régression sur les blocs précédents.

---

## 1. Types de tests

| Niveau | Outil | Ce qui est testé | Où |
|---|---|---|---|
| Base de données | pgTAP (`supabase test db`) | Politiques RLS, isolation, blocage Premium, suspension, fonctions (`creer_commande`, `enregistrer_encaissement`, `valider_tache`…), contraintes | `supabase/tests/` |
| Logique métier | Vitest | Prix et compositions, TVA, solde et rendu monnaie, répartition des paiements groupés, disponibilités et ruptures, horaires et fuseaux, temps estimé, statuts, permissions, schémas Zod | `packages/shared/**/*.test.ts` |
| Serveur | Vitest | Server Actions : validation, refus sans droits, format d'erreur, idempotence | `apps/web/src/**/*.test.ts` |
| Parcours complets | Playwright | Scénarios réels dans le navigateur, sur base locale avec données de démonstration, y compris plusieurs écrans ouverts en même temps | `apps/web/tests/e2e/` |
| Print Bridge | Vitest + imprimante simulée (serveur TCP de test) | Génération ESC/POS, réservation, absence de doublon, reprise après coupure | `apps/print-bridge/` |
| Matériel et endurance | Manuel, liste de contrôle | Impression réelle, écran allumé 12 h, reconnexion après coupure du Wi-Fi | `docs/` (blocs 15, 16 et 24) |

## 2. Tests obligatoires d'isolation et de sécurité

Pour **chaque** table privée, avec deux restaurants A et B :
- un employé de A ne lit aucune ligne de B ;
- un employé de A ne peut ni insérer avec `restaurant_id = B`, ni modifier, ni supprimer une ligne de B ;
- un utilisateur non connecté ne lit rien ;
- un employé ou un écran d'un restaurant suspendu ne lit et n'écrit plus rien ;
- un rôle sans la permission requise est refusé ;
- un restaurant en Essentielle ne peut pas utiliser une fonctionnalité Premium, même en appelant l'API directement ;
- un écran ne voit que les tâches de ses postes et catégories, et aucune donnée de gestion ;
- un client ne voit que ses propres commandes.

Un test vérifie aussi qu'**aucune table du schéma `public` n'a RLS désactivé**.

## 3. Scénarios de validation du cahier des charges (§27)

| # | Scénario | Vérifications | Bloc |
|---|---|---|---|
| 1 | Commande classique | Création, ajout de produits, validation, affichage cuisine, impression, préparation, commande prête | B10, B13, B15 |
| 2 | Paiement partagé | Commande de 10 € ; 2 € en espèces, 2 € en tickets restaurant, 2 € par Wave, 2 € par Orange Money, 2 € par chèque ; solde à 0 ; statut « Payée » sur tous les écrans | B11 |
| 3 | Paiement groupé | Regroupement de 3 commandes (12 €, 18 €, 10 €), paiement global de 40 €, répartition correcte, historique initial conservé | B12 |
| 4 | Rupture | Produit en rupture pour 3 heures, indisponible partout, réactivation automatique à l'échéance (horloge simulée) | B8 |
| 5 | Composition | Produit à 15 étapes, suppléments gratuits et payants, prix final exact | B7 |
| 6 | Écrans multiples | Plusieurs écrans connectés, affectation de postes et catégories, synchronisation des statuts, ordre chronologique, validation par quantité, commande prête seulement quand tous les postes ont fini | B13 |
| 7 | Multi-restaurants | Deux restaurants, deux comptes distincts, isolation vérifiée, accès Super Admin vérifié | B2, B3 |
| 8 | Marketplace | Restaurant publié, carte consultée, commande click & collect, horaires respectés, commande impossible pendant une fermeture | B17, B18 |
| 9 | Abonnements | Souscription Essentielle, fonctions accessibles vérifiées, passage en Premium, fonctions supplémentaires débloquées, suspension (sessions coupées, écrans bloqués, fenêtre bloquante), réactivation | B4 |

Scénarios complémentaires :
- encaissement supérieur au solde refusé, sauf en espèces avec rendu ;
- annulation d'un encaissement avec motif, puis vérification de l'historique ;
- double clic sur « Valider » : une seule commande créée ;
- coupure réseau pendant un encaissement : aucune fausse confirmation ;
- Print Bridge redémarré : aucun ticket imprimé deux fois ;
- accès support : bandeau visible et actions journalisées.

## 4. Comptes de test

Créés par `supabase/seed.sql`, **uniquement en local et sur l'environnement de test** :

| Compte | Rôle |
|---|---|
| superadmin@test.restoeat.local | Super Admin |
| proprietaire@test.restoeat.local | Propriétaire de « Démo Burger » (Premium) |
| responsable@test.restoeat.local | Responsable |
| caissier@test.restoeat.local | Caissier |
| serveur@test.restoeat.local | Serveur |
| cuisinier@test.restoeat.local | Cuisinier |
| carte@test.restoeat.local | Gestionnaire de carte |
| essentielle@test.restoeat.local | Propriétaire de « Démo Snack » (Essentielle) |
| client@test.restoeat.local | Client de la marketplace |

Les mots de passe de test sont définis dans le fichier de clés local, jamais dans le dépôt.

## 5. Intégration continue

À chaque PR, dans l'ordre : lint, vérification des types, tests unitaires, démarrage de Supabase en local, migrations, tests pgTAP, build, tests Playwright. Une PR ne peut pas être fusionnée si une étape échoue.

## 6. Critères de validation d'un bloc

- [ ] Le périmètre prévu fonctionne entièrement (aucun bouton factice, aucune donnée simulée).
- [ ] Les tests du bloc sont ajoutés et passent tous.
- [ ] Les tests des blocs précédents passent toujours.
- [ ] Chaque nouvelle table a ses tests d'isolation.
- [ ] Vérification à la main sur ordinateur, tablette et mobile.
- [ ] Documentation mise à jour (`DATABASE.md`, `BUSINESS_RULES.md`, `ROADMAP.md`).
- [ ] Compte rendu au fondateur : ce qui est réalisé, fichiers, tests, problèmes, reste à faire.
