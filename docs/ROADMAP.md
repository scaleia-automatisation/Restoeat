# Feuille de route

Le développement est découpé en **blocs**. Un bloc n'est commencé que lorsque le précédent est terminé, testé, corrigé et documenté. Cette feuille de route sera ajustée avec les prompts détaillés 1 à 27 du fondateur.

Légende : ⬜ à faire · 🟨 en cours · ✅ terminé et validé

---

## Étape 0 — Cadrage ✅ (ce document)

Diagnostic, architecture, modèle de données, sécurité, règles métier, plan de tests.

---

## Phase 1 — Socle SaaS

| Bloc | Contenu | Dépend de | Statut |
|---|---|---|---|
| **B0 Socle technique** | Monorepo pnpm, Next.js 16 + TypeScript strict + Tailwind, ESLint/Prettier, Supabase CLI local, `.env.example`, clients Supabase (navigateur/serveur/admin), format d'erreur unique, design system de base (couleurs, typographie, bouton, champ, carte, tableau, modale, toasts, mode clair/sombre), CI GitHub (lint, types, tests), Vitest et Playwright configurés. Vérification du projet Supabase (région, vide). | — | ⬜ |
| **B1 Authentification** | Inscription, connexion, déconnexion, mot de passe oublié, profil, MFA TOTP, middleware de session, pages d'erreur. Tables `profils`, `super_admins`, `journal_activite`. | B0 | ⬜ |
| **B2 Établissements et isolation** | Tables `groupes`, `etablissements`, `membres`, `permissions_membres`, `membres_groupe`. Fonctions `prive.*`. Création d'un restaurant à l'inscription, sélecteur de restaurant, coquille de l'espace restaurant (navigation). **Tests d'isolation pgTAP.** | B1 | ⬜ |
| **B3 Super Admin** | Liste et fiche des établissements, création, modification, suspension/réactivation (avec invalidation des sessions et page `/suspendu`), journal d'activité, paramètres plateforme. | B2 | ⬜ |
| **B4 Abonnements** | Tables `offres`, `fonctionnalites`, `abonnements`, `evenements_stripe`. Stripe Checkout, portail client, webhook signé, essai, impayé → délai de grâce → suspension automatique, réactivation au paiement. Contrôle des fonctionnalités par offre. Gestion des offres dans le Super Admin. | B3 | ⬜ |
| **B5 Équipe et permissions** | Invitations par e-mail (Resend), rôles, ajustement des permissions, PIN de caisse, retrait d'un membre. Gestion des utilisateurs côté Super Admin. | B2, B4 | ⬜ |

## Phase 2 — Catalogue et commandes

| Bloc | Contenu | Dépend de | Statut |
|---|---|---|---|
| **B6 Catalogue** | Catégories, produits, images (Storage), TVA, allergènes, ordre par glisser-déposer, archivage. | B5 | ⬜ |
| **B7 Suppléments et compositions** | Groupes d'options, options, formules avec produits liés. | B6 | ⬜ |
| **B8 Ruptures et horaires** | Ruptures en un geste, retour automatique, horaires par canal, fermetures, plages de disponibilité. | B7 | ⬜ |
| **B9 Tables et numérotation** | Salles, tables, chevalets, compteur de commandes par journée de service. | B6 | ⬜ |
| **B10 Prise de commande (caisse)** | Écran caisse tactile rapide, panier, options, notes, canaux, table/chevalet, validation via `creer_commande` / `valider_commande`, liste et détail des commandes, annulation. | B8, B9 | ⬜ |

## Phase 3 — Caisse et paiements

| Bloc | Contenu | Dépend de | Statut |
|---|---|---|---|
| **B11 Encaissements** | Paiements multiples, partagés (montant, parts égales, articles), espèces et rendu, contre-passation, tickets numérotés, chaînage d'empreintes, remises. | B10 | ⬜ |
| **B12 Fusion, historique, clôtures** | Fusion et transfert de table, historique des commandes et paiements, clôtures journalière/mensuelle/annuelle, export d'archives. | B11 | ⬜ |

## Phase 4 — Cuisine et matériel

| Bloc | Contenu | Dépend de | Statut |
|---|---|---|---|
| **B13 Postes et écrans de préparation** | Postes, routage des lignes, appairage des appareils, écrans de préparation temps réel (Broadcast privé), validation par ligne, passage automatique à `prete`, mode hors connexion signalé. | B10 | ⬜ |
| **B14 Comptoir et écran public** | Écran comptoir (assemblage, remise), écran statut public (en préparation / prêt), chevalets. | B13 | ⬜ |
| **B15 Imprimantes et Print Bridge** | Gestion des imprimantes et règles d'impression, travaux d'impression avec clé d'unicité, Print Bridge Node.js (ESC/POS réseau et USB), installation Windows, tickets client et préparation, réimpression, alertes. | B11, B13 | ⬜ |
| **B16 Étiquettes** | Étiquettes individuelles par produit/catégorie, pilotes TSPL/ZPL selon matériel retenu. | B15 | ⬜ |

## Phase 5 — Marketplace

| Bloc | Contenu | Dépend de | Statut |
|---|---|---|---|
| **B17 Découverte et vitrines** | Accueil public, recherche par ville/nom, vitrine du restaurant, carte, allergènes, horaires. SEO. | B8 | ⬜ |
| **B18 Panier et click & collect** | Panier, options, créneau, compte client ou commande invité, captcha, création serveur sécurisée, arrivée en caisse et en cuisine. | B17, B13 | ⬜ |
| **B19 Livraison** | Zone, frais, minimum, adresse, statut « en livraison ». | B18 | ⬜ |
| **B20 Suivi de commande** | Page de suivi temps réel, e-mail de confirmation. | B18 | ⬜ |
| *(option)* **B20b Paiement en ligne** | Stripe Connect pour encaisser en ligne pour le compte des restaurants. Selon décision D2. | B18 | ⬜ |

## Phase 6 — Statistiques et finalisation

| Bloc | Contenu | Dépend de | Statut |
|---|---|---|---|
| **B21 Statistiques** | Tableau de bord restaurant, rapports, export CSV, vue groupe, statistiques globales Super Admin. | B12 | ⬜ |
| **B22 Durcissement** | Revue de sécurité complète, tests de charge (service du midi simulé), optimisation, Sentry, sauvegardes. | tous | ⬜ |
| **B23 Légal** | CGV/CGU, mentions légales, politique de confidentialité, cookies, contrat de sous-traitance RGPD. | — | ⬜ |
| **B24 Production** | Projet Supabase de production, domaine, déploiement Vercel, Stripe en mode réel, documentation d'installation, guide imprimantes, guide de prise en main, comptes de test sur l'environnement de test. | tous | ⬜ |

---

## Décisions qui demandent l'accord du fondateur

| # | Décision | Recommandation |
|---|---|---|
| **D1** | **Certification du logiciel de caisse (NF525/LNE).** Obligatoire depuis le 1er septembre 2026 pour tout logiciel qui enregistre des encaissements en France. Démarche payante (audit par un organisme accrédité), plusieurs semaines. | Concevoir dès maintenant selon les exigences (prévu dans ce plan) et lancer la démarche de certification avant la commercialisation du module caisse. En attendant, les restaurants pilotes peuvent utiliser Restoeat pour commandes/cuisine/impression et encaisser sur leur caisse certifiée actuelle. |
| **D2** | **Paiement en ligne sur la marketplace.** Encaisser pour le compte des restaurants demande Stripe Connect (vérification d'identité de chaque restaurant, commissions, remboursements). | V1 : paiement au retrait ou à la livraison. Paiement en ligne en option (B20b) après la V1. |
| **D3** | **Répartition ESSENTIAL / PREMIUM** (tableau dans `BUSINESS_RULES.md` §2). | Valider ou ajuster ; modifiable plus tard sans code grâce aux tables d'offres. |
| **D4** | **Essai gratuit et délai de grâce** : 14 jours d'essai sans carte, 7 jours de grâce avant suspension automatique. | Valider les durées. |
| **D5** | **Écrans par appairage** (code à 6 chiffres) plutôt que par simple URL secrète. | Appairage : révocable, bloqué par la suspension, ne fuit pas. |
| **D6** | **Environnements** : le projet Supabase existant devient l'environnement de test ; un second projet sera créé pour la production au bloc 24. | Deux projets séparés : jamais de données de test mêlées aux vraies. |
| **D7** | **Matériel d'impression de référence** : choisir 1 imprimante thermique 80 mm réseau et 1 imprimante d'étiquettes pour développer et tester le Print Bridge. | Une imprimante ESC/POS standard (type Epson TM-T20/T88 ou équivalent) + un modèle d'étiquettes courant à confirmer au bloc 16. |
| **D8** | **Livraison** assurée par le restaurant (pas de livreurs Restoeat, pas d'intégration Uber Eats/Deliveroo en V1). | Valider. |

---

## Risques techniques

| # | Risque | Impact | Parade |
|---|---|---|---|
| R1 | Non-conformité caisse (NF525) | Bloquant commercialement pour l'encaissement | Exigences intégrées dès B11–B12 ; démarche de certification (D1). |
| R2 | Fuite de données entre restaurants | Critique (confiance, RGPD) | RLS partout, fonctions centralisées, tests d'isolation automatiques sur chaque table, revue à B22. |
| R3 | Coupure internet dans le restaurant | Service bloqué en plein rush | V1 : détection et alerte claire, reprise automatique, file d'impression conservée par le Bridge. Un vrai mode hors ligne (caisse qui continue sans internet) est complexe : à étudier après la V1. |
| R4 | Diversité des imprimantes (surtout étiquettes) | Impressions ratées | Liste de matériel supporté, pilotes par famille, test sur matériel réel (D7). |
| R5 | Doubles impressions | Confusion en cuisine | Clé d'unicité, réservation atomique, statut « à vérifier » plutôt que réimpression automatique. |
| R6 | Charge temps réel en heure de pointe | Écrans en retard | Broadcast léger par canal restaurant, index ciblés, test de charge à B22. |
| R7 | Désynchronisation Stripe ↔ base | Restaurant suspendu à tort ou non suspendu | Webhook idempotent, resynchronisation manuelle depuis le Super Admin, délai de grâce. |
| R8 | Erreurs de TVA | Problème fiscal pour les restaurants | Taux configurables par produit, détail par taux sur ticket et clôture, validation par l'expert-comptable du restaurant. |
| R9 | Complexité de la V1 | Retards, bugs | Blocs courts, pas de fonctionnalité hors périmètre, tests à chaque bloc. |
| R10 | Mises à jour de sécurité du framework | Vulnérabilités | Suivi des avis de sécurité Next.js et Supabase, Dependabot, mise à jour rapide. |
