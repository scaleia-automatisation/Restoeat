# Stratégie de tests

Un bloc n'est **validé** que si tous ses tests passent en local et dans la CI GitHub, sans régression sur les blocs précédents.

---

## 1. Types de tests

| Niveau | Outil | Ce qui est testé | Où |
|---|---|---|---|
| Base de données | pgTAP (via `supabase test db`) | Politiques RLS, isolation entre restaurants, fonctions (`creer_commande`, `enregistrer_paiement`...), contraintes | `supabase/tests/` |
| Logique métier | Vitest | Calcul prix/TVA, partage de paiement et arrondis, routage vers les postes, transitions de statut, permissions, schémas Zod | `packages/shared/**/*.test.ts` |
| Serveur | Vitest | Server Actions : validation, refus sans droits, format d'erreur | `apps/web/src/**/*.test.ts` |
| Parcours complets | Playwright | Parcours utilisateur réels dans le navigateur, sur base locale avec données de démonstration | `apps/web/tests/e2e/` |
| Print Bridge | Vitest + imprimante simulée (serveur TCP de test) | Génération ESC/POS, réservation, absence de doublon, reprise après coupure | `apps/print-bridge/` |
| Matériel | Manuel, liste de contrôle | Impression réelle sur les imprimantes de référence | `docs/` (bloc 15–16) |

## 2. Tests obligatoires d'isolation

Pour **chaque** table privée, un test pgTAP vérifie avec deux restaurants A et B :
- un membre de A ne lit aucune ligne de B ;
- un membre de A ne peut ni insérer avec `etablissement_id = B`, ni modifier, ni supprimer une ligne de B ;
- un utilisateur non connecté ne lit rien ;
- un membre d'un restaurant suspendu ne lit plus rien ;
- un rôle sans la permission requise est refusé.

Un test automatique vérifie aussi qu'**aucune table du schéma `public` n'a RLS désactivé**.

## 3. Parcours de bout en bout (à mesure des blocs)

1. Inscription → création du restaurant → choix de l'offre.
2. Super Admin suspend → l'utilisateur et les écrans sont bloqués → réactivation → accès rétabli.
3. Création du catalogue avec formule et suppléments.
4. Commande en caisse → apparition sur les écrans des bons postes → validation ligne par ligne → commande prête → écran public.
5. Paiement partagé en trois parts dont espèces avec rendu → ticket.
6. Fusion de deux commandes de table.
7. Commande marketplace click & collect → arrivée en caisse et cuisine → suivi client.
8. Impression : un ticket par poste, aucun doublon après redémarrage du Bridge.

## 4. Comptes de test

Créés par `supabase/seed.sql`, **uniquement en local et sur l'environnement de test** :

| Compte | Rôle |
|---|---|
| superadmin@test.restoeat.local | Super Admin propriétaire |
| proprietaire@test.restoeat.local | Propriétaire du restaurant « Démo Burger » |
| gerant@test.restoeat.local | Gérant |
| caissier@test.restoeat.local | Caissier |
| cuisine@test.restoeat.local | Cuisine |
| autre-resto@test.restoeat.local | Propriétaire d'un second restaurant (tests d'isolation) |

Les mots de passe de test sont définis dans le fichier de clés local, jamais dans le dépôt.

## 5. Intégration continue

À chaque PR : lint → vérification des types → tests unitaires → démarrage de Supabase local → migrations → tests pgTAP → build → tests Playwright. Une PR ne peut pas être fusionnée si une étape échoue.

## 6. Critères de validation d'un bloc

- [ ] Périmètre prévu entièrement fonctionnel (aucun bouton factice).
- [ ] Tests ajoutés pour le bloc, tous verts.
- [ ] Tests des blocs précédents toujours verts.
- [ ] Tests d'isolation pour chaque nouvelle table.
- [ ] Vérifié à la main sur ordinateur, tablette et mobile.
- [ ] Documentation mise à jour (`DATABASE.md`, `BUSINESS_RULES.md`, `ROADMAP.md`).
- [ ] Compte rendu au fondateur : réalisé, fichiers, tests, problèmes, reste à faire.
