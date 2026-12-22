# Feuille de route

Le développement est découpé en **blocs**. Un bloc ne commence que lorsque le précédent est terminé, testé, corrigé et documenté. Ce plan est aligné sur le cahier des charges final (sections 1 à 27, module écrans, module catégories, postes et validation individuelle, module suspensions).

Légende : ⬜ à faire · 🟨 en cours · ✅ terminé et validé

---

## Étape 0 — Cadrage ✅

Diagnostic, architecture, modèle de données, sécurité, règles métier, plan de tests. Validé par le fondateur le 8 décembre 2026 (« commence la construction »).

---

## Phase 1 — Socle SaaS

| Bloc | Contenu | Dépend de | Statut |
|---|---|---|---|
| **B0 Socle technique** | Monorepo pnpm, Next.js 16, TypeScript strict, Tailwind, ESLint/Prettier, Supabase CLI local, `.env.example`, clients Supabase (navigateur, serveur, admin), format d'erreur unique, design system de base (couleurs, typographie, bouton, champ, carte, tableau, modale, notifications, cadenas Premium, mode clair et sombre), CI GitHub, Vitest, Playwright, pgTAP. Vérification du projet Supabase (région UE, base vide). | — | ✅ (vérification du projet Supabase reportée à B1) |
| **B1 Authentification** | Inscription, connexion par e-mail ou identifiant, déconnexion, mot de passe oublié et réinitialisation, profil, double authentification Super Admin, limitation des tentatives, middleware. Tables `utilisateurs`, `utilisateurs_roles`, `journaux_activite`. | B0 | ✅ |
| **B2 Organisations, restaurants et isolation** | `organisations`, `restaurants`, `parametres_restaurants`, `roles`, `permissions`, `employes`. Fonctions `prive.*`. Création d'un restaurant, sélecteur de restaurant, coquille de l'espace restaurant (navigation complète, pages vides clairement marquées « à venir »). **Tests d'isolation.** | B1 | ✅ |
| **B3 Super Admin** | Tableau de bord, restaurants, organisations, utilisateurs, modification des paramètres d'un restaurant, accès support temporaire tracé, journal d'activité, paramètres globaux. | B2 | ✅ |
| **B4 Abonnements et suspensions** | `plans_tarifaires`, `fonctionnalites`, `abonnements`, `historique_suspensions`. Stripe Checkout, portail client, webhook, mode de facturation manuel, délai de grâce configurable, statut « paiement en retard », suspension automatique et manuelle (sessions coupées, fenêtre bloquante personnalisable), réactivation, activation de modules par restaurant, cadenas Premium. | B3 | ✅ |
| **B5 Employés et permissions** | Invitations par e-mail, comptes par identifiant, 7 rôles système, rôles personnalisés et permissions par employé (Premium), code PIN, retrait. | B2, B4 | ✅ |

## Phase 2 — Catalogue et commandes

| Bloc | Contenu | Dépend de | Statut |
|---|---|---|---|
| **B6 Catalogue** | Catégories (proposées par défaut, facultatives), produits, images, TVA, temps de préparation, visibilité marketplace, ordre, activation, duplication de produit. | B5 | ✅ |
| **B7 Suppléments et compositions** | Suppléments simples (Essentiel) ; jusqu'à 15 étapes de composition, quantités, menus avec produits liés, variantes, ingrédients, modèles de configuration appliqués par copie (Premium). Calcul du prix partagé (`packages/shared`). | B6 | ✅ |
| **B8 Ruptures, disponibilités et horaires** | Ruptures avec motif et durées (produit, variante, choix, ingrédient), réactivation automatique, plages de disponibilité, horaires par mode avec plusieurs plages, fermetures, jours fériés et vacances, fuseau horaire, fermeture immédiate des commandes en ligne. | B7 | ✅ |
| **B9 Moyens de paiement, modes de commande, tables et chevalets** | Moyens de paiement (activation, ordre), modes de commande, compteur de numéros par journée de service, tables, chevalets, plan des tables libres et occupées (Premium). | B6 | ✅ |
| **B10 Prise de commande** | Interface tablette rapide, panier, compositions, instructions, mode, table ou chevalet, commandes programmées, client, validation protégée contre les doublons, liste et fiche complète des commandes, statuts, annulation, tableau de bord du jour. | B8, B9 | ✅ |

## Phase 3 — Caisse et encaissements

| Bloc | Contenu | Dépend de | Statut |
|---|---|---|---|
| **B11 Encaissements** | Encaissement simple, plusieurs moyens, plusieurs personnes, rendu monnaie en espèces, interdiction du dépassement, solde en temps réel, annulation et correction par contre-passation, remboursements, politique d'envoi en préparation, tickets numérotés, chaînage d'empreintes, remises. | B10 | ✅ |
| **B12 Regroupement, historique et clôtures** | Regroupement de commandes et paiement groupé avec répartition (Premium), historique des opérations, clôtures journalière, mensuelle et annuelle, export d'archives. | B11 | ✅ |

## Phase 4 — Cuisine et matériel

| Bloc | Contenu | Dépend de | Statut |
|---|---|---|---|
| **B13 Postes et écrans de préparation** | Postes, produits multi-postes, tâches par poste, appairage des appareils, onglet Écrans, écran « toutes commandes » (Essentiel), écrans par catégorie ou poste (Premium), affichage par commande ou par produit, validation individuelle avec confirmation, validation par quantité, correction, réaffectation, temps réel, indicateur de connexion. | B10 | ✅ |
| **B14 Comptoir, écran public, temps et rush** | Écran comptoir, écran public deux colonnes (numéro et prénom, son, disparition automatique, logo et couleurs), temps de préparation par niveau, moyennes réelles, temps estimé, mode rush. | B13 | ✅ |
| **B15 Imprimantes et Print Bridge** | Gestion des imprimantes, règles et destinations par poste, choix impression et/ou affichage, file d'impression avec identifiant unique, Print Bridge Node.js (ESC/POS réseau et USB), option Epson ePOS, test d'impression, historique, réimpression, alertes, installeur Windows. | B11, B13 | ✅ |
| **B16 Étiquettes** | Étiquettes individuelles par produit ou catégorie, pilotes selon le matériel retenu. | B15 | ✅ |
| **B16b Caisses, sessions et responsables** | Plusieurs caisses nommées ; ouverture et clôture de session par employé (identifiant et mot de passe créés par le propriétaire) ; code à chiffres unique attribué à la création de l'employé, demandé pour signer les actions sensibles ; état des ventes par moyen de paiement, montant attendu contre montant compté, écart ; commandes non encaissées clôturées à la main (annulée + commentaire, « Terminer la commande ») ; caisse globale du jour ; onglet Responsables (nom, prénom, e-mail, WhatsApp) ; envoi du chiffre du jour ou d'une caisse par e-mail (Resend) ou WhatsApp ; historique des ventes par date, heure, ticket et code d'encaissement ; CA par jour, semaine et mois. | B12, B5 | ✅ |

## Phase 5 — Marketplace

| Bloc | Contenu | Dépend de | Statut |
|---|---|---|---|
| **B17 Découverte et vitrines** | Accueil, liste, recherche par nom, catégorie de cuisine, ville et localisation, filtre « ouvert maintenant », fiche restaurant, carte, détail produit, personnalisation de la vitrine (logo, couverture, photos). Gestion des catégories de cuisine et des contenus mis en avant (Super Admin). | B8 | ✅ |
| **B18 Panier et click & collect** | Panier, personnalisation, créneau, identification du client, création sécurisée côté serveur, confirmation, arrivée en caisse et en cuisine. | B17, B13 | ✅ |
| **B19 Livraison** | Zone, frais, minimum, créneaux, adresse, modalités de remise. | B18 | ✅ |
| **B20 Suivi et QR codes** | Suivi de commande en temps réel, e-mail de confirmation, QR codes de table et de chevalet (Premium), compte client avec historique de ses commandes. | B18, B9 | ✅ |

## Phase 6 — Statistiques, organisations et finalisation

| Bloc | Contenu | Dépend de | Statut |
|---|---|---|---|
| **B21 Clients et statistiques** | Fichier client (historique, totaux, recherche, consentements), statistiques essentielles et avancées, export CSV, statistiques globales Super Admin. | B12 | ✅ |
| **B22 Organisations multi-établissements** | Catalogue central, déploiement sur plusieurs restaurants, prix communs ou spécifiques, surcharges locales autorisées, comparaison des restaurants. | B21 | ✅ |
| **B23 Mise en service guidée** | Assistant en 10 étapes avec commande de test. | B15, B18 | ✅ |
| **B24 Durcissement** | Revue de sécurité complète, tests de charge (service du midi simulé), optimisation, Sentry, sauvegardes, notifications. | tous | ✅ |
| **B25 Pages légales** | CGU, CGV SaaS, confidentialité, cookies et consentements, mentions légales, conservation des données, suppression de compte, demandes RGPD. | — | ✅ |
| **B26 Production** | Projet Supabase de production, domaine, HTTPS, déploiement, Stripe en mode réel, comptes de test sur l'environnement de test, documentation d'installation, guide des imprimantes, guide de prise en main. | tous | 🟡 préparé (guides, scripts) ; mise en ligne à faire avec le fondateur |

---

## Décisions

### Réglées par le cahier des charges

| # | Sujet | Réponse |
|---|---|---|
| D2 | Paiement en ligne sur la marketplace | **Non en V1.** Paiement au restaurant ou à la livraison. Aucun paiement en ligne simulé. |
| D3 | Contenu des formules | Défini par le CDC (§3), repris dans `BUSINESS_RULES.md` §2. |
| D8 | Livraison | Le restaurant livre lui-même, sans gestion de livreurs en V1. |
| — | Délai de grâce | Configurable par le Super Admin. |
| — | Noms des tables | Ceux du CDC sont repris (`restaurants`, `organisations`, `plans_tarifaires`…). |

### Adoptées par défaut (le fondateur a demandé de démarrer ; chacune reste modifiable)

Le fondateur a lancé la construction sans trancher ces points : la recommandation de chaque ligne est donc appliquée. D1 et D9 ont depuis été tranchés par le fondateur (Afrique de l'Ouest et centrale, franc CFA).

| # | Décision | Choix appliqué |
|---|---|---|
| **D1** | **Pays visés et conformité caisse.** | ✅ **Tranché par le fondateur (8 décembre 2026) : Afrique de l'Ouest et Afrique centrale.** Pays proposés : Sénégal, Côte d'Ivoire, Mali, Burkina Faso, Bénin, Togo, Niger, Guinée-Bissau, Cameroun, Gabon, Congo, Tchad, Centrafrique, Guinée équatoriale, et le Maroc (dirham). La certification française NF525 ne s'applique pas. Les règles fiscales locales (factures normalisées, TVA, archivage) sont à vérifier pays par pays avant le bloc B11 ; la caisse garde l'inaltérabilité et le chaînage prévus, qui restent une bonne pratique. |
| **D9** | **Devises.** | ✅ **Tranché : chaque restaurateur choisit sa monnaie dans les paramètres de son restaurant**, franc CFA par défaut. Monnaies proposées : franc CFA (`XOF` en Afrique de l'Ouest, `XAF` en Afrique centrale, selon le pays, sans décimales), euro (`EUR`) et dirham marocain (`MAD`). La liste est extensible (`MONNAIES` et `DEVISES` dans `packages/shared`, contrainte SQL). Changer de monnaie restera possible tant que le restaurant n'a pas d'encaissement (verrou ajouté au bloc B11). La devise des abonnements est la décision D13. |
| **D10** | **Livraison :** le CDC ne la classe ni en Essentiel ni en Premium. | ✅ Tranché le 10 décembre 2026 : la livraison est incluse dans les deux formules (Essentiel et Premium). |
| **D4** | **Essai gratuit et délai de grâce par défaut.** | ✅ Tranché le 10 décembre 2026 : 7 jours d'essai, sans carte, avant de s'abonner (en Essentiel ou en Premium au choix depuis le 22 décembre 2026). 7 jours de grâce. |
| **D5** | **Ouverture des écrans :** le CDC demande qu'il « suffise d'ouvrir l'adresse ». | Adresse dédiée + appairage **une seule fois** par appareil (code à 6 chiffres). Ensuite, ouverture directe. C'est plus sûr, et c'est ce qui permet de couper l'écran en cas de suspension. |
| **D6** | **Environnements.** | Le projet Supabase actuel sert au développement et aux tests. Un projet séparé sera créé pour la production. |
| **D7** | **Matériel de référence** pour développer le Print Bridge. | Une imprimante thermique 80 mm ESC/POS réseau (type Epson TM-T20/T88) et une imprimante d'étiquettes, à acheter avant le bloc 15. |
| **D11** | **Points de détail** marqués « (à valider) » dans `BUSINESS_RULES.md` : répartition d'un paiement groupé, sous-commandes, commande en invité, acceptation des commandes en ligne, durée des accès support, QR codes. | ✅ Tranché le 10 décembre 2026 : commande en invité et avec compte (R17.7), délai de grâce de 7 jours (R2.5), caisse hors horaires avec avertissement (R7.3), répartition d'un paiement groupé (R10.4), sous-commandes après la V1 (R10.6), accès support de 2 h au plus. Acceptation manuelle des commandes en ligne (R17.8). |
| **D12** | **Avis clients** : la table est listée dans le CDC, mais la fonction n'est pas décrite. | Hors V1, sauf demande contraire. |
| **D13** | **Devise et paiement des abonnements.** Stripe n'ouvre pas de compte aux entreprises basées dans la plupart de ces pays (Sénégal notamment) ; le paiement par carte reste possible si la société Restoeat a un compte Stripe dans un pays pris en charge (France, par exemple). | ✅ Tranché le 10 décembre 2026 : abonnements en franc CFA, Essentiel 24 900 FCFA et Premium 39 900 FCFA par mois et par restaurant (paiement manuel Wave, virement… enregistré par le Super Admin ; Stripe en euro à la parité fixe en option). |

---

## Risques techniques

| # | Risque | Impact | Parade |
|---|---|---|---|
| R1 | Règles fiscales locales mal connues (Afrique de l'Ouest et centrale) | Gênant pour l'encaissement | Vérifier les exigences pays par pays avant B11 (factures normalisées, TVA, archivage). Inaltérabilité et chaînage intégrés dès B11–B12, jamais de mention « certifié » sans certificat. |
| R2 | Fuite de données entre restaurants | Critique (confiance, RGPD) | RLS partout, fonctions centralisées, tests d'isolation automatiques sur chaque table, revue au bloc B24. |
| R3 | Coupure internet en plein service | Service bloqué | V1 en mode connecté : aucune fausse confirmation, indicateur visible, reprise automatique, file d'impression conservée par le Bridge. Le vrai mode hors connexion est une évolution dédiée après la V1. |
| R4 | Diversité des imprimantes, surtout d'étiquettes | Impressions ratées | Liste de matériel supporté, pilotes par famille, tests sur matériel réel (D7). |
| R5 | Doubles impressions ou doubles validations | Confusion, erreurs de caisse | Identifiants uniques de tâches et d'opérations, réservation atomique, statut « à vérifier » plutôt qu'une réimpression automatique. |
| R6 | Charge temps réel aux heures de pointe | Écrans en retard | Messages légers par canal de restaurant, index ciblés, test de charge au bloc B24. |
| R7 | Désynchronisation Stripe et base | Suspension à tort | Webhook idempotent, resynchronisation depuis le Super Admin, délai de grâce. |
| R8 | Erreurs de TVA ou de devise | Problème fiscal pour les restaurants | Taux configurables par produit, montants en entiers, détail par taux sur tickets et clôtures, validation par le comptable du restaurant. |
| R9 | Périmètre très large (26 blocs) | Retards, bugs | Blocs courts, rien hors périmètre, tests à chaque bloc, Premium construit après le socle Essentiel de chaque module. |
| R10 | Écrans allumés toute la journée (veille, plein écran, mémoire) | Écran figé en cuisine | Maintien de l'écran allumé, rechargement de sécurité automatique la nuit, test d'endurance de 12 h. |
| R11 | Failles de sécurité du framework | Vulnérabilités | Suivi des avis Next.js et Supabase, Dependabot, mises à jour rapides. |
