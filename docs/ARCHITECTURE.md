# Architecture de Restoeat

Version : cadrage initial (décembre 2026). Ce document décrit l'architecture cible. Il sera mis à jour à la fin de chaque bloc.

---

## 1. Diagnostic de l'existant

| Élément | Constat | Conséquence |
|---|---|---|
| Dépôt GitHub `Restoeat` | Un seul commit, un `README.md` d'une ligne. Aucun code, aucune dépendance, aucune configuration. | On part d'une base vierge : rien à supprimer, rien à migrer. |
| Dossier local `C:\Projets\Restoeat` | Contient uniquement le fichier de clés `restoeat.env` et un `.gitignore`. Ce n'est pas une copie git du dépôt. | Le fichier de clés reste hors du dépôt. Au bloc 0, un `.env.example` (noms de variables sans valeurs) sera créé. |
| Fichier de clés | Format libre `NOM:valeur` (pas le format standard `NOM=valeur`). Supabase rempli (URL, clés, accès base). Stripe, Resend, Google, Sentry vides. Des clés Expo/RevenueCat/OpenAI/Vonage sont prévues mais non nécessaires à la V1. | Au bloc 0 : créer un `.env.local` au format standard à partir de ce fichier, sans jamais afficher les valeurs. |
| Projet Supabase | Un projet existe déjà. Son contenu (tables, région) n'a pas pu être lu depuis cette session. | Vérifier au bloc 0 : base vide, **région Europe** (RGPD). Ce projet servira d'environnement de développement/test (voir décision D6). |

**Réutilisable :** le projet Supabase existant. Rien d'autre à reprendre.

---

## 2. Vue d'ensemble

```
                    ┌────────────────────────────────────────────┐
  Navigateurs       │  Application web Next.js (hébergée Vercel) │
  ─────────────     │                                            │
  Super Admin  ───▶ │  /admin        Server Components            │
  Restaurant   ───▶ │  /app/[resto]  Server Actions (écritures)   │──┐
  Clients      ───▶ │  /  /r/[resto] Route Handlers (webhooks)    │  │
  Écrans       ───▶ │  /ecran/[id]   Client Components (temps réel)│  │
                    └────────────────────────────────────────────┘  │
                                   │                                 │
                                   ▼                                 ▼
                    ┌────────────────────────────────┐     ┌──────────────┐
                    │ Supabase (région UE)           │     │ Stripe       │
                    │  PostgreSQL + RLS              │◀────│ Billing      │
                    │  Auth (sessions, MFA)          │ webhook (abonnements)│
                    │  Realtime (canaux privés)      │     └──────────────┘
                    │  Storage (images produits)     │
                    └────────────────────────────────┘
                                   ▲
                                   │ HTTPS sortant uniquement
                    ┌──────────────┴─────────────────┐
                    │ Print Bridge (PC du restaurant)│──▶ Imprimantes réseau (TCP 9100)
                    │ Node.js, service Windows       │──▶ Imprimantes USB (spouleur)
                    └────────────────────────────────┘
```

### Principe directeur

- **La base de données est le gardien de la sécurité.** Chaque table privée a des politiques RLS. Même si une erreur se glisse dans le code de l'interface, PostgreSQL refuse de renvoyer les données d'un autre restaurant.
- **Les opérations critiques sont des fonctions PostgreSQL transactionnelles** (créer une commande, encaisser, fusionner, clôturer, prendre un travail d'impression). Elles vérifient les droits, recalculent les prix et écrivent le journal dans une seule transaction : pas d'état à moitié enregistré.
- **Next.js ne fait que de l'orchestration** : authentification, validation des entrées (Zod), appel des fonctions, rendu de l'interface.
- **La même API sert le web et les futures apps mobiles** : les apps Android/iOS parleront directement à Supabase (mêmes fonctions, mêmes règles RLS) et réutiliseront le paquet `shared`.

---

## 3. Choix techniques

| Besoin | Choix | Pourquoi |
|---|---|---|
| Interface web | Next.js 16 (App Router), React, TypeScript strict | Standard du marché, rendu serveur rapide, Server Actions sécurisées, déploiement simple. |
| Style | Tailwind CSS + composants maison inspirés de shadcn/ui (copiés dans le projet, pas une dépendance lourde) | Design premium cohérent, mode clair/sombre, aucun verrouillage. |
| Icônes | lucide-react | Jeu d'icônes unique et cohérent. |
| Validation | Zod | Mêmes schémas côté serveur, client et Print Bridge. |
| Base de données | Supabase PostgreSQL | Relationnel solide, RLS natif, transactions, fonctions. |
| Authentification | Supabase Auth (e-mail + mot de passe, lien magique, code de double authentification envoyé par e-mail pour le Super Admin) | Intégré aux politiques RLS. |
| Temps réel | Supabase Realtime **Broadcast sur canaux privés**, alimenté par des déclencheurs PostgreSQL | Plus robuste et plus scalable que l'écoute directe des tables ; un canal par restaurant, protégé par RLS. |
| Fichiers | Supabase Storage | Images produits, logos. Chemins préfixés par l'identifiant du restaurant. |
| Abonnements | Stripe Billing + Customer Portal | Factures, cartes, relances, impayés gérés par Stripe. |
| E-mails | Resend | Invitations, réinitialisation, reçus. |
| Hébergement | Vercel (région Paris) + Supabase (région UE) | Pas de serveur à administrer, HTTPS, déploiements de prévisualisation par branche. |
| Suivi d'erreurs | Sentry (bloc 22) | Détection des erreurs en production. |
| Gestion du code | pnpm + monorepo léger (3 paquets) | Partager types et règles entre web, Print Bridge et futures apps mobiles sans duplication. |

**Alternatives écartées :** un backend séparé (NestJS, Express) doublerait la surface à maintenir et à sécuriser sans gain pour la V1 ; Firebase n'offre pas de base relationnelle ni d'équivalent RLS aussi précis.

---

## 4. Structure des dossiers

```
restoeat/
├── apps/
│   ├── web/                         Application Next.js (les 3 espaces + écrans)
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── (public)/        Marketplace : accueil, /r/[slug], panier, /suivi/[code]
│   │   │   │   ├── (auth)/          connexion, inscription, mot-de-passe-oublie, invitation
│   │   │   │   ├── admin/           Espace Super Admin
│   │   │   │   ├── app/[restaurant]/   Espace restaurant
│   │   │   │   │   ├── tableau-de-bord/
│   │   │   │   │   ├── nouvelle-commande/  Prise de commande (tablette)
│   │   │   │   │   ├── caisse/      Encaissements, regroupements, clôtures
│   │   │   │   │   ├── commandes/
│   │   │   │   │   ├── catalogue/   produits, categories, compositions
│   │   │   │   │   ├── ruptures/
│   │   │   │   │   ├── marketplace/ vitrine et modes de commande
│   │   │   │   │   ├── tables/
│   │   │   │   │   ├── equipe/
│   │   │   │   │   ├── horaires/
│   │   │   │   │   ├── ecrans/
│   │   │   │   │   ├── imprimantes/
│   │   │   │   │   ├── clients/
│   │   │   │   │   ├── statistiques/
│   │   │   │   │   ├── abonnement/
│   │   │   │   │   └── parametres/
│   │   │   │   ├── ecran/[id]/      Écrans plein écran (cuisine, bar, comptoir, statut public)
│   │   │   │   ├── demarrage/       Assistant de mise en service (10 étapes)
│   │   │   │   ├── suspendu/        Message bloquant de suspension
│   │   │   │   └── api/webhooks/stripe/route.ts
│   │   │   ├── modules/             Logique par module métier
│   │   │   │   └── <module>/        actions.ts (Server Actions), requetes.ts, schemas.ts, composants/
│   │   │   ├── components/ui/       Design system (bouton, champ, tableau, modale, etc.)
│   │   │   ├── lib/
│   │   │   │   ├── supabase/        client.ts, serveur.ts, admin.ts (clé secrète, serveur uniquement)
│   │   │   │   ├── auth/            contexte utilisateur, garde des routes
│   │   │   │   ├── erreurs.ts       format unique des erreurs
│   │   │   │   └── journal.ts
│   │   │   └── middleware.ts        rafraîchissement de session, redirections
│   │   └── tests/e2e/               Tests Playwright
│   └── print-bridge/                Service local d'impression (Node.js, TypeScript)
│       └── src/                     connexion, file, pilotes (escpos-reseau, usb), etiquettes
├── packages/
│   └── shared/                      Code partagé web / Print Bridge / futures apps mobiles
│       └── src/
│           ├── types/base.ts        Types générés depuis la base Supabase
│           ├── schemas/             Schémas Zod
│           ├── metier/              Calculs prix et TVA, statuts, permissions, routage
│           └── impression/          Modèles de tickets et d'étiquettes
├── supabase/
│   ├── config.toml
│   ├── migrations/                  Migrations SQL versionnées (horodatées)
│   ├── tests/                       Tests pgTAP (RLS, fonctions)
│   └── seed.sql                     Données de démonstration — local et test uniquement
├── docs/                            Documents de référence
├── .github/workflows/ci.yml         Lint, types, tests à chaque PR
├── .env.example                     Noms des variables, sans valeurs
└── package.json / pnpm-workspace.yaml
```

Un module métier (ex. `catalogue`) regroupe ses écrans, ses actions serveur, ses schémas et ses requêtes. Les composants d'interface génériques vivent dans `components/ui` et ne contiennent aucune logique métier.

---

## 5. Flux d'une requête

**Lecture** (ex. liste des produits) : Server Component → client Supabase avec la session de l'utilisateur → RLS filtre automatiquement sur les restaurants accessibles.

**Écriture** (ex. modifier un produit) :
1. Server Action reçoit le formulaire.
2. Validation Zod (types, longueurs, montants).
3. Récupération de l'utilisateur depuis la session serveur (jamais depuis le navigateur).
4. Résolution du restaurant à partir du `slug` de l'URL, puis vérification de l'appartenance, du statut (non suspendu), de la permission et de la fonctionnalité du plan.
5. Écriture via le client Supabase de l'utilisateur (RLS appliquée) ou via une fonction PostgreSQL pour les opérations multi-tables.
6. Écriture dans le journal pour les actions sensibles.
7. Réponse au format unique `{ ok: true, donnees } | { ok: false, erreur: { code, message } }`.

**La clé secrète Supabase** (qui contourne RLS) n'est utilisée que dans trois cas, côté serveur : webhook Stripe, actions Super Admin, appairage des appareils. Elle n'est jamais envoyée au navigateur.

---

## 6. Multi-tenant

- Un **restaurant** = un établissement = un abonnement.
- Une **organisation** rassemble un ou plusieurs restaurants. Un indépendant a une organisation à un seul restaurant ; une chaîne en a plusieurs, avec catalogue central possible (Premium).
- Toutes les tables métier portent une colonne `restaurant_id`, indexée, contrôlée par RLS.
- L'utilisateur peut appartenir à plusieurs restaurants. Le restaurant actif est déterminé par l'URL `/app/[restaurant]`, puis vérifié côté serveur.

Détails dans `SECURITY.md`.

---

## 7. Temps réel

- Chaque restaurant a un canal privé `restaurant:<id>`.
- Des déclencheurs PostgreSQL publient un message léger à chaque changement (commande créée, ligne terminée, travail d'impression ajouté).
- Les écrans reçoivent le message puis relisent les données concernées via la base (RLS appliquée) : un écran ne reçoit jamais de données qu'il n'a pas le droit de voir.
- **Reprise après coupure :** à chaque reconnexion, l'écran recharge l'état complet. Un rafraîchissement de sécurité toutes les 60 s couvre les messages perdus.
- Indicateur visible « connexion perdue » sur les écrans.

---

## 8. Écrans

- **Un seul système d'affichage web**, avec plusieurs modèles configurables : toutes commandes, préparation (par catégories et/ou postes), comptoir, statut client. On ne développe pas une application par type d'écran.
- Chaque écran a son adresse dédiée `/ecran/<identifiant>`. Il s'ouvre sur un PC, une tablette, une TV connectée ou un mini-PC.
- **Première ouverture :** l'appareil doit être appairé une fois, avec un code à 6 chiffres affiché dans l'espace restaurant (ou par un responsable connecté qui clique « Ouvrir sur cet appareil »). L'appareil garde ensuite une session dédiée et limitée. Les ouvertures suivantes sont directes.
- Pourquoi pas l'adresse seule : une adresse fuit facilement (historique, photo), ne se révoque pas proprement et ne serait pas coupée par une suspension. L'appairage règle ces trois problèmes, et l'écran ne donne accès à aucune donnée de gestion.
- L'écran reste visuellement fixe : pas de navigation, pas de rechargement. Les données changent en temps réel. Il y a un indicateur de connexion, une reconnexion automatique et un verrouillage en mode affichage.
- Plein écran (le navigateur exige un premier toucher pour l'activer), orientation auto, portrait ou paysage, taille adaptée à la résolution, mode sombre par défaut, sons, et maintien de l'écran allumé (Wake Lock) quand le navigateur le permet. La mise en veille doit aussi être désactivée sur l'appareil : ce sera indiqué dans le guide d'installation.

---

## 9. Impression et Print Bridge

Un navigateur ne peut pas imprimer de façon fiable et silencieuse sur une imprimante thermique ou d'étiquettes. Restoeat utilise donc un petit logiciel installé dans le restaurant.

**Fonctionnement :**
1. Une commande validée déclenche, dans la base, la création de **travaux d'impression** selon les règles du restaurant (ticket client, ticket par poste, étiquettes par produit).
2. Chaque travail a une **clé d'unicité** : la même commande ne peut pas générer deux fois le même ticket.
3. Le Print Bridge (installé sur un PC ou mini-PC Windows du restaurant) écoute le canal temps réel et interroge la file toutes les 5 s en secours.
4. Il **réserve** un travail de façon atomique (un seul Bridge peut le prendre), l'envoie à l'imprimante en ESC/POS (réseau TCP 9100 ou USB), puis confirme `imprime`.
5. Si le Bridge s'arrête entre l'impression et la confirmation, le travail passe en « à vérifier » au redémarrage au lieu d'être réimprimé automatiquement : on préfère demander une réimpression manuelle plutôt que de doubler un ticket.
6. Réimpression manuelle possible depuis la commande (marquée « DUPLICATA »).

**Epson ePOS :** certaines imprimantes Epson acceptent des impressions envoyées directement par le navigateur sur le réseau local. Cette voie sera proposée comme option sans Bridge pour ces modèles, mais elle a des limites (certificat HTTPS de l'imprimante, navigateur qui doit rester ouvert). Le Bridge reste la solution de référence.

Le Bridge ne fait que des connexions **sortantes** en HTTPS : aucun port à ouvrir sur la box du restaurant. Il s'authentifie comme un appareil appairé.

**Étiquettes :** les imprimantes d'étiquettes utilisent souvent d'autres langages (TSPL, ZPL). Le Bridge aura un pilote par famille. La liste des modèles supportés sera fixée au bloc 16 avec du matériel réel (voir risque R4).

---

## 10. Abonnements (Stripe Billing)

- Chaque restaurant = un abonnement (Essentielle ou Premium), en mode Stripe (client Stripe, renouvellement automatique) ou en mode manuel (règlement enregistré par l'administrateur, pour les restaurants qui paient par virement ou mobile money).
- Paiement, changement de carte, factures : via Stripe Checkout et le portail client Stripe (pas de saisie de carte chez Restoeat).
- Stripe informe Restoeat par **webhook signé** ; chaque événement est enregistré une seule fois (idempotence).
- Les fonctionnalités accessibles dépendent de l'offre via une table `offres_fonctionnalites` : ajouter une offre ou une option payante ne demande pas de modifier le code.

---

## 11. Applications mobiles (plus tard)

Même base, mêmes fonctions PostgreSQL, mêmes règles RLS. Les apps (Expo / React Native) réutiliseront `packages/shared`. Aucun choix de la V1 ne bloque cette évolution.

---

## 12. Environnements

| Environnement | Base | Usage |
|---|---|---|
| Local | Supabase local (Docker) | Développement, tests automatiques, données de démonstration |
| Test / préproduction | Projet Supabase existant | Recette, comptes de test, données de démonstration |
| Production | Nouveau projet Supabase dédié (UE) | Vrais restaurants uniquement, aucune donnée fictive |

Les migrations sont appliquées dans cet ordre : local → test → production.
